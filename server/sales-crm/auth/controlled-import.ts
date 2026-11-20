import {z} from 'zod';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {companyApprovalSchema,privateCompanyJson} from './company-setup';
import {loadZohoBindingPolicy} from './zoho-binding';
import {importPlanDigest,loadImportPolicy,requireApprovedImportPlan} from './import-policy';
import {loadOptionalImportPlan} from '../reporting/import-service';
import {canonicalDatabaseFile,outsideEveryGitRoot} from '../../database-files';

const reference=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const base={
 version:z.literal(1),approved:z.literal(true),planDigest:digest,approvalReference:reference,storageApprovalReference:reference,
 operatorId:z.string(),tenantId:z.literal('dizzle-distribution'),organizationId:z.literal('821729823'),
 approvedAt:z.number().int().positive(),expiresAt:z.number().int().positive(),
 storageProtection:z.enum(['encrypted-volume','owner-only-unencrypted-explicitly-accepted']),
 enableFinancialAccess:z.literal(false),
};
// A later approval cannot expand C. D requires its own exact digest and verified C evidence.
export const controlledImportApprovalSchema=z.discriminatedUnion('checkpoint',[
 z.object({...base,checkpoint:z.literal('C'),maxTotalChunks:z.literal(1)}).strict(),
 z.object({...base,checkpoint:z.literal('D'),maxTotalChunks:z.number().int().min(1).max(100),
  priorPlanDigest:digest,validationPath:z.string(),backupManifestPath:z.string()}).strict(),
]).refine(p=>p.expiresAt>p.approvedAt&&p.expiresAt-p.approvedAt<=86400000);

function requireInitialValidation(approval:Extract<z.infer<typeof controlledImportApprovalSchema>,{checkpoint:'D'}>,storagePath:string){
 const proof=z.object({planDigest:digest,readOnlyVerification:z.literal(true),sourceOrganizationVerified:z.literal(true),
  actualInvoiceSnapshots:z.number().int().min(1).max(10),comparisonFindings:z.literal(0),duplicates:z.literal(0),
  budget:z.object({inventoryAttempts:z.number().int().min(1).max(40),refreshAttempts:z.number().int().min(0).max(2),
   distinctInvoiceDetails:z.number().int().min(1).max(10),chunks:z.literal(1)}),
  financialDisplayEnabled:z.literal(false)}).parse(privateCompanyJson(approval.validationPath));
 const backup=z.object({verified:z.literal(true),planDigest:digest,source:z.string(),backup:z.string(),backupSha256:digest})
  .parse(privateCompanyJson(approval.backupManifestPath));
 canonicalDatabaseFile(backup.backup);
 if(proof.planDigest!==approval.priorPlanDigest||backup.planDigest!==proof.planDigest||backup.source!==storagePath||
  !outsideEveryGitRoot(backup.backup)||createHash('sha256').update(readFileSync(backup.backup)).digest('hex')!==backup.backupSha256)
  throw Error('Verified initial import and consistent private backup required.');
}

export function loadControlledImport(env:Record<string,string|undefined>,now=Date.now()){
 const requested=['ZOHO_ENABLED','SALES_ZOHO_LIVE_IMPORT_ENABLED','SALES_OPERATIONAL_IMPORT_PANEL_ENABLED']
  .some(key=>env[key]==='true')||!!env.SALES_CONTROLLED_IMPORT_APPROVAL_PATH;
 if(!requested)return undefined;
 if(env.SALES_DATABASE_STARTUP_MODE!=='controlled'||env.SALES_REPORTING_ENABLED!=='false'||
  env.SALES_CRM_ENABLED!=='true'||env.SALES_CRM_AUTH_ENABLED!=='true'||env.SALES_CRM_PASSWORD_ENABLED!=='true'||
  env.ZOHO_ENABLED!=='true'||env.SALES_ZOHO_LIVE_IMPORT_ENABLED!=='true'||env.SALES_OPERATIONAL_IMPORT_PANEL_ENABLED!=='true'||
  env.SALES_TENANT_AUTHORIZATION_ENABLED==='true')throw Error('Controlled import requires account-only runtime and separate approval.');
 if(!env.SALES_CONTROLLED_IMPORT_APPROVAL_PATH||!env.SALES_COMPANY_APPROVAL_PATH)throw Error('Private controlled import approval required.');
 const approval=controlledImportApprovalSchema.parse(privateCompanyJson(env.SALES_CONTROLLED_IMPORT_APPROVAL_PATH));
 const company=companyApprovalSchema.parse(privateCompanyJson(env.SALES_COMPANY_APPROVAL_PATH));
 const plan=loadOptionalImportPlan(env),policy=loadImportPolicy(env),binding=loadZohoBindingPolicy(env);
 if(!plan)throw Error('Private import plan required.');
 requireApprovedImportPlan(plan,policy,now);
 const l=plan.limits;
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now));
 if(now<approval.approvedAt||now>=approval.expiresAt||approval.expiresAt!==plan.expiresAt||approval.approvedAt<plan.createdAt||plan.through!==today||
  approval.planDigest!==importPlanDigest(plan)||approval.approvalReference!==plan.approvalReference||
  approval.storageApprovalReference!==plan.storageApprovalReference||approval.operatorId!==plan.operatorId||
  plan.tenantId!==approval.tenantId||plan.organizationId!==approval.organizationId||
  company.operatorId!==plan.operatorId||company.tenantId!==plan.tenantId||company.organizationId!==plan.organizationId||
  !binding||binding.tenantId!==plan.tenantId||binding.approvalReference!==company.bindingReference||
  binding.connectionReference!==plan.connectionReference||plan.connectionReference!=='existing-zoho-readonly'||
  binding.provisioningApprovalReference!==company.provisioningReference||
  env.SALES_TENANT_PROVISIONING_PLAN_DIGEST||plan.allowRescan||
  plan.expectedEligibleInvoices!==null||plan.populationEvidenceReference!==null)
  throw Error('Controlled import does not match the separately approved bounded plan.');
 if(approval.checkpoint==='C'){
  if(l.maxInventoryRequests>40||l.maxAccountsRefreshes>2||l.maxInvoices>10||l.recordsPerChunk>10||
   l.pagesPerChunk!==1||l.requestsPerChunk>40||l.chunksPerExecution!==1||l.transportRetries!==0)
   throw Error('Controlled import does not match the separately approved bounded plan.');
  return Object.freeze({maxTotalChunks:1,initialOnly:true});
 }
 if(l.maxInventoryRequests>1000||l.maxAccountsRefreshes>10||l.maxInvoices>500||l.recordsPerChunk>25||
  l.pagesPerChunk>2||l.requestsPerChunk>100||l.chunksPerExecution>approval.maxTotalChunks||l.transportRetries>1||
  approval.priorPlanDigest===approval.planDigest)throw Error('Expanded import exceeds the separately approved limits.');
 requireInitialValidation(approval,plan.storagePath);
 return Object.freeze({maxTotalChunks:approval.maxTotalChunks,initialOnly:false});
}
