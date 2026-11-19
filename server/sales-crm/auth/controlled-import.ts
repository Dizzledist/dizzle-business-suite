import {z} from 'zod';
import {companyApprovalSchema,privateCompanyJson} from './company-setup';
import {loadZohoBindingPolicy} from './zoho-binding';
import {importPlanDigest,loadImportPolicy,requireApprovedImportPlan} from './import-policy';
import {loadOptionalImportPlan} from '../reporting/import-service';

const reference=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
// This envelope is a human approval record, separate from the existing plan/policy.
export const controlledImportApprovalSchema=z.object({
 version:z.literal(1),checkpoint:z.literal('C'),approved:z.literal(true),
 planDigest:z.string().regex(/^[a-f0-9]{64}$/),approvalReference:reference,storageApprovalReference:reference,
 operatorId:z.string(),tenantId:z.literal('dizzle-distribution'),organizationId:z.literal('821729823'),
 approvedAt:z.number().int().positive(),expiresAt:z.number().int().positive(),
 storageProtection:z.enum(['encrypted-volume','owner-only-unencrypted-explicitly-accepted']),
 maxTotalChunks:z.literal(1),enableFinancialAccess:z.literal(false),
}).strict().refine(p=>p.expiresAt>p.approvedAt&&p.expiresAt-p.approvedAt<=86400000);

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
  env.SALES_TENANT_PROVISIONING_PLAN_DIGEST||
  l.maxInventoryRequests>40||l.maxAccountsRefreshes>2||l.maxInvoices>10||l.recordsPerChunk>10||
  l.pagesPerChunk!==1||l.requestsPerChunk>40||l.chunksPerExecution!==1||l.transportRetries!==0||
  plan.allowRescan||plan.expectedEligibleInvoices!==null||plan.populationEvidenceReference!==null)
  throw Error('Controlled import does not match the separately approved bounded plan.');
 return Object.freeze({maxTotalChunks:1,initialOnly:true});
}
