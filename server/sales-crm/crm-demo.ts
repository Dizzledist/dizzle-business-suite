import {randomUUID} from 'node:crypto';
import {existsSync,lstatSync,mkdirSync,realpathSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {z} from 'zod';
import {ApiError} from '../workflow';
import {transaction} from '../sqlite';
import {crmDemoApi,leadStages,type CrmContact,type CrmHome,type CrmDetail,type CrmReport,type CrmTask,type CrmInvoiceDetail} from '../../shared/crm-demo';
import {parseRange} from '../../shared/reporting';
import type {SalesIdentityStore} from './auth/store';
import {createSyntheticReporting,type SyntheticReporting} from './reporting/demo';
import {managementEligible,operationalView} from './reporting/management-operational';
import {calculateManagementInvoiceCost} from './reporting/management-profit';
import type {ZohoInvoice} from './zoho/invoice';
import {syntheticInvoicePdf} from './reporting/invoice-pdf';
import {loadManagementCatalog,readManagementSnapshotRows} from './reporting/management-store';
import {currentLiveCrmPolicy,type LiveCrmPolicy} from './auth/live-crm';
import type {FinancialCapability,FinancialSource} from '../../shared/tenant-authorization';
import type {CrmEmployee} from '../../shared/crm-demo';
import type {ZohoCustomerProfile} from './zoho/records';
export type CrmActor=NonNullable<ReturnType<SalesIdentityStore['resolveSession']>>&{crmSession?:string};
type User=CrmActor;
export interface LiveCrmContext {source:Readonly<FinancialSource>;policy:LiveCrmPolicy}
type Staff=CrmEmployee&{salespersonId?:string|null};
type Row=Record<string,unknown>;
const contactInput=z.object({company:z.string().trim().min(1).max(150),contact:z.string().trim().min(1).max(150),
 phone:z.string().trim().max(60),email:z.union([z.email().max(254),z.literal('')]),address:z.string().trim().max(500),
 ownerId:z.string().min(1).max(80).nullable(),stage:z.enum(leadStages)}).strict();
const noteInput=z.object({text:z.string().trim().min(1).max(4000)}).strict();
const taskInput=z.object({title:z.string().trim().min(1).max(200),dueAt:z.iso.datetime(),ownerId:z.string().min(1).max(80)}).strict();
const workspaceSql=`CREATE TABLE IF NOT EXISTS crm_contacts(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('customer','lead')),company TEXT NOT NULL,contact TEXT NOT NULL,
 phone TEXT NOT NULL,email TEXT NOT NULL,address TEXT NOT NULL,owner_id TEXT,stage TEXT NOT NULL,created_at INTEGER NOT NULL,last_contacted INTEGER,converted_from TEXT UNIQUE,converted_to TEXT);
CREATE TABLE IF NOT EXISTS crm_notes(id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES crm_contacts(id),author_id TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crm_tasks(id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES crm_contacts(id),owner_id TEXT NOT NULL,title TEXT NOT NULL,due_at TEXT NOT NULL,completed_at INTEGER,created_by TEXT NOT NULL,at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crm_activity(id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES crm_contacts(id),actor_id TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crm_preferences(user_id TEXT PRIMARY KEY,monthly_goal REAL NOT NULL CHECK(monthly_goal>0));
`;
const sql=`
CREATE TABLE IF NOT EXISTS crm_preview_metadata(singleton INTEGER PRIMARY KEY CHECK(singleton=1),source TEXT NOT NULL CHECK(source='synthetic'),tenant TEXT NOT NULL CHECK(tenant='demo-o1'));
INSERT OR IGNORE INTO crm_preview_metadata VALUES(1,'synthetic','demo-o1');
${workspaceSql}CREATE TABLE IF NOT EXISTS crm_demo_invoices(id TEXT PRIMARY KEY,snapshot TEXT NOT NULL);
`;
export class DemoCrm {
 readonly db;readonly now;
 private actors=new WeakMap<User,{permit:ReturnType<SalesIdentityStore['tenant']['authorize']>;employees?:Staff[]}>();
 get kind(){return this.live?'live' as const:'synthetic' as const;}
 get tenantId(){return this.live?.source.tenantId??'demo-o1';}
 constructor(readonly reporting:Pick<SyntheticReporting,'db'|'now'|'calendar'>&{sampleInvoices?:readonly ZohoInvoice[]},private identity:SalesIdentityStore,readonly live?:LiveCrmContext){
  this.db=reporting.db;this.now=reporting.now;
  if(live){
   if(!currentLiveCrmPolicy(live.policy,this.now()))throw Error('Current explicit live workspace approval required.');
   const h=this.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
   if(h?.source_kind!=='live'||h.tenant_id!==live.source.tenantId||h.organization_id!==live.source.organizationId||h.connection_reference!==live.source.connectionReference||
    this.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='crm_preview_metadata'").get())throw Error('Live workspace source mismatch.');
   transaction(this.db,()=>{
    this.db.exec(workspaceSql+`CREATE TABLE IF NOT EXISTS crm_live_metadata(singleton INTEGER PRIMARY KEY CHECK(singleton=1),tenant TEXT NOT NULL,organization_id TEXT NOT NULL,connection_reference TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS crm_customer_sources(contact_id TEXT PRIMARY KEY REFERENCES crm_contacts(id),salesperson_id TEXT,observed_at INTEGER,profile_status TEXT NOT NULL DEFAULT 'not-read',read_plan_digest TEXT);`);
    this.db.prepare('INSERT OR IGNORE INTO crm_live_metadata VALUES(1,?,?,?)').run(live.source.tenantId,live.source.organizationId,live.source.connectionReference);
    const marker=this.db.prepare('SELECT * FROM crm_live_metadata WHERE singleton=1').get();
    if(marker?.tenant!==live.source.tenantId||marker.organization_id!==live.source.organizationId||marker.connection_reference!==live.source.connectionReference)throw Error('Live CRM marker mismatch.');
    this.seedLiveCustomers();
   });return;
  }
  if(Number(this.db.prepare('SELECT COUNT(*) AS n FROM reporting_source_boundary').get()!.n))throw Error('Demo workspace cannot open source-bound financial data.');
  transaction(this.db,()=>{
   this.db.exec(sql);
   const marker=this.db.prepare('SELECT * FROM crm_preview_metadata WHERE singleton=1').get();
   if(marker?.source!=='synthetic'||marker.tenant!=='demo-o1')throw Error('Synthetic workspace marker required.');
   for(const invoice of reporting.sampleInvoices??[])this.db.prepare('INSERT OR IGNORE INTO crm_demo_invoices VALUES(?,?)').run(invoice.invoiceId,JSON.stringify(invoice));
   if(!this.db.prepare('SELECT 1 FROM crm_contacts LIMIT 1').get()){
    const put=this.db.prepare('INSERT INTO crm_contacts VALUES(?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL)');
    put.run('1','customer','Juniper Sample Store','Jordan Sample','202-555-0101','juniper@example.test','100 Sample Avenue, Example City, CA','rep-a','Closed Won',this.now());
    put.run('2','customer','Cedar Sample Store','Casey Example','202-555-0102','cedar@example.test','200 Demo Street, Example City, CA','rep-b','Closed Won',this.now());
    put.run('sample-lead','lead','Willow Demo Market','Taylor Example','202-555-0103','willow@example.test','300 Fictional Road, Example City, CA',null,'Qualified',this.now());
    const yesterday=new Date(this.now()-86400000).toISOString(),tomorrow=new Date(this.now()+86400000).toISOString();
    this.db.prepare('INSERT INTO crm_tasks VALUES(?,?,?,?,?,NULL,?,?)').run('sample-call','1','rep-a','Call Juniper about its sample order',yesterday,'rep-a',this.now());
    this.db.prepare('INSERT INTO crm_tasks VALUES(?,?,?,?,?,NULL,?,?)').run('sample-followup','2','rep-b','Follow up with Cedar',tomorrow,'rep-b',this.now());
    this.activity('1','rep-a','Sample customer added to demo workspace');
   }
  });
 }
 private guard(user:User){
  if(this.live){
   if(!currentLiveCrmPolicy(this.live.policy,this.now()))throw new ApiError(403,'Live workspace approval expired or unavailable.');
   const actor=this.identity.resolveSession(user.crmSession,false);
   if(!actor||actor.id!==user.id||!actor.password_authenticated)throw new ApiError(401,'Company password sign-in required.');
   const permit=this.identity.tenant.authorize({sessionToken:user.crmSession},this.live.source,'invoices');
   const h=this.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
   if(h?.source_kind!=='live'||h.tenant_id!==this.tenantId||h.organization_id!==this.live.source.organizationId||h.connection_reference!==this.live.source.connectionReference)throw new ApiError(403,'Live source boundary changed.');
   this.actors.set(user,{permit});return;
  }
  const marker=this.db.prepare('SELECT * FROM crm_preview_metadata WHERE singleton=1').get();
  if(user.organization_id!=='demo-o1'||user.status!=='active'||!user.password_authenticated||
   !['admin','sales_manager','sales_rep'].includes(user.role)||marker?.source!=='synthetic'||marker.tenant!=='demo-o1')
   throw new ApiError(403,'The synthetic workspace requires an active demo-organization password membership.');
 }
 canAccess(user:User){try{this.guard(user);return true;}catch{return false;}}
 private role(user:User){if(!this.live)return user.role;let actor=this.actors.get(user);if(!actor){this.guard(user);actor=this.actors.get(user);}return actor!.permit.role;}
 private employees(user:User):Staff[]{if(!this.live)return this.identity.salesCrmEmployees(user);const actor=this.actors.get(user)!;
  if(!actor.employees)actor.employees=this.identity.tenant.crmEmployees({sessionToken:user.crmSession},this.live.source);return actor.employees;}
 private owner(user:User,row:Row){
  if(row.owner_id!==null&&row.owner_id!==undefined)return row.owner_id;
  if(!this.live||row.kind!=='customer')return null;
  const source=this.db.prepare('SELECT salesperson_id FROM crm_customer_sources WHERE contact_id=?').get(String(row.id));
  return source?.salesperson_id?this.employees(user).find(person=>person.salespersonId===source.salesperson_id)?.id??null:null;
 }
 private visible(user:User,row:Row){const owner=this.owner(user,row);return row.kind==='customer'?(!this.live||this.role(user)==='admin'||owner!==null&&this.allowed(user,owner)):
  owner===null||this.allowed(user,owner);}
 private seedLiveCustomers(){
  const rows=this.db.prepare(`SELECT json_extract(snapshot,'$.customerId') AS id,MAX(json_extract(snapshot,'$.customerName')) AS name,
   CASE WHEN COUNT(DISTINCT json_extract(snapshot,'$.sourceSalespersonId'))=1 THEN MAX(json_extract(snapshot,'$.sourceSalespersonId')) ELSE NULL END AS salesperson
   FROM reporting_operational_invoices WHERE tenant_id=? AND organization_id=? AND active=1 AND json_extract(snapshot,'$.organizationId')=tenant_id AND json_extract(snapshot,'$.invoiceId')=invoice_id AND json_extract(snapshot,'$.invoiceDate') BETWEEN ? AND ? GROUP BY json_extract(snapshot,'$.customerId')`)
   .all(this.tenantId,this.live!.source.organizationId,this.live!.policy.plan.from,this.live!.policy.plan.through);
  for(const row of rows){if(typeof row.id!=='string'||!row.id)continue;
   this.db.prepare('INSERT OR IGNORE INTO crm_contacts VALUES(?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL)').run(row.id,'customer',row.name||'Customer','', '', '', '',null,'Closed Won',this.now());
   this.db.prepare('INSERT OR IGNORE INTO crm_customer_sources(contact_id,salesperson_id) VALUES(?,?)').run(row.id,row.salesperson??null);
  }
 }
 sourceMetadata(){if(!this.live)return {};const state=this.db.prepare('SELECT last_success_at FROM reporting_sync_state WHERE organization_id=?').get(this.tenantId);
  const run=this.db.prepare('SELECT coverage FROM reporting_import_runs WHERE tenant_id=? ORDER BY started_at DESC,rowid DESC LIMIT 1').get(this.tenantId);
  return {sourceThrough:this.live.policy.plan.through,coverage:String(run?.coverage??'unknown'),lastSuccessfulSync:typeof state?.last_success_at==='number'?new Date(state.last_success_at).toISOString():null};
 }
 private name(user:User,id:unknown){return this.employees(user).find(p=>p.id===id)?.name??(!this.live?{'rep-a':'Rep A (sample)','rep-b':'Rep B (sample)'}[String(id)]??'Unassigned':'Unassigned');}
 private allowed(user:User,owner:unknown){return this.role(user)==='admin'||owner===user.id||this.role(user)==='sales_manager'&&this.employees(user).some(p=>p.id===owner);}
 private assign(user:User,id:string|null){
  if(this.role(user)==='sales_rep'&&id!==user.id||id!==null&&!this.employees(user).some(p=>p.id===id))throw new ApiError(403,'Choose an authorized salesperson.');
 }
 private contact(user:User,id:string){
  this.guard(user);const row=this.db.prepare('SELECT * FROM crm_contacts WHERE id=?').get(id);
  if(!row||!this.visible(user,row))throw new ApiError(404,'Contact not found.');
  return row;
 }
 private project(user:User,r:Row):CrmContact{return {id:String(r.id),kind:r.kind as 'customer'|'lead',company:String(r.company),contact:String(r.contact),
  phone:String(r.phone),email:String(r.email),address:String(r.address),ownerId:this.owner(user,r) as string|null,ownerName:this.name(user,this.owner(user,r)),
  stage:r.stage as CrmContact['stage'],createdAt:Number(r.created_at),lastContacted:r.last_contacted as number|null,convertedCustomerId:r.converted_to as string|null,origin:this.live?this.db.prepare('SELECT 1 FROM crm_customer_sources WHERE contact_id=?').get(String(r.id))?'zoho':'local':'synthetic'};}
 private activity(contactId:string,actorId:string,text:string){this.db.prepare('INSERT INTO crm_activity VALUES(?,?,?,?,?)').run(randomUUID(),contactId,actorId,text,this.now());}
 private tasks(user:User):CrmTask[]{return this.db.prepare('SELECT t.*,c.company FROM crm_tasks t JOIN crm_contacts c ON c.id=t.contact_id ORDER BY t.due_at,t.id').all()
  .filter(r=>this.allowed(user,r.owner_id)&&(!this.live||this.visible(user,this.db.prepare('SELECT * FROM crm_contacts WHERE id=?').get(String(r.contact_id))!))).map(r=>({id:String(r.id),contactId:String(r.contact_id),company:String(r.company),ownerId:String(r.owner_id),
  owner:this.name(user,r.owner_id),title:String(r.title),dueAt:String(r.due_at),completedAt:r.completed_at as number|null,at:Number(r.at)}));}
 home(user:User):CrmHome{
  this.guard(user);const rows=this.db.prepare('SELECT * FROM crm_contacts ORDER BY company,id').all();
  const visible=rows.filter(r=>this.visible(user,r));
  const ids=new Set(visible.map(r=>r.id));
  return {source:this.kind,organization:this.tenantId,organizationName:this.live?.policy.plan.companyName??'Demo organization',actorId:user.id,role:this.role(user),...this.sourceMetadata(),employees:this.employees(user),contacts:visible.filter(r=>r.kind==='customer').map(r=>this.project(user,r)),
   leads:visible.filter(r=>r.kind==='lead').map(r=>this.project(user,r)),tasks:this.tasks(user),
   activity:this.db.prepare('SELECT a.*,c.company FROM crm_activity a JOIN crm_contacts c ON c.id=a.contact_id ORDER BY a.at DESC,a.rowid DESC LIMIT 100').all()
    .filter(r=>ids.has(r.contact_id)).map(r=>({id:String(r.id),contactId:String(r.contact_id),company:String(r.company),text:String(r.text),at:Number(r.at),actor:this.name(user,r.actor_id)})),
   goal:this.db.prepare('SELECT monthly_goal FROM crm_preferences WHERE user_id=?').get(user.id)?.monthly_goal!==undefined?Number(this.db.prepare('SELECT monthly_goal FROM crm_preferences WHERE user_id=?').get(user.id)!.monthly_goal):this.live?null:10000,
   today:this.reporting.calendar.localDate(this.now())};
 }
 private invoiceRows(user:User,capability:FinancialCapability='invoices',invoiceId?:string){
  this.guard(user);if(this.live)return readManagementSnapshotRows(this.identity,{sessionToken:user.crmSession},{db:this.db,source:this.live.source},
   {start:this.live.policy.plan.from,end:this.live.policy.plan.through,capability,...(invoiceId?{invoiceId}:{})},this.now()).map(row=>({...row.invoice,lineItems:row.lines??row.invoice.lineItems}));
  const scope=this.identity.reportingScope(user);
  const rows=this.db.prepare('SELECT snapshot FROM crm_demo_invoices ORDER BY id').all().map(r=>JSON.parse(String(r.snapshot)) as ZohoInvoice);
  return rows.filter(i=>{
   const credited=this.db.prepare('SELECT crm_user_id FROM reporting_salespeople WHERE organization_id=? AND source_salesperson_id=?').get('demo-o1',i.sourceSalespersonId);
   return scope.credit==='all'||scope.userIds.includes(String(credited?.crm_user_id??''));
  }).filter(i=>managementEligible(i,this.reporting.calendar.localDate(this.now()))).map(i=>({...i,sourceSalespersonName:
   this.db.prepare('SELECT display_name FROM reporting_salespeople WHERE organization_id=? AND source_salesperson_id=?').get('demo-o1',i.sourceSalespersonId)?.display_name as string??'Unassigned'}));
 }
 private catalog(currency:string){if(this.live)return loadManagementCatalog(this.db,this.tenantId,currency);return {currency,bySku:new Map(currency==='USD'?[['SAMPLE-JUNIPER',425],['SAMPLE-CEDAR',700]]:[])};}
 private view(i:ZohoInvoice){return operationalView(i,i.lineItems,this.catalog(i.currency));}
 report(user:User,params:URLSearchParams):CrmReport{
  this.guard(user);const selection=parseRange(params),range=this.reporting.calendar.resolve(selection,this.now());
  const payment=params.get('payment')??'all';if(!['all','open','closed'].includes(payment))throw new ApiError(400,'Choose All, Open or Closed.');
  const query=(params.get('q')??'').trim().toLowerCase();if(query&&this.live)this.identity.tenant.authorize({sessionToken:user.crmSession},this.live.source,'search');if(query.length>200)throw new ApiError(400,'Search is too long.');
  const views=this.invoiceRows(user,'dashboard').map(i=>this.view(i));
  const salespeople=[...new Map(views.filter(i=>i.salespersonId).map(i=>[i.salespersonId!,{id:i.salespersonId!,name:i.salespersonName??'Unmapped salesperson'}])).values()];
  const rep=params.get('rep')??'all';if(rep.length>40)throw new ApiError(400,'Invalid salesperson filter.');
  const all=views.filter(i=>i.date>=range.selected.start&&i.date<=range.selected.end&&(rep==='all'||i.salespersonId===rep));
  const rows=all.filter(i=>payment==='all'||(payment==='closed'?i.statusBucket==='paid':i.statusBucket==='open'))
   .filter(i=>!query||[i.number,i.customerName,i.salespersonName].join(' ').toLowerCase().includes(query)).sort((a,b)=>b.date.localeCompare(a.date)||a.number.localeCompare(b.number));
  const totals=new Map<string,number>(),trend=new Map<string,number>();
  for(const i of all){totals.set(i.currency,(totals.get(i.currency)??0)+Number(i.amount));const key=i.date+'|'+i.currency;trend.set(key,(trend.get(key)??0)+Number(i.amount));}
  const aggregate=(items:typeof all)=>{const result=new Map<string,number>();for(const item of items)result.set(item.currency,(result.get(item.currency)??0)+Number(item.amount));return [...result].map(([currency,amount])=>({currency,amount}));};
  const mtd=this.reporting.calendar.resolve({preset:'mtd'},this.now()).selected;
  const mtdTotals=aggregate(views.filter(i=>i.date>=mtd.start&&i.date<=mtd.end&&(rep==='all'||i.salespersonId===rep)));
  const openTotals=aggregate(all.filter(i=>i.statusBucket==='open')),closedTotals=aggregate(all.filter(i=>i.statusBucket==='paid'));
  const grouped=new Map<string,{id:string|null;name:string;currency:string;amount:number;count:number}>();
  for(const invoice of all){const key=(invoice.salespersonId??'unassigned')+'|'+invoice.currency,entry=grouped.get(key)??{id:invoice.salespersonId,name:invoice.salespersonName??'Unmapped salesperson',currency:invoice.currency,amount:0,count:0};entry.amount+=Number(invoice.amount);entry.count++;grouped.set(key,entry);}
  return {source:this.kind,basis:'operational',...this.sourceMetadata(),salespeople,bySalesperson:[...grouped.values()],mtdTotals,openTotals,closedTotals,range:{selected:range.selected,previous:range.previous,timeZone:range.timeZone},invoices:rows,
   allCount:all.length,openCount:all.filter(i=>i.statusBucket==='open').length,closedCount:all.filter(i=>i.statusBucket==='paid').length,
   totals:[...totals].map(([currency,amount])=>({currency,amount})),trend:[...trend].sort(([a],[b])=>a.localeCompare(b)).map(([key,amount])=>({date:key.split('|')[0],currency:key.split('|')[1],amount}))};
 }
 invoice(user:User,id:string):CrmInvoiceDetail{
  if(this.live)this.identity.tenant.authorize({sessionToken:user.crmSession},this.live.source,'products');
  const invoice=this.invoiceRows(user,'detail',id).find(i=>i.invoiceId===id);if(!invoice)throw new ApiError(404,'Invoice unavailable for this employee.');
  return {invoice:this.view(invoice),lineCosts:(invoice.lineItems??[]).map(line=>calculateManagementInvoiceCost({number:invoice.invoiceNumber,currency:invoice.currency,lines:[line]},this.catalog(invoice.currency))),
   pdfAvailable:!this.live&&syntheticInvoicePdf(id)!==null};
 }
 detail(user:User,id:string):CrmDetail{
  const row=this.contact(user,id),home=this.home(user),ids=[id,...(row.converted_from?[String(row.converted_from)]:[])];
  const notes=this.db.prepare('SELECT * FROM crm_notes ORDER BY at DESC,id DESC').all().filter(r=>ids.includes(String(r.contact_id)));
  return {canEdit:!(this.live&&row.kind==='customer'&&this.db.prepare('SELECT 1 FROM crm_customer_sources WHERE contact_id=?').get(id))&&!row.converted_to&&(row.owner_id===null||this.allowed(user,row.owner_id)),contact:this.project(user,row),notes:notes.map(r=>({id:String(r.id),text:String(r.text),authorId:String(r.author_id),author:this.name(user,r.author_id),
   at:Number(r.at),updatedAt:Number(r.updated_at),editable:this.allowed(user,r.author_id)})),tasks:home.tasks.filter(t=>ids.includes(t.contactId)),
   activity:home.activity.filter(a=>ids.includes(a.contactId)),invoices:this.invoiceRows(user).filter(i=>i.customerId===id).map(i=>this.view(i))};
 }
 saveContact(user:User,id:string|null,input:unknown){
  this.guard(user);const data=contactInput.parse(input);const current=id?this.contact(user,id):undefined;
  if(this.live&&current?.kind==='customer'&&this.db.prepare('SELECT 1 FROM crm_customer_sources WHERE contact_id=?').get(id!))throw new ApiError(403,'Zoho customer fields are read-only. Use local notes and follow-ups.');
  if(!current||data.ownerId!==current.owner_id)this.assign(user,data.ownerId);
  return transaction(this.db,()=>{
   if(id){const prior=this.contact(user,id);if(prior.converted_to)throw new ApiError(409,'Edit the converted customer instead.');if(prior.owner_id!==null&&!this.allowed(user,prior.owner_id))throw new ApiError(403,'Contact editing requires its authorized salesperson.');
    this.db.prepare('UPDATE crm_contacts SET company=?,contact=?,phone=?,email=?,address=?,owner_id=?,stage=? WHERE id=?')
     .run(data.company,data.contact,data.phone,data.email,data.address,data.ownerId,data.stage,id);this.activity(id,user.id,'Contact updated · '+data.stage);
   }else{id=randomUUID();this.db.prepare('INSERT INTO crm_contacts VALUES(?,?,?,?,?,?,?,?,?,?,NULL,NULL,NULL)')
    .run(id,'lead',data.company,data.contact,data.phone,data.email,data.address,data.ownerId,data.stage,this.now());this.activity(id,user.id,'Lead created · '+data.stage);}
   return this.project(user,this.contact(user,id!));
  });
 }
 addNote(user:User,id:string,input:unknown){
  this.contact(user,id);const data=noteInput.parse(input);
  return transaction(this.db,()=>{const note=randomUUID(),at=this.now();this.db.prepare('INSERT INTO crm_notes VALUES(?,?,?,?,?,?)').run(note,id,user.id,data.text,at,at);
   this.db.prepare('UPDATE crm_contacts SET last_contacted=? WHERE id=?').run(at,id);this.activity(id,user.id,'Call note added');return {id:note};});
 }
 editNote(user:User,id:string,input:unknown){
  this.guard(user);const data=noteInput.extend({updatedAt:z.number().int().nonnegative()}).strict().parse(input);
  const old=this.db.prepare('SELECT * FROM crm_notes WHERE id=?').get(id);if(!old)throw new ApiError(404,'Note not found.');
  this.contact(user,String(old.contact_id));if(!this.allowed(user,old.author_id))throw new ApiError(403,'You cannot edit this note.');
  return transaction(this.db,()=>{
   const change=this.db.prepare('UPDATE crm_notes SET text=?,updated_at=? WHERE id=? AND updated_at=?').run(data.text,Math.max(this.now(),Number(old.updated_at)+1),id,data.updatedAt);
   if(!change.changes)throw new ApiError(409,'This note changed. Reload it before saving.');
   this.activity(String(old.contact_id),user.id,'Call note edited');return {saved:true};
  });
 }
 addTask(user:User,id:string,input:unknown){
  this.contact(user,id);const data=taskInput.parse(input);this.assign(user,data.ownerId);
  return transaction(this.db,()=>{const task=randomUUID();this.db.prepare('INSERT INTO crm_tasks VALUES(?,?,?,?,?,NULL,?,?)').run(task,id,data.ownerId,data.title,data.dueAt,user.id,this.now());
   this.activity(id,user.id,'Follow-up scheduled · '+data.title);return {id:task};});
 }
 completeTask(user:User,id:string,input:unknown){
  this.guard(user);z.object({}).strict().parse(input);const task=this.tasks(user).find(t=>t.id===id);if(!task)throw new ApiError(404,'Follow-up not found.');
  return transaction(this.db,()=>{const change=this.db.prepare('UPDATE crm_tasks SET completed_at=? WHERE id=? AND completed_at IS NULL').run(this.now(),id);
   if(change.changes)this.activity(task.contactId,user.id,'Follow-up completed · '+task.title);return {completed:true};});
 }
 convert(user:User,id:string,input:unknown){
  this.guard(user);z.object({}).strict().parse(input);
  return transaction(this.db,()=>{const row=this.contact(user,id);
   if(row.kind!=='lead'||row.owner_id!==null&&!this.allowed(user,row.owner_id))throw new ApiError(403,'Authorized lead required.');
   if(row.converted_to)return {customerId:String(row.converted_to)};
   const customer=randomUUID();this.db.prepare('INSERT INTO crm_contacts VALUES(?,?,?,?,?,?,?,?,?,?,?, ?,NULL)')
    .run(customer,'customer',row.company,row.contact,row.phone,row.email,row.address,row.owner_id,'Closed Won',this.now(),row.last_contacted,id);
   this.db.prepare("UPDATE crm_contacts SET stage='Closed Won',converted_to=? WHERE id=?").run(customer,id);
   this.activity(customer,user.id,'Converted from lead; previous notes and follow-ups retained');return {customerId:customer};});
 }
 upsertZohoProfile(user:User,profile:ZohoCustomerProfile,digest:string){
  this.guard(user);if(!this.live||this.role(user)!=='admin'||user.id!==this.live.policy.plan.operatorId)throw new ApiError(403,'Named administrator profile read required.');
  const existing=this.db.prepare('SELECT * FROM crm_contacts WHERE id=?').get(profile.contact_id);
  const source=this.db.prepare('SELECT * FROM crm_customer_sources WHERE contact_id=?').get(profile.contact_id);
  if(!existing||existing.kind!=='customer'||!source)throw new ApiError(403,'Previously observed source customer required.');
  const people=profile.contact_persons??[],primary=people.find(p=>p.is_primary_contact===true||!!profile.primary_contact_id&&p.contact_person_id===profile.primary_contact_id)??(people.length===1?people[0]:undefined);
  const contact=[primary?.first_name,primary?.last_name].filter(Boolean).join(' '),address=profile.billing_address;
  const formatted=address?[address.address,address.street2,address.city,address.state,address.zip,address.country].filter(Boolean).join(', '):'';
  transaction(this.db,()=>{
   this.db.prepare('UPDATE crm_contacts SET company=?,contact=?,phone=?,email=?,address=? WHERE id=?')
    .run(profile.company_name||profile.contact_name||existing.company,contact,primary?.phone||primary?.mobile||profile.phone||profile.mobile||'',primary?.email||profile.email||'',formatted,profile.contact_id);
   this.db.prepare("UPDATE crm_customer_sources SET salesperson_id=?,observed_at=?,profile_status='read',read_plan_digest=? WHERE contact_id=?")
    .run(profile.salesperson_id===undefined?source.salesperson_id:profile.salesperson_id,this.now(),digest,profile.contact_id);
  });
 }
 goal(user:User,input:unknown){this.guard(user);const data=z.object({amount:z.number().finite().positive().max(1000000000)}).strict().parse(input);
  this.db.prepare('INSERT INTO crm_preferences VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET monthly_goal=excluded.monthly_goal').run(user.id,data.amount);return {saved:true};}
}
export async function openDemoCrm(identity:SalesIdentityStore,cwd=process.cwd()){
 const folder=resolve(cwd,'.sales-crm-demo'),path=resolve(folder,'workspace.sqlite');
 if(existsSync(folder)&&lstatSync(folder).isSymbolicLink())throw Error('Demo storage cannot be a linked directory.');
 if(!existsSync(folder))mkdirSync(folder,{mode:0o700});
 if(realpathSync(folder)!==folder)throw Error('Canonical demo storage required.');
 if(existsSync(path)){
  if(lstatSync(path).isSymbolicLink()||lstatSync(path).nlink!==1)throw Error('Demo storage cannot alias another file.');
  const probe=new DatabaseSync(path,{readOnly:true});
  try{const marker=probe.prepare('SELECT * FROM crm_preview_metadata WHERE singleton=1').get();
   if(marker?.source!=='synthetic'||marker.tenant!=='demo-o1')throw Error('Existing database is not the demo workspace.');
  }finally{probe.close();}
 }
 const reporting=await createSyntheticReporting({path,preservePeople:true});try{return new DemoCrm(reporting,identity);}catch(error){reporting.db.close();throw error;}
}
