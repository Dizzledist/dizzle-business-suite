import {createHash} from 'node:crypto';
import {readFileSync,lstatSync} from 'node:fs';
import {resolve,isAbsolute} from 'node:path';
import {z} from 'zod';
import {privateCompanyJson} from './company-setup';
import {financialSourceSchema as sourceSchema} from './import-policy';
import {canonicalDatabaseFile,outsideEveryGitRoot,requireStandaloneDatabase} from '../../database-files';
import {ApiError} from '../../workflow';
import type {FinancialCapability,FinancialSource} from '../../../shared/tenant-authorization';
import type {SalesRole} from '../../../shared/sales-auth';

export const liveCrmCapabilities=['dashboard','invoices','detail','products','search'] as const;
const ref=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const path=z.string().refine(isAbsolute).transform(value=>resolve(value));
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const liveCrmPlanSchema=z.object({
 version:z.literal(1),source:sourceSchema,bindingRevision:z.number().int().positive(),bindingReference:ref,operatorId:z.string().min(1),
 companyName:z.string().trim().min(1).max(150),from:z.literal('2026-10-01'),through:day,timeZone:z.literal('America/Los_Angeles'),storagePath:path,storageApprovalReference:ref,
 readinessPath:path,approvalReference:ref,createdAt:z.number().int().positive(),expiresAt:z.number().int().positive(),
 capabilities:z.array(z.enum(liveCrmCapabilities)).min(1).max(5),
 roles:z.array(z.enum(['admin','sales_manager','sales_rep'])).min(1).max(3),
 acknowledgeUnverifiedCoverage:z.literal(true),localCrmWrites:z.literal(true),
 contacts:z.object({maximumRecords:z.number().int().min(0).max(200),maximumRequests:z.number().int().min(0).max(400),
  maximumRefreshes:z.number().int().min(0).max(2),transportRetries:z.literal(1),cohortDigest:sha,cohortPath:path}).strict(),
}).strict().refine(p=>p.source.kind==='live'&&p.source.tenantId!=='demo-o1'&&p.through>=p.from&&
 p.expiresAt>p.createdAt&&p.expiresAt-p.createdAt<=86400000&&new Set(p.capabilities).size===p.capabilities.length&&new Set(p.roles).size===p.roles.length);
export type LiveCrmPlan=z.infer<typeof liveCrmPlanSchema>;
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 return value&&typeof value==='object'?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)])):value;
}
export const liveCrmPlanDigest=(input:unknown)=>createHash('sha256').update(JSON.stringify(canonical(liveCrmPlanSchema.parse(input)))).digest('hex');
const envelope=z.object({version:z.literal(1),checkpoint:z.literal('E'),approved:z.literal(true),plan:liveCrmPlanSchema,planDigest:sha,
 approvedAt:z.number().int().positive()}).strict();
const readiness=z.object({version:z.literal(1),planDigest:sha,source:sourceSchema,operatorId:z.string(),bindingRevision:z.number(),
 storagePath:path,through:day,validationPath:path,validationSha256:sha,backupManifestPath:path,
 sourceScanStatus:z.literal('complete'),queue:z.literal(0),comparisonFindings:z.literal(0),duplicates:z.literal(0),
 snapshotCount:z.number().int().positive(),customerCount:z.number().int().positive(),customerIdSetDigest:sha,
 lastSuccessfulSync:z.string(),coverage:z.string(),storageApprovalReference:ref,
}).passthrough();
const policies=new WeakSet<object>();
export interface LiveCrmPolicy {readonly plan:LiveCrmPlan;readonly digest:string;readonly ready:z.infer<typeof readiness>}
export function loadLiveCrmPolicy(env:Record<string,string|undefined>,now=Date.now()):LiveCrmPolicy|undefined{
 if(!env.SALES_LIVE_CRM_APPROVAL_PATH)return undefined;
 if(env.SALES_DATABASE_STARTUP_MODE!=='controlled'||env.SALES_REPORTING_ENABLED!=='false'||env.SALES_CRM_DEMO_MODE!=='true'||
  ['ZOHO_ENABLED','SALES_ZOHO_LIVE_IMPORT_ENABLED','SALES_OPERATIONAL_IMPORT_PANEL_ENABLED','SALES_TENANT_AUTHORIZATION_ENABLED'].some(key=>env[key]==='true'))
  throw Error('Live CRM display requires separate controlled approval with provider/import capabilities off.');
 const approved=envelope.parse(privateCompanyJson(env.SALES_LIVE_CRM_APPROVAL_PATH)),p=approved.plan;
 if(approved.planDigest!==liveCrmPlanDigest(p)||approved.approvedAt<p.createdAt||now<approved.approvedAt||now>=p.expiresAt)
  throw Error('Separate current live CRM approval required.');
 const proof=readiness.parse(privateCompanyJson(p.readinessPath));
 if(JSON.stringify(proof.source)!==JSON.stringify(p.source)||proof.operatorId!==p.operatorId||proof.bindingRevision!==p.bindingRevision||
  proof.storagePath!==p.storagePath||proof.through!==p.through||proof.storageApprovalReference!==p.storageApprovalReference||
  proof.customerIdSetDigest!==p.contacts.cohortDigest||p.contacts.maximumRecords>proof.customerCount)
  throw Error('Live CRM approval does not match the verified source.');
 canonicalDatabaseFile(proof.validationPath);
 if(!outsideEveryGitRoot(proof.validationPath)||lstatSync(proof.validationPath).size>2000000||
  createHash('sha256').update(readFileSync(proof.validationPath)).digest('hex')!==proof.validationSha256)throw Error('Verified private validation required.');
 const backup=z.object({verified:z.literal(true),planDigest:sha,source:z.string(),backup:z.string(),backupSha256:sha}).parse(privateCompanyJson(proof.backupManifestPath));
 canonicalDatabaseFile(backup.backup);
 if(backup.planDigest!==proof.planDigest||backup.source!==p.storagePath||!outsideEveryGitRoot(backup.backup)||
  createHash('sha256').update(readFileSync(backup.backup)).digest('hex')!==backup.backupSha256)throw Error('Verified private source backup required.');
 requireStandaloneDatabase(p.storagePath,[7]);
 if(!outsideEveryGitRoot(p.storagePath))throw Error('Live CRM source must remain outside Git.');
 const result=Object.freeze({plan:p,digest:approved.planDigest,ready:proof});policies.add(result);return result;
}
export function requireLiveCrmPolicy(policy:LiveCrmPolicy|undefined,source:FinancialSource,role:SalesRole,capability:FinancialCapability,bindingRevision:number,now:number){
 if(!policy||!policies.has(policy)||now<policy.plan.createdAt||now>=policy.plan.expiresAt||
  source.kind!=='live'||JSON.stringify(source)!==JSON.stringify(policy.plan.source)||
  bindingRevision!==policy.plan.bindingRevision||!policy.plan.roles.includes(role as 'admin')||
  !policy.plan.capabilities.includes(capability as 'dashboard'))throw new ApiError(403,'Separate current live CRM capability approval required.');
 return policy;
}
export function currentLiveCrmPolicy(policy:LiveCrmPolicy|undefined,now:number){
 return !!policy&&policies.has(policy)&&now>=policy.plan.createdAt&&now<policy.plan.expiresAt;
}
