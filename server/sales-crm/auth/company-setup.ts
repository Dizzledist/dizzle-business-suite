import {readFileSync,existsSync,lstatSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import type {IncomingMessage,ServerResponse} from 'node:http';
import {canonicalDatabaseFile,outsideEveryGitRoot} from '../../database-files';
import {ApiError} from '../../workflow';
import {readJsonBody} from '../../http-body';
import {companySetupApi,type CompanySetupView} from '../../../shared/company-setup';
import {openSalesIdentity,type SalesIdentityStore} from './store';
import type {ZohoBindingPolicy} from './zoho-binding';
import type {TenantAuthorization} from './tenant-authorization';
import {hasSessionMutationProtection} from './sessions';

const reference=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const identityId=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const evidenceSchema=z.object({userId:identityId,email:z.email(),reference,homeOrganization:z.literal('demo-o1'),verifiedAt:z.string(),method:z.string().min(1)});
export const companyApprovalSchema=z.object({
 version:z.literal(1),checkpoint:z.literal('B'),approved:z.literal(true),operatorId:identityId,
 tenantId:z.literal('dizzle-distribution'),name:z.literal('Dizzle Distribution'),organizationId:z.literal('821729823'),
 companyEmailReference:reference,provisioningReference:reference,bindingReference:reference,
 approvedAt:z.number().int().positive(),expiresAt:z.number().int().positive(),
 addExistingAdministrator:z.literal(true),preserveHome:z.literal(true),bindExistingConnection:z.literal(true),
 enableFinancialAccess:z.literal(false),
}).strict().refine(p=>p.expiresAt>p.approvedAt&&p.expiresAt-p.approvedAt<=86400000);
type Approval=z.infer<typeof companyApprovalSchema>;
type Evidence=z.infer<typeof evidenceSchema>;
type Plan=ReturnType<TenantAuthorization['planProvisioning']>;
export function privateCompanyJson(path:string){
 canonicalDatabaseFile(path);
 if(!outsideEveryGitRoot(path)||lstatSync(path).size>32000)throw Error('Use a small existing private company record outside Git.');
 return JSON.parse(readFileSync(path,'utf8'));
}
const company={id:'dizzle-distribution',name:'Dizzle Distribution',organizationId:'821729823'} as const;
const contextCookie='__Host-dizzle_sales_organization';
export function organizationContextCookie(id:string|null){
 return contextCookie+'='+(id??'')+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(id?28800:0);
}
export function requestedOrganization(req:IncomingMessage){
 const cookies=(req.headers.cookie??'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(contextCookie+'='));
 if(cookies.length>1)throw new ApiError(400,'Invalid organization selection.');
 return cookies[0]?.slice(contextCookie.length+1)||undefined;
}
export class CompanySetupService {
 private evidence:Evidence;
 private plans=new Map<string,{plan:Plan;approvalDigest:string}>();
 private now:()=>number;
 constructor(private options:{identity:SalesIdentityStore;evidence:unknown;readApproval:()=>unknown|undefined;
  openIdentity:(policy:ZohoBindingPolicy)=>SalesIdentityStore;now?:()=>number}){
  this.evidence=evidenceSchema.parse(options.evidence);this.now=options.now??Date.now;
 }
 private actor(token:string){
  const actor=this.options.identity.tenant.readinessAdministrator(token);
  if(actor.actorId!==this.evidence.userId||actor.homeTenant!==this.evidence.homeOrganization)throw new ApiError(403,'Verified company administrator required.');
  const user=this.options.identity.directory(token,true).users.find(u=>u.id===actor.actorId);
  if(!user||user.email.toLowerCase()!==this.evidence.email.toLowerCase()||user.status!=='active'||user.role!=='admin')
   throw new ApiError(403,'Verified company administrator required.');
  return user;
 }
 private approval(required=false){
  const input=this.options.readApproval();
  if(!input){if(required)throw new ApiError(403,'Separate company provisioning and binding approval required.');return undefined;}
  const record=companyApprovalSchema.parse(input);
  if(record.operatorId!==this.evidence.userId||record.companyEmailReference!==this.evidence.reference)
   throw new ApiError(403,'Company approval does not match verified administrator.');
  if(required&&(this.now()<record.approvedAt||this.now()>=record.expiresAt))throw new ApiError(403,'Current company approval required.');
  return record;
 }
 private policy(record:Approval,digest?:string):ZohoBindingPolicy{
  return {tenantId:company.id,approvalReference:record.bindingReference,connectionReference:'existing-zoho-readonly',
   provisioningApprovalReference:record.provisioningReference,...(digest?{provisioningPlanDigest:digest}:{})};
 }
 canReview(token:string){try{this.actor(token);return true;}catch{return false;}}
 status(token:string,selected?:string):CompanySetupView{
  this.actor(token);const approval=this.approval();
  let active=false,bindingRevision=0,bound=false;
  if(approval){
   const identity=this.options.openIdentity(this.policy(approval));
   try{
    const ready=identity.tenant.readinessAdministrator(token);active=ready.eligible;
    if(active){const binding=identity.tenant.binding(token,true);bindingRevision=binding.revision;bound=binding.state==='approved';}
   }finally{identity.close();}
  }
  const organizations=[{id:this.evidence.homeOrganization,name:'Demo organization'},...(active?[{id:company.id,name:company.name}]:[])];
  if(selected&&!organizations.some(org=>org.id===selected))throw new ApiError(403,'Active organization membership required.');
  return {company,phase:!approval?'approval-required':!active?'ready-to-provision':bound?'bound':'ready-to-bind',
   companyEmailVerified:true,memberActive:active,bindingRevision,readOnly:true,liveAccess:false,
   selectedOrganization:selected??this.evidence.homeOrganization,organizations};
 }
 prepare(token:string){
  const actor=this.actor(token),approval=this.approval(true)!;
  const identity=this.options.openIdentity(this.policy(approval));
  try{
   const plan=identity.tenant.planProvisioning(token,{name:company.name,kind:'live',reference:approval.provisioningReference,
    members:[{userId:actor.id,role:'admin',team:actor.team,status:'active',emailVerificationReference:this.evidence.reference}]});
   // Existing classified or additional membership needs separate review; do not silently reprovision.
   if(plan.priorOrganization!==null||plan.members[0].expectedRevision!==0)throw new ApiError(409,'Company already exists; review current membership and binding.');
   for(const [key,value] of this.plans)if(this.now()-value.plan.createdAt>15*60000)this.plans.delete(key);
   if(this.plans.size>=32)this.plans.clear();
   this.plans.set(createHash('sha256').update(token).digest('hex'),{plan,approvalDigest:createHash('sha256').update(JSON.stringify(approval)).digest('hex')});
   return {digest:plan.digest,company,administrator:actor.name,homePreserved:true,reloginRequired:true,liveAccess:false};
  }finally{identity.close();}
 }
 provision(token:string,digest:string){
  this.actor(token);const approval=this.approval(true)!;
  const key=createHash('sha256').update(token).digest('hex'),saved=this.plans.get(key);
  if(!saved||saved.plan.digest!==digest||saved.approvalDigest!==createHash('sha256').update(JSON.stringify(approval)).digest('hex'))
   throw new ApiError(403,'Prepare the exact approved company plan first.');
  const identity=this.options.openIdentity(this.policy(approval,digest));
  try{
   const result=identity.tenant.applyProvisioning(token,saved.plan,{digest,reference:approval.provisioningReference});
   this.plans.delete(key);return result;
  }finally{identity.close();}
 }
 bind(token:string,revision:number){
  this.actor(token);const approval=this.approval(true)!;
  const identity=this.options.openIdentity(this.policy(approval));
  try{return identity.changeZohoBinding(token,{action:'approve',expectedRevision:revision,approvalReference:approval.bindingReference});}
  finally{identity.close();}
 }
}
export function loadCompanySetup(env:Record<string,string|undefined>,identityPath:string,identity:SalesIdentityStore){
 if(env.SALES_COMPANY_SETUP_ENABLED!=='true')return undefined;
 if(env.SALES_DATABASE_STARTUP_MODE!=='controlled'||!env.SALES_COMPANY_EMAIL_EVIDENCE_PATH||!env.SALES_COMPANY_APPROVAL_PATH)
  throw Error('Controlled company setup requires explicit private evidence and approval paths.');
 const evidence=privateCompanyJson(env.SALES_COMPANY_EMAIL_EVIDENCE_PATH);
 const approvalPath=env.SALES_COMPANY_APPROVAL_PATH;
 // Validate the configured private approval location even before an approval file exists.
 if(!isAbsolute(approvalPath)||!outsideEveryGitRoot(approvalPath))throw Error('Company approvals must stay outside Git.');
 return new CompanySetupService({identity,evidence,readApproval:()=>existsSync(approvalPath)?privateCompanyJson(approvalPath):undefined,
  openIdentity:policy=>openSalesIdentity(identityPath,Date.now,policy,[],{mode:'current'})});
}
export async function companySetupRoute(req:IncomingMessage,res:ServerResponse,url:URL,token:string,
 service:CompanySetupService|undefined,origins:readonly string[]){
 if(!service)throw new ApiError(404,'Route not found.');
 if(url.search)throw new ApiError(400,'Company setup accepts no query parameters.');
 const path=url.pathname.slice(companySetupApi.length);
 if(req.method==='GET'&&!path)return service.status(token,requestedOrganization(req));
 if(req.method!=='POST'||!['/prepare','/provision','/bind','/select'].includes(path))throw new ApiError(404,'Route not found.');
 if(!hasSessionMutationProtection(req,token,origins))throw new ApiError(403,'Company request could not be verified.');
 const input=await readJsonBody(req);
 if(path==='/prepare'){z.object({}).strict().parse(input);return service.prepare(token);}
 if(path==='/provision'){const body=z.object({digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(input);return service.provision(token,body.digest);}
 if(path==='/bind'){const body=z.object({expectedRevision:z.number().int().nonnegative()}).strict().parse(input);return service.bind(token,body.expectedRevision);}
 const body=z.object({organizationId:z.string().min(1).max(80)}).strict().parse(input);
 const view=service.status(token,body.organizationId);res.setHeader('Set-Cookie',organizationContextCookie(view.selectedOrganization));return view;
}
