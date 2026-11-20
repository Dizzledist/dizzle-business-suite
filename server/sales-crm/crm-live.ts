import {createHash} from 'node:crypto';
import {z} from 'zod';
import {ApiError} from '../workflow';
import {transaction} from '../sqlite';
import {privateCompanyJson} from './auth/company-setup';
import {currentLiveCrmPolicy,type LiveCrmPolicy} from './auth/live-crm';
import type {SalesIdentityStore} from './auth/store';
import {DemoCrm,type CrmActor} from './crm-demo';
import {openBoundReportingStore,type SourceBoundFinancialStore} from './reporting/source-store';
import {reportingCalendar} from './reporting/dates';
import {createZohoConnection,type ZohoConnection} from './zoho/connection';
import {loadZohoConfig} from './zoho/config';
import {ZohoReadError} from './zoho/reader';

export const contactCohortDigest=(ids:readonly string[])=>createHash('sha256').update(JSON.stringify([...ids].sort())).digest('hex');
export class LiveCrm {
 readonly crm:DemoCrm;
 private ids:string[];
 private idSet:Set<string>;
 private running=false;
 private connection:ZohoConnection|undefined;
 constructor(readonly identity:SalesIdentityStore,readonly policy:LiveCrmPolicy,readonly store:SourceBoundFinancialStore,
  private options:{now?:()=>number;connection?:()=>ZohoConnection}={}){
  const now=this.now;
  if(!currentLiveCrmPolicy(policy,now()))throw Error('Current live CRM approval required.');
  this.ids=z.array(z.string().regex(/^[1-9]\d{0,39}$/)).max(200).parse(privateCompanyJson(policy.plan.contacts.cohortPath)).sort();
  this.idSet=new Set(this.ids);
  if(this.idSet.size!==this.ids.length||this.ids.length!==policy.ready.customerCount||contactCohortDigest(this.ids)!==policy.plan.contacts.cohortDigest)
   throw Error('The approved customer cohort changed.');
  this.crm=new DemoCrm({db:store.db,now,calendar:reportingCalendar(policy.plan.timeZone)},identity,{source:store.source,policy});
 }
 private get now(){return this.options.now??Date.now;}
 private permit(actor:CrmActor){
  if(!currentLiveCrmPolicy(this.policy,this.now()))throw new ApiError(403,'Live workspace approval expired or unavailable.');
  const session=this.identity.resolveSession(actor.crmSession,false);
  if(!session||session.id!==actor.id||!session.password_authenticated)throw new ApiError(401,'Company password sign-in required.');
  return this.identity.tenant.authorize({sessionToken:actor.crmSession},this.store.source,'invoices');
 }
 canAccess(actor:CrmActor){return this.crm.canAccess(actor);}
 home(actor:CrmActor){const result=this.crm.home(actor);return result.role==='admin'?{...result,profiles:this.profileStatus(actor)}:result;}
 private count(event:string,distinct=false){
  return Number(this.store.db.prepare('SELECT COUNT('+(distinct?'DISTINCT category':'*')+') AS n FROM reporting_import_events WHERE plan_digest=? AND event=?')
   .get(this.policy.digest,event)?.n??0);
 }
 profileStatus(actor:CrmActor){
  const permit=this.permit(actor);
  if(permit.role!=='admin')throw new ApiError(403,'Administrator profile metadata required.');
  const p=this.policy.plan.contacts,ids=this.ids.slice(0,p.maximumRecords);
  const read=Number(this.store.db.prepare('SELECT COUNT(*) AS n FROM crm_customer_sources WHERE read_plan_digest=? AND contact_id IN(SELECT value FROM json_each(?))')
   .get(this.policy.digest,JSON.stringify(ids))?.n??0);
  return {read,total:ids.length,canRead:actor.id===this.policy.plan.operatorId&&!this.running&&read<ids.length&&this.count('crm-contact-get')<p.maximumRequests};
 }
 private authorizeRead(actor:CrmActor){
  const permit=this.permit(actor);
  if(permit.role!=='admin'||actor.id!==this.policy.plan.operatorId)throw new ApiError(403,'The approved named administrator must perform customer reads.');
 }
 private charge(actor:CrmActor,event:'crm-contact-get'|'crm-contact-refresh',id:string|null){
  this.authorizeRead(actor);
  transaction(this.store.db,()=>{
   const p=this.policy.plan.contacts,gets=this.count('crm-contact-get'),refreshes=this.count('crm-contact-refresh');
   if(event==='crm-contact-get'){
    if(!id||!this.idSet.has(id)||!this.store.db.prepare('SELECT 1 FROM crm_customer_sources WHERE contact_id=?').get(id))throw new ZohoReadError('rejected');
    if(gets>=p.maximumRequests)throw new ZohoReadError('scan-limit');
    const known=this.store.db.prepare("SELECT 1 FROM reporting_import_events WHERE plan_digest=? AND event='crm-contact-get' AND category=?").get(this.policy.digest,id);
    if(!known&&this.count('crm-contact-get',true)>=p.maximumRecords)throw new ZohoReadError('scan-limit');
   }else if(refreshes>=p.maximumRefreshes)throw new ZohoReadError('scan-limit');
   this.store.db.prepare('INSERT INTO reporting_import_events(plan_digest,event,at,category,inventory_requests,accounts_refreshes) VALUES(?,?,?,?,?,?)')
    .run(this.policy.digest,event,this.now(),id,gets+Number(event==='crm-contact-get'),refreshes+Number(event==='crm-contact-refresh'));
  });
 }
 async readProfiles(actor:CrmActor){
  this.authorizeRead(actor);
  if(this.running)throw new ApiError(409,'Approved customer read already running.');
  const cached=this.profileStatusAfter(actor);
  if(cached.read===cached.total)return {outcome:'complete',failures:0,...cached,inventoryRequests:this.count('crm-contact-get'),accountsRefreshes:this.count('crm-contact-refresh')};
  this.running=true;let outcome='complete',failures=0;
  try{
   if(!this.connection){
    try{
     if(this.options.connection)this.connection=this.options.connection();
     else{const config=loadZohoConfig({...process.env,ZOHO_ENABLED:'true'});if(!config)throw Error();this.connection=createZohoConnection(config);}
    }catch{throw new ApiError(503,'The existing read-only customer connection is unavailable.');}
   }
   await this.connection.withOperationalReader({authorize:()=>this.authorizeRead(actor),maxRetries:this.policy.plan.contacts.transportRetries,
    beforeAccounts:()=>this.charge(actor,'crm-contact-refresh',null),
    beforeInventory:path=>{const match=/^\/contacts\/([1-9]\d{0,39})$/.exec(path);if(!match)throw new ZohoReadError('rejected');this.charge(actor,'crm-contact-get',match[1]);}},
    async reader=>{
     for(const id of this.ids.slice(0,this.policy.plan.contacts.maximumRecords)){
      this.authorizeRead(actor);
      if(this.store.db.prepare('SELECT 1 FROM crm_customer_sources WHERE contact_id=? AND read_plan_digest=?').get(id,this.policy.digest))continue;
      try{const profile=await reader.getContact(id);this.authorizeRead(actor);this.crm.upsertZohoProfile(actor,profile,this.policy.digest);}
      catch(error){
       const category=error instanceof ZohoReadError?error.kind:'unavailable';failures++;outcome='partial';
       this.store.db.prepare('INSERT INTO reporting_import_events(plan_digest,event,at,category,inventory_requests,accounts_refreshes) VALUES(?,?,?,?,?,?)')
        .run(this.policy.digest,'crm-contact-error-'+category,this.now(),id,this.count('crm-contact-get'),this.count('crm-contact-refresh'));
       if(['authorization','rate-limited','unavailable','scan-limit'].includes(category))break;
      }
     }
    });
   const status=this.profileStatusAfter(actor);return {outcome:status.read===status.total?'complete':outcome,failures,...status,inventoryRequests:this.count('crm-contact-get'),accountsRefreshes:this.count('crm-contact-refresh')};
  }finally{this.running=false;}
 }
 private profileStatusAfter(actor:CrmActor){const status=this.profileStatus(actor);return {read:status.read,total:status.total};}
 close(){this.store.db.close();}
}
export function openLiveCrm(identity:SalesIdentityStore,policy:LiveCrmPolicy,options:{now?:()=>number;connection?:()=>ZohoConnection}={}){
 const now=options.now??Date.now;
 if(!currentLiveCrmPolicy(policy,now()))throw Error('Explicit current live workspace approval required.');
 const store=openBoundReportingStore(policy.plan.storagePath,policy.plan.source,()=>{if(!currentLiveCrmPolicy(policy,now()))throw Error('Live approval expired.');});
 try{return new LiveCrm(identity,policy,store,options);}catch(error){store.db.close();throw error;}
}
