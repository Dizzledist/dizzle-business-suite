import {createHash} from 'node:crypto';
import {isAbsolute,resolve} from 'node:path';
import {z} from 'zod';
import {calendarDay} from '../../../shared/reporting';
import {ApiError} from '../../workflow';
const ref=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const tenant=z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,79}$/)
 .refine(value=>!/^(?:demo|test|sample|fixture)(?:[-_]|$)/i.test(value));
const privatePath=z.string().refine(isAbsolute,'An absolute private path is required.').transform(value=>resolve(value));
const sourceId=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
export const financialSourceSchema=z.object({tenantId:sourceId,organizationId:z.literal('821729823'),connectionReference:ref,kind:z.enum(['synthetic','live'])})
 .strict().refine(source=>source.tenantId!==source.organizationId,'Internal and external organization IDs must differ.');
export const importPlanSchema=z.object({
 version:z.literal(1),tenantId:tenant,organizationId:z.literal('821729823'),connectionReference:ref,
 bindingRevision:z.number().int().positive(),operatorId:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/),
 from:z.literal('2026-10-01'),through:z.string().refine(value=>{try{calendarDay(value);return true;}catch{return false;}}),
 storageRoot:privatePath,storagePath:privatePath,storageApprovalReference:ref,approvalReference:ref,
 createdAt:z.number().int().positive(),expiresAt:z.number().int().positive(),
 limits:z.object({maxInventoryRequests:z.number().int().min(1).max(1000000),maxAccountsRefreshes:z.number().int().min(0).max(1000),
  maxInvoices:z.number().int().min(1).max(1000000),recordsPerChunk:z.number().int().min(1).max(100),
  pagesPerChunk:z.number().int().min(1).max(5),requestsPerChunk:z.number().int().min(1).max(500),
  chunksPerExecution:z.number().int().min(1).max(100).default(1),
  transportRetries:z.union([z.literal(0),z.literal(1),z.literal(2)])}).strict(),
 allowRescan:z.boolean().default(false),
 expectedEligibleInvoices:z.number().int().nonnegative().nullable(),
 populationEvidenceReference:ref.nullable(),
}).strict().refine(p=>p.tenantId!==p.organizationId&&p.through>=p.from&&p.expiresAt>p.createdAt&&p.expiresAt-p.createdAt<=24*60*60_000)
 .refine(p=>(p.expectedEligibleInvoices===null)===(p.populationEvidenceReference===null));
export type OperationalImportPlan=z.infer<typeof importPlanSchema>;
export function isImportInvoiceDate(value:string|null|undefined,through:string){
 try{if(!value)return false;calendarDay(value);return value>='2026-10-01'&&value<=through;}catch{return false;}
}
function canonical(value:unknown):unknown{
 if(Array.isArray(value))return value.map(canonical);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonical(v)]));
 return value;
}
export function importPlanDigest(input:unknown){
 return createHash('sha256').update(JSON.stringify(canonical(importPlanSchema.parse(input)))).digest('hex');
}
const policies=new WeakSet<object>();
export interface ImportPolicy {readonly enabled:boolean;readonly digest:string|null;readonly reference:string|null}
export function loadImportPolicy(env:Record<string,string|undefined>):ImportPolicy{
 const enabled=env.SALES_ZOHO_LIVE_IMPORT_ENABLED==='true';
 const digest=env.SALES_ZOHO_IMPORT_APPROVED_DIGEST||null,reference=env.SALES_ZOHO_IMPORT_APPROVAL_REFERENCE||null;
 if(digest&&!/^[a-f0-9]{64}$/.test(digest)||reference&&!ref.safeParse(reference).success||enabled&&(!digest||!reference))
  throw new Error('Invalid private import approval configuration.');
 const policy=Object.freeze({enabled,digest,reference});policies.add(policy);return policy;
}
export function requireApprovedImportPlan(input:unknown,policy:ImportPolicy,now:number){
 const plan=importPlanSchema.parse(input);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 if(!policies.has(policy)||!policy.enabled||policy.digest!==importPlanDigest(plan)||policy.reference!==plan.approvalReference||
  now<plan.createdAt||now>=plan.expiresAt||plan.through>today)throw new ApiError(403,'Separate current live-import execution approval required.');
 return plan;
}
