import { createHash, randomBytes } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { ApiError } from '../../workflow';
import { transaction } from '../../sqlite';
import { financialCapabilities, type FinancialCapability, type FinancialSource, type TenantBindingView } from '../../../shared/tenant-authorization';
import type { SalesRole } from '../../../shared/sales-auth';
import { zohoOrganizationId } from '../zoho/config';
import type { ZohoBindingPolicy } from './zoho-binding';
import {requireApprovedImportPlan,importPlanDigest,financialSourceSchema as sourceSchema,type ImportPolicy,type OperationalImportPlan} from './import-policy';
import {requireLiveCrmPolicy,currentLiveCrmPolicy,type LiveCrmPolicy} from './live-crm';

export interface InternalEmployeeSession { id:string;organization_id:string;password_authenticated:number }
type Member={user_id:string;organization_id:string;name:string;role:SalesRole;team_id:string|null;status:string;
 zoho_salesperson_id:string|null;mapping_revision:number;origin:string;revision:number;credential_ready:number};
type Event={tenant_id:string;organization_id:string;connection_reference:string;revision:number;state:'approved'|'revoked';
 approval_reference:string;actor_id:string;at:number;event_kind:string};
const reference=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/);
const id=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const credentials=z.union([
 z.object({sessionToken:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict(),
 z.object({workloadToken:z.string().regex(/^[A-Za-z0-9_-]{43}$/)}).strict(),
]);
export {sourceSchema};
const digest=(token:string)=>createHash('sha256').update('financial-workload\0'+token).digest('hex');
export const liveFinancialCapabilities:Readonly<Record<FinancialCapability,false>>=Object.freeze(
 Object.fromEntries(financialCapabilities.map(capability=>[capability,false])) as Record<FinancialCapability,false>);

export class TenantAuthorization {
 constructor(private db:DatabaseSync, private session:(token:string|undefined)=>InternalEmployeeSession|undefined,
  private policy:ZohoBindingPolicy|undefined,private now:()=>number,
  private syntheticCapabilities:readonly FinancialCapability[]=[],private readonlySession:(token:string|undefined)=>InternalEmployeeSession|undefined=session,private livePolicy?:LiveCrmPolicy) {}
 private actor(token:string) {
  const actor=this.session(token);if(!actor)throw new ApiError(401,'Company sign-in required.');return actor;
 }
 private target(actor:InternalEmployeeSession){return this.policy?.tenantId??actor.organization_id;}
 private member(userId:string,tenant:string):Member {
  const row=this.db.prepare(`SELECT m.*,u.name,c.password_hash IS NOT NULL AS credential_ready
   FROM sales_memberships m JOIN sales_users u ON u.id=m.user_id
   LEFT JOIN sales_password_credentials c ON c.user_id=u.id
   WHERE m.organization_id=? AND m.user_id=? AND m.status='active' AND u.status='active'`).get(tenant,userId) as Member|undefined;
  if(!row)throw new ApiError(403,'Active organization membership required.');return row;
 }
 private admin(token:string) {
  const actor=this.actor(token),tenant=this.target(actor),member=this.member(actor.id,tenant);
  if(!actor.password_authenticated||member.role!=='admin')throw new ApiError(403,'Password administrator membership required.');
  return {actor,tenant,member};
 }
 private latest(tenant:string) {
  return this.db.prepare('SELECT * FROM sales_binding_events WHERE tenant_id=? ORDER BY revision DESC LIMIT 1').get(tenant) as Event|undefined;
 }
 private audit(tenant:string,actor:string,target:string|null,action:string,ref:string,details:object){
  this.db.prepare(`INSERT INTO sales_tenant_audit(organization_id,actor_id,target_id,action,at,reference,details)
   VALUES(?,?,?,?,?,?,?)`).run(tenant,actor,target,action,this.now(),ref,JSON.stringify(details));
 }
 canReview(token:string){try{this.admin(token);return true;}catch{return false;}}
 binding(token:string,review=false):TenantBindingView {
  const {tenant}=this.admin(token),event=this.latest(tenant);
  const result:TenantBindingView={tenantId:tenant,organizationId:zohoOrganizationId,
   eligible:tenant===this.policy?.tenantId,state:event?.state??'unconfigured',revision:event?.revision??0,liveAccess:false};
  if(review){
   const org=this.db.prepare('SELECT * FROM sales_organizations WHERE id=?').get(tenant)!;
   const rows=this.db.prepare(`SELECT m.*,u.name,c.password_hash IS NOT NULL AS credential_ready,u.status AS employee_status
    FROM sales_memberships m JOIN sales_users u ON u.id=m.user_id LEFT JOIN sales_password_credentials c ON c.user_id=u.id
    WHERE m.organization_id=? ORDER BY u.name,u.id`).all(tenant);
   const unknown=this.db.prepare(`SELECT s.salesperson_id FROM sales_source_salespeople s LEFT JOIN sales_salesperson_owners o
    ON o.organization_id=s.tenant_id AND o.salesperson_id=s.salesperson_id WHERE s.tenant_id=? AND s.organization_id=? AND o.user_id IS NULL
    ORDER BY s.salesperson_id`).all(tenant,zohoOrganizationId);
   const history=this.db.prepare('SELECT * FROM sales_binding_events WHERE tenant_id=? ORDER BY revision DESC LIMIT 50').all(tenant) as unknown as Event[];
   const approved=this.db.prepare("SELECT * FROM sales_binding_events WHERE tenant_id=? AND state='approved' AND event_kind<>'legacy-checkpoint' ORDER BY revision DESC LIMIT 1").get(tenant) as Event|undefined;
   const revoked=history.find(e=>e.state==='revoked');
   result.review={name:String(org.name),kind:org.source_kind as 'unclassified'|'synthetic'|'live',
    connectionReference:event?.connection_reference??this.policy?.connectionReference??'existing-zoho-readonly',
    approvedBy:approved?.actor_id??null,approvedAt:approved?new Date(approved.at).toISOString():null,
    revokedBy:revoked?.actor_id??null,revokedAt:revoked?new Date(revoked.at).toISOString():null,
    authorizedEmployeeCount:rows.filter(r=>r.status==='active'&&r.employee_status==='active'&&r.credential_ready===1).length,
    mappedSalespersonCount:rows.filter(r=>r.status==='active'&&r.employee_status==='active'&&r.zoho_salesperson_id!==null).length,
    unmappedSalespersonCount:unknown.length,unmappedSalespersonIds:unknown.map(r=>String(r.salesperson_id)),
    members:rows.map(r=>({id:String(r.user_id),name:String(r.name),role:r.role as SalesRole,team:r.team_id as string|null,
     status:r.employee_status==='active'?String(r.status):'disabled',credentialReady:r.credential_ready===1,
     salespersonId:r.zoho_salesperson_id as string|null,mappingRevision:Number(r.mapping_revision)})),
    history:history.map(e=>({revision:e.revision,state:e.state,actorId:e.actor_id,at:new Date(e.at).toISOString(),
     reference:e.approval_reference,kind:e.event_kind}))};
  }
  return result;
 }
 changeBinding(token:string,input:{action:'approve'|'revoke';expectedRevision:number;approvalReference:string}) {
  return transaction(this.db,()=>{
   const {actor,tenant}=this.admin(token),policy=this.policy;
   if(!policy||policy.tenantId!==tenant||input.approvalReference!==policy.approvalReference)
    throw new ApiError(403,'A server-approved live tenant and approval reference are required.');
   const old=this.latest(tenant),revision=old?.revision??0;
   if(revision!==input.expectedRevision)throw new ApiError(409,'The binding changed. Reload before updating.');
   const state=input.action==='approve'?'approved':'revoked';
   try{this.db.prepare('INSERT INTO sales_binding_events VALUES(?,?,?,?,?,?,?,?,?)')
    .run(tenant,zohoOrganizationId,policy.connectionReference??'existing-zoho-readonly',revision+1,state,policy.approvalReference,actor.id,this.now(),'administrator-review');}
   catch{throw new ApiError(409,'Conflicting external organization association or binding revision.');}
   this.audit(tenant,actor.id,actor.id,'binding-'+state,policy.approvalReference,{before:old?.state??'unconfigured',after:state,revision:revision+1});
   this.db.prepare(`INSERT INTO sales_identity_audit(organization_id,actor_id,target_id,action,at,change_details)
    VALUES(?,?,?,'zoho-organization-binding-changed',?,?)`).run(tenant,actor.id,actor.id,this.now(),JSON.stringify({organizationId:zohoOrganizationId,before:old?.state??'unconfigured',after:state,revision:revision+1,reference:policy.approvalReference}));
   return this.binding(token);
  });
 }
 setMapping(token:string,input:unknown) {
  const next=z.object({userId:id,salespersonId:z.string().regex(/^[1-9]\d{0,39}$/).nullable(),
   verificationReference:reference,expectedRevision:z.number().int().nonnegative()}).strict().parse(input);
  return transaction(this.db,()=>{
   const {tenant,actor}=this.admin(token),target=this.member(next.userId,tenant);
   if(target.mapping_revision!==next.expectedRevision)throw new ApiError(409,'The salesperson mapping changed.');
   if(next.salespersonId){
    const owner=this.db.prepare('SELECT user_id FROM sales_salesperson_owners WHERE organization_id=? AND salesperson_id=?')
     .get(tenant,next.salespersonId);
    if(owner&&owner.user_id!==next.userId)throw new ApiError(409,'Salesperson identity already belongs to another employee. Review historical credit separately.');
   }
   try{
    if(target.origin==='home'){
     if(actor.organization_id!==tenant)throw new ApiError(400,'Home mapping changes require the existing home administrator workflow.');
     if(next.salespersonId)this.db.prepare(`INSERT INTO sales_user_zoho_mappings VALUES(?,?,?,?,?,?) ON CONFLICT(organization_id,user_id)
      DO UPDATE SET zoho_salesperson_id=excluded.zoho_salesperson_id,verification_reference=excluded.verification_reference,
      verified_by=excluded.verified_by,verified_at=excluded.verified_at`).run(tenant,next.userId,next.salespersonId,next.verificationReference,actor.id,this.now());
     else this.db.prepare('DELETE FROM sales_user_zoho_mappings WHERE organization_id=? AND user_id=?').run(tenant,next.userId);
    }else{
     if(next.salespersonId)this.db.prepare('INSERT OR IGNORE INTO sales_salesperson_owners VALUES(?,?,?,?,?,?)')
      .run(tenant,next.salespersonId,next.userId,next.verificationReference,actor.id,this.now());
     this.db.prepare(`UPDATE sales_memberships SET zoho_salesperson_id=?,mapping_reference=?,mapped_by=?,mapped_at=?,
      mapping_revision=mapping_revision+1 WHERE organization_id=? AND user_id=?`)
      .run(next.salespersonId,next.verificationReference,actor.id,this.now(),tenant,next.userId);
    }
   }catch{throw new ApiError(409,'Duplicate or conflicting salesperson mapping.');}

   this.audit(tenant,actor.id,next.userId,'salesperson-mapping-reviewed',next.verificationReference,
    {before:target.zoho_salesperson_id,after:next.salespersonId});
   return this.binding(token,true);
  });
 }
 planProvisioning(token:string,input:unknown) {
  const actor=this.actor(token);
  const home=this.member(actor.id,actor.organization_id);
  if(!actor.password_authenticated||home.role!=='admin'||!this.policy)throw new ApiError(403,'Trusted administrator and server tenant policy required.');
  const data=z.object({name:z.string().trim().min(1).max(150),kind:z.enum(['synthetic','live']),reference,
   members:z.array(z.object({userId:id,role:z.enum(['admin','sales_manager','sales_rep']),team:z.string().max(80).nullable(),
    status:z.enum(['active','pending','disabled']),emailVerificationReference:reference}).strict()).min(1).max(250)}).strict().parse(input);
  if(new Set(data.members.map(m=>m.userId)).size!==data.members.length)throw new ApiError(400,'Duplicate membership.');
  if(!data.members.some(m=>m.userId===actor.id&&m.role==='admin'&&m.status==='active'))throw new ApiError(400,'Preserve an approved administrator membership.');
  const members=data.members.map(m=>{
   const user=this.db.prepare('SELECT id,organization_id,role,team_id,status,email FROM sales_users WHERE id=? AND organization_id=?')
    .get(m.userId,actor.organization_id);
   if(!user)throw new ApiError(403,'Employee must belong to the approving source organization.');
   if(user.organization_id===this.policy!.tenantId&&(m.role!==user.role||m.status!==user.status||m.team!==user.team_id))
    throw new ApiError(400,'Use existing employee controls for home membership changes.');
   const prior=this.db.prepare('SELECT revision FROM sales_memberships WHERE organization_id=? AND user_id=?')
    .get(this.policy!.tenantId,m.userId);
   return {...m,verifiedEmail:String(user.email),homeOrganizationId:String(user.organization_id),expectedRevision:Number(prior?.revision??0),sourceStatus:String(user.status)};
  });
  const org=this.db.prepare('SELECT * FROM sales_organizations WHERE id=?').get(this.policy.tenantId);
  if(this.db.prepare('SELECT 1 FROM sales_memberships m JOIN sales_salesperson_owners o ON o.organization_id=m.organization_id AND o.salesperson_id=m.zoho_salesperson_id WHERE m.organization_id=? AND m.user_id<>o.user_id').get(this.policy.tenantId)) throw new ApiError(409,'Conflicting legacy salesperson history requires independent review.');
  const payload={version:1,tenantId:this.policy.tenantId,name:data.name,kind:data.kind,reference:data.reference,
   actorId:actor.id,createdAt:this.now(),priorOrganization:org?JSON.stringify(org):null,members};
  return {...payload,digest:createHash('sha256').update(JSON.stringify(payload)).digest('hex')};
 }
 applyProvisioning(token:string,plan:ReturnType<TenantAuthorization['planProvisioning']>,approval:{digest:string;reference:string}){
  return transaction(this.db,()=>{
   const actor=this.actor(token),home=this.member(actor.id,actor.organization_id);
   const {digest:expected,...payload}=plan;
   const regenerated=this.planProvisioning(token,{name:plan.name,kind:plan.kind,reference:plan.reference,
    members:plan.members.map(({userId,role,team,status,emailVerificationReference})=>({userId,role,team,status,emailVerificationReference}))});
   if(JSON.stringify(regenerated.members)!==JSON.stringify(plan.members))throw new ApiError(409,'Provisioning membership evidence changed.');
   if(home.role!=='admin'||!actor.password_authenticated||actor.id!==plan.actorId||!this.policy||
    plan.tenantId!==this.policy.tenantId||this.now()<plan.createdAt||this.now()-plan.createdAt>15*60000||
    approval.digest!==expected||createHash('sha256').update(JSON.stringify(payload)).digest('hex')!==expected)
    throw new ApiError(403,'Reviewed unexpired provisioning plan required.');
   const required=plan.kind==='live'?this.policy.provisioningApprovalReference:this.policy.approvalReference;
   if(!required||approval.reference!==required||(plan.kind==='live'&&this.policy.provisioningPlanDigest!==expected))throw new ApiError(403,'Separate server-approved organization provisioning reference required.');
   const org=this.db.prepare('SELECT * FROM sales_organizations WHERE id=?').get(plan.tenantId);
   if((org?JSON.stringify(org):null)!==plan.priorOrganization||(org&&org.source_kind!=='unclassified'&&(org.source_kind!==plan.kind||org.name!==plan.name)))
    throw new ApiError(409,'Organization changed or already classified; separate review required.');
   for(const member of plan.members){
    const user=this.db.prepare('SELECT organization_id,status FROM sales_users WHERE id=?').get(member.userId);
    const previous=this.db.prepare('SELECT revision FROM sales_memberships WHERE organization_id=? AND user_id=?').get(plan.tenantId,member.userId);
    if(!user||user.organization_id!==member.homeOrganizationId||user.status!==member.sourceStatus||Number(previous?.revision??0)!==member.expectedRevision)
     throw new ApiError(409,'Membership changed after planning.');
   }
   if(org?.source_kind==='unclassified')this.db.prepare('UPDATE sales_organizations SET name=?,source_kind=?,provisioning_reference=?,provisioned_by=?,provisioned_at=? WHERE id=?')
    .run(plan.name,plan.kind,approval.reference,actor.id,this.now(),plan.tenantId);
   else if(!org)this.db.prepare('INSERT INTO sales_organizations VALUES(?,?,?,?,?,?)').run(plan.tenantId,plan.name,plan.kind,approval.reference,actor.id,this.now());
   for(const m of plan.members){
    if(m.homeOrganizationId!==plan.tenantId){
     this.db.prepare(`INSERT INTO sales_memberships(organization_id,user_id,origin,role,team_id,status,approval_reference,approved_by,updated_at,revision)
      VALUES(?,?,'additional',?,?,?,?,?,?,?) ON CONFLICT(organization_id,user_id) DO UPDATE SET role=excluded.role,
      team_id=excluded.team_id,status=excluded.status,approval_reference=excluded.approval_reference,
      approved_by=excluded.approved_by,updated_at=excluded.updated_at,revision=excluded.revision`)
      .run(plan.tenantId,m.userId,m.role,m.team,m.status,m.emailVerificationReference,actor.id,this.now(),m.expectedRevision+1);
     this.db.prepare('DELETE FROM sales_sessions WHERE user_id=?').run(m.userId);
    }
    this.audit(plan.tenantId,actor.id,m.userId,'membership-provisioned',m.emailVerificationReference,
     {role:m.role,team:m.team,status:m.status,homeOrganizationPreserved:m.homeOrganizationId,planDigest:expected});
   }
   this.audit(plan.tenantId,actor.id,null,'organization-provisioned',approval.reference,{kind:plan.kind,planDigest:expected});
   return {tenantId:plan.tenantId,liveAccess:false as const,reloginRequired:true as const};
  });
 }
 changeMembership(token:string,input:unknown){
  const next=z.object({userId:id,role:z.enum(['admin','sales_manager','sales_rep']),team:z.string().max(80).nullable(),
   status:z.enum(['active','disabled']),expectedRevision:z.number().int().positive(),reference}).strict().parse(input);
  return transaction(this.db,()=>{
   const {tenant,actor}=this.admin(token);
   const row=this.db.prepare('SELECT * FROM sales_memberships WHERE organization_id=? AND user_id=?').get(tenant,next.userId);
   if(!row||row.origin!=='additional')throw new ApiError(400,'Use the existing employee controls for home memberships.');
   if(row.revision!==next.expectedRevision)throw new ApiError(409,'Membership changed.');
   if(row.role==='admin'&&row.status==='active'&&(next.role!=='admin'||next.status!=='active')&&
    !this.db.prepare(`SELECT 1 FROM sales_memberships m JOIN sales_users u ON u.id=m.user_id
     WHERE m.organization_id=? AND m.user_id<>? AND m.role='admin' AND m.status='active' AND u.status='active'
     AND EXISTS(SELECT 1 FROM sales_password_credentials c WHERE c.user_id=m.user_id AND c.password_hash IS NOT NULL)`).get(tenant,next.userId))
    throw new ApiError(409,'Preserve an active organization administrator.');
   this.db.prepare(`UPDATE sales_memberships SET role=?,team_id=?,status=?,revision=revision+1,
    approval_reference=?,approved_by=?,updated_at=? WHERE organization_id=? AND user_id=?`)
    .run(next.role,next.team,next.status,next.reference,actor.id,this.now(),tenant,next.userId);
   this.db.prepare('DELETE FROM sales_sessions WHERE user_id=?').run(next.userId);
   this.audit(tenant,actor.id,next.userId,'membership-access-changed',next.reference,{role:next.role,team:next.team,status:next.status});
  });
 }

 readinessAdministrator(token:string){
  const actor=this.readonlySession(token);
  if(!actor||!actor.password_authenticated)throw new ApiError(401,'Company password sign-in required.');
  const home=this.member(actor.id,actor.organization_id),target=this.policy?.tenantId??actor.organization_id;
  let relevant:Member|undefined;try{relevant=this.member(actor.id,target);}catch{/* No authority from an unrelated home organization. */}
  if(home.role!=='admin'&&relevant?.role!=='admin')throw new ApiError(403,'Administrator readiness access required.');
  const allowed=relevant?.role==='admin';
  const org=allowed?this.db.prepare('SELECT name,source_kind FROM sales_organizations WHERE id=?').get(target):undefined;
  const binding=allowed?this.latest(target):undefined;
  return {actorId:actor.id,homeTenant:actor.organization_id,tenantId:allowed?target:null,
   name:org?String(org.name):null,kind:org?String(org.source_kind):null,
   bindingState:binding?.state??'unconfigured',bindingRevision:binding?.revision??0,
   eligible:!!allowed&&target===this.policy?.tenantId&&org?.source_kind==='live'&&target!=='demo-o1'};
 }
 authorizeImport(input:unknown,sourceInput:unknown,planInput:unknown,policy:ImportPolicy){
  const plan=requireApprovedImportPlan(planInput,policy,this.now()),source=sourceSchema.parse(sourceInput),parsed=credentials.safeParse(input);
  if(!parsed.success||source.kind!=='live'||source.tenantId!==plan.tenantId||source.organizationId!==plan.organizationId||
   source.connectionReference!==plan.connectionReference)throw new ApiError(403,'Approved live-import identity and source required.');
  let userId:string;
  if('sessionToken' in parsed.data){
   const actor=this.readonlySession(parsed.data.sessionToken);
   if(!actor||!actor.password_authenticated)throw new ApiError(401,'Company password sign-in required.');
   userId=actor.id;
  }else{
   const row=this.db.prepare(`SELECT w.* FROM sales_financial_workloads w JOIN sales_import_workload_context c ON c.token_digest=w.token_digest
    WHERE w.token_digest=? AND w.revoked_at IS NULL AND w.expires_at>? AND c.plan_digest=? AND c.source_kind='live'`)
    .get(digest(parsed.data.workloadToken),this.now(),importPlanDigest(plan));
   if(!row||row.tenant_id!==source.tenantId||row.organization_id!==source.organizationId||
    row.connection_reference!==source.connectionReference||row.binding_revision!==plan.bindingRevision)throw new ApiError(403,'Import workload authorization denied.');
   userId=String(row.issued_by);
  }
  const member=this.member(userId,source.tenantId),binding=this.latest(source.tenantId);
  const org=this.db.prepare('SELECT source_kind FROM sales_organizations WHERE id=?').get(source.tenantId);
  if(member.role!=='admin'||!member.credential_ready||userId!==plan.operatorId||org?.source_kind!=='live'||
   !this.policy||this.policy.tenantId!==source.tenantId||this.policy.connectionReference&&this.policy.connectionReference!==source.connectionReference||
   !binding||binding.state!=='approved'||binding.revision!==plan.bindingRevision||binding.organization_id!==source.organizationId||
   binding.connection_reference!==source.connectionReference||binding.approval_reference!==this.policy.approvalReference)
   throw new ApiError(403,'Current approved company administrator membership and binding required.');
  return {source,plan,planId:importPlanDigest(plan),userId,bindingRevision:binding.revision};
 }
 issueImportWorkload(token:string,plan:OperationalImportPlan,policy:ImportPolicy,lifetimeMs:number){
  const permit=this.authorizeImport({sessionToken:token},{tenantId:plan.tenantId,organizationId:plan.organizationId,
   connectionReference:plan.connectionReference,kind:'live'},plan,policy);
  if(!Number.isInteger(lifetimeMs)||lifetimeMs<1000||lifetimeMs>3600000)throw new ApiError(400,'Bounded import workload lifetime required.');
  const value=randomBytes(32).toString('base64url'),expires=Math.min(this.now()+lifetimeMs,plan.expiresAt);
  transaction(this.db,()=>{
   this.db.prepare('INSERT INTO sales_financial_workloads VALUES(?,?,?,?,?,?,?,?,?,NULL)')
    .run(digest(value),plan.tenantId,plan.organizationId,plan.connectionReference,'sync',plan.bindingRevision,permit.userId,this.now(),expires);
   this.db.prepare("INSERT INTO sales_import_workload_context VALUES(?,?,'live')").run(digest(value),permit.planId);
   this.audit(plan.tenantId,permit.userId,null,'import-workload-issued','separately-approved-import',{planId:permit.planId,expiresAt:expires});
  });return value;
 }
 private sourceAttribution(tenant:string,salespersonId:string|null){
  if(!salespersonId)return {sourceSalespersonId:null,employeeId:null,status:'missing-source-id',reference:null};
  const owner=this.db.prepare(`SELECT o.user_id,o.reference,m.status,u.status AS employee_status,m.zoho_salesperson_id
   FROM sales_salesperson_owners o JOIN sales_memberships m ON m.organization_id=o.organization_id AND m.user_id=o.user_id
   JOIN sales_users u ON u.id=o.user_id WHERE o.organization_id=? AND o.salesperson_id=?`).get(tenant,salespersonId);
  return {sourceSalespersonId:salespersonId,employeeId:owner?String(owner.user_id):null,
   status:!owner?'unmapped':owner.status!=='active'||owner.employee_status!=='active'?'inactive-owner':
    owner.zoho_salesperson_id===salespersonId?'approved-current-mapping':'approved-source-owner',
   reference:owner?String(owner.reference):null};
 }
 importAttribution(credentials:unknown,source:FinancialSource,plan:OperationalImportPlan,policy:ImportPolicy,salespersonId:string|null){
  this.authorizeImport(credentials,source,plan,policy);return this.sourceAttribution(source.tenantId,salespersonId);
 }
 previewAttribution(token:string,tenant:string,salespersonId:string|null){
  const review=this.readinessAdministrator(token);
  if(tenant!==review.homeTenant&&tenant!==review.tenantId)throw new ApiError(403,'Preview organization membership required.');
  return this.sourceAttribution(tenant,salespersonId);
 }

 observeSyntheticSalespeople(source:FinancialSource,ids:readonly string[]){
  const parsed=sourceSchema.parse(source),org=this.db.prepare('SELECT source_kind FROM sales_organizations WHERE id=?').get(parsed.tenantId);
  if(parsed.kind!=='synthetic'||org?.source_kind!=='synthetic'||parsed.tenantId!==this.policy?.tenantId||
   parsed.connectionReference!==(this.policy.connectionReference??'existing-zoho-readonly'))throw new ApiError(403,'Synthetic source observations only.');
  transaction(this.db,()=>{for(const value of ids){
   if(!/^[1-9]\d{0,39}$/.test(value))throw new ApiError(400,'Invalid source salesperson identifier.');
   this.db.prepare('INSERT OR REPLACE INTO sales_source_salespeople VALUES(?,?,?,?)').run(parsed.tenantId,parsed.organizationId,value,this.now());
  }});
 }
 authorize(input:unknown,sourceInput:unknown,capability:FinancialCapability){
  if(!financialCapabilities.includes(capability))throw new ApiError(403,'Financial capability unavailable.');
  const parsed=credentials.safeParse(input),sourceParsed=sourceSchema.safeParse(sourceInput);
  if(!parsed.success||!sourceParsed.success)throw new ApiError(403,'Trusted financial identity and source required.');
  const source=sourceParsed.data,org=this.db.prepare('SELECT source_kind FROM sales_organizations WHERE id=?').get(source.tenantId);
  let userId:string,workload=false,workloadRevision:number|undefined,password=false;
  if('sessionToken' in parsed.data){const actor=this.actor(parsed.data.sessionToken);userId=actor.id;password=actor.password_authenticated===1;}
  else{
   const row=this.db.prepare(`SELECT * FROM sales_financial_workloads WHERE token_digest=? AND revoked_at IS NULL AND expires_at>?`)
    .get(digest(parsed.data.workloadToken),this.now());
   if(!row||row.tenant_id!==source.tenantId||row.organization_id!==source.organizationId||
    row.connection_reference!==source.connectionReference||capability!=='sync')throw new ApiError(403,'Workload authorization denied.');
   userId=String(row.issued_by);workload=true;workloadRevision=Number(row.binding_revision);
  }
  const member=this.member(userId,source.tenantId),binding=this.latest(source.tenantId);
  if(!this.policy||this.policy.tenantId!==source.tenantId||source.tenantId==='demo-o1'||!binding||binding.state!=='approved'||
   binding.organization_id!==source.organizationId||binding.connection_reference!==source.connectionReference||
   binding.approval_reference!==this.policy.approvalReference||binding.connection_reference!==(this.policy.connectionReference??'existing-zoho-readonly')||
   workload&&workloadRevision!==binding.revision)throw new ApiError(403,'Approved organization binding required.');
  const live=source.kind==='live'||org?.source_kind==='live';
  if(live){
   if(!this.livePolicy)throw new ApiError(403,'Live financial capabilities are disabled.');
   if(source.kind!=='live'||org?.source_kind!=='live'||workload||!password||!member.credential_ready)throw new ApiError(403,'Live CRM password membership required.');
   requireLiveCrmPolicy(this.livePolicy,source,member.role,capability,binding.revision,this.now());
  }else if(source.kind!=='synthetic'||org?.source_kind!=='synthetic'||!this.syntheticCapabilities.includes(capability))
   throw new ApiError(403,'Separate synthetic financial capability approval required.');
  if((capability==='sync'||capability==='reconciliation'||workload)&&member.role!=='admin')throw new ApiError(403,'Administrator financial capability required.');
  const members=this.db.prepare(`SELECT m.user_id FROM sales_memberships m JOIN sales_users u ON u.id=m.user_id
   WHERE m.organization_id=? AND m.status='active' AND u.status='active' AND
    (?='admin' OR m.user_id=? OR (?='sales_manager' AND ? IS NOT NULL AND m.team_id=? AND m.role IN ('sales_manager','sales_rep')))`)
   .all(source.tenantId,member.role,userId,member.role,member.team_id,member.team_id).map(r=>String(r.user_id));
  const salespeople=this.db.prepare(live?`SELECT o.salesperson_id FROM sales_salesperson_owners o
   JOIN sales_memberships m ON m.organization_id=o.organization_id AND m.user_id=o.user_id AND m.zoho_salesperson_id=o.salesperson_id
   JOIN sales_users u ON u.id=m.user_id JOIN sales_password_credentials c ON c.user_id=u.id
   WHERE o.organization_id=? AND o.user_id IN (SELECT value FROM json_each(?)) AND m.status='active' AND u.status='active' AND c.password_hash IS NOT NULL`:
   `SELECT salesperson_id FROM sales_salesperson_owners WHERE organization_id=? AND user_id IN (SELECT value FROM json_each(?))`)
   .all(source.tenantId,JSON.stringify(members)).map(r=>String(r.salesperson_id));
  if(live&&member.role!=='admin'&&!salespeople.length)throw new ApiError(403,'A verified salesperson assignment is required for live CRM access.');
  return {source,role:member.role,employeeIds:members,salespersonIds:salespeople,all:member.role==='admin',bindingRevision:binding.revision,
   ...(live?{dataThrough:this.livePolicy!.plan.through}:{})};
 }
 issueSyntheticWorkload(token:string,lifetimeMs:number){
  const {actor,tenant}=this.admin(token),binding=this.latest(tenant);
  const source:FinancialSource={tenantId:tenant,organizationId:zohoOrganizationId,
   connectionReference:binding?.connection_reference??'',kind:'synthetic'};
  this.authorize({sessionToken:token},source,'sync');
  if(!Number.isInteger(lifetimeMs)||lifetimeMs<1000||lifetimeMs>3600000)throw new ApiError(400,'Workload lifetime must be bounded to one hour.');
  const value=randomBytes(32).toString('base64url');
  this.db.prepare('INSERT INTO sales_financial_workloads VALUES(?,?,?,?,?,?,?,?,?,NULL)')
   .run(digest(value),tenant,zohoOrganizationId,source.connectionReference,'sync',binding!.revision,actor.id,this.now(),this.now()+lifetimeMs);
  this.audit(tenant,actor.id,null,'synthetic-workload-issued','synthetic-worker-review',{expiresAt:this.now()+lifetimeMs});
  return value;
 }
 revokeWorkload(token:string,value:string){
  const {tenant,actor}=this.admin(token);
  this.db.prepare('UPDATE sales_financial_workloads SET revoked_at=? WHERE tenant_id=? AND token_digest=?').run(this.now(),tenant,digest(value));
  this.audit(tenant,actor.id,null,'synthetic-workload-revoked','synthetic-worker-review',{});
 }

 liveCompanyConfigured(){return !!this.livePolicy;}
 organizationContext(token:string,selected?:string){
  const actor=this.actor(token);if(!actor.password_authenticated)throw new ApiError(403,'Company password sign-in required.');
  const home=this.member(actor.id,actor.organization_id),organizations:{id:string;name:string}[]=[];
  if(actor.organization_id==='demo-o1'&&['admin','sales_manager','sales_rep'].includes(home.role))organizations.push({id:actor.organization_id,name:'Demo organization'});
  const p=this.livePolicy?.plan;
  if(p&&currentLiveCrmPolicy(this.livePolicy,this.now())){
   let member:Member|undefined;try{member=this.member(actor.id,p.source.tenantId);}catch{/* No authority from another company. */}
   const binding=this.latest(p.source.tenantId),org=this.db.prepare('SELECT name,source_kind FROM sales_organizations WHERE id=?').get(p.source.tenantId);
   if(member?.credential_ready&&p.roles.includes(member.role as 'admin')&&org?.source_kind==='live'&&
    this.policy?.tenantId===p.source.tenantId&&this.policy.approvalReference===p.bindingReference&&
    binding?.state==='approved'&&binding.revision===p.bindingRevision&&binding.organization_id===p.source.organizationId&&binding.connection_reference===p.source.connectionReference)
    organizations.push({id:p.source.tenantId,name:String(org.name)});
  }
  const chosen=selected??actor.organization_id;
  return {selectedOrganization:organizations.some(org=>org.id===chosen)?chosen:null,organizations};
 }
 crmEmployees(credentials:unknown,source:FinancialSource){
  const permit=this.authorize(credentials,source,'invoices');
  return this.db.prepare(`SELECT m.user_id AS id,u.name,m.role,m.team_id AS team,m.zoho_salesperson_id AS salespersonId
   FROM sales_memberships m JOIN sales_users u ON u.id=m.user_id JOIN sales_password_credentials c ON c.user_id=u.id
   WHERE m.organization_id=? AND m.user_id IN(SELECT value FROM json_each(?)) AND m.status='active' AND u.status='active' AND c.password_hash IS NOT NULL ORDER BY u.name,u.id`)
   .all(source.tenantId,JSON.stringify(permit.employeeIds)) as unknown as {id:string;name:string;role:SalesRole;team:string|null;salespersonId:string|null}[];
 }
}
