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
type User=NonNullable<ReturnType<SalesIdentityStore['resolveSession']>>;
type Row=Record<string,unknown>;
const contactInput=z.object({company:z.string().trim().min(1).max(150),contact:z.string().trim().min(1).max(150),
 phone:z.string().trim().max(60),email:z.union([z.email().max(254),z.literal('')]),address:z.string().trim().max(500),
 ownerId:z.string().min(1).max(80).nullable(),stage:z.enum(leadStages)}).strict();
const noteInput=z.object({text:z.string().trim().min(1).max(4000)}).strict();
const taskInput=z.object({title:z.string().trim().min(1).max(200),dueAt:z.iso.datetime(),ownerId:z.string().min(1).max(80)}).strict();
const sql=`
CREATE TABLE IF NOT EXISTS crm_preview_metadata(singleton INTEGER PRIMARY KEY CHECK(singleton=1),source TEXT NOT NULL CHECK(source='synthetic'),tenant TEXT NOT NULL CHECK(tenant='demo-o1'));
INSERT OR IGNORE INTO crm_preview_metadata VALUES(1,'synthetic','demo-o1');
CREATE TABLE IF NOT EXISTS crm_contacts(id TEXT PRIMARY KEY,kind TEXT NOT NULL CHECK(kind IN ('customer','lead')),company TEXT NOT NULL,contact TEXT NOT NULL,
 phone TEXT NOT NULL,email TEXT NOT NULL,address TEXT NOT NULL,owner_id TEXT,stage TEXT NOT NULL,created_at INTEGER NOT NULL,last_contacted INTEGER,converted_from TEXT UNIQUE,converted_to TEXT);
CREATE TABLE IF NOT EXISTS crm_notes(id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES crm_contacts(id),author_id TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL,updated_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crm_tasks(id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES crm_contacts(id),owner_id TEXT NOT NULL,title TEXT NOT NULL,due_at TEXT NOT NULL,completed_at INTEGER,created_by TEXT NOT NULL,at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crm_activity(id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES crm_contacts(id),actor_id TEXT NOT NULL,text TEXT NOT NULL,at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS crm_preferences(user_id TEXT PRIMARY KEY,monthly_goal REAL NOT NULL CHECK(monthly_goal>0));
CREATE TABLE IF NOT EXISTS crm_demo_invoices(id TEXT PRIMARY KEY,snapshot TEXT NOT NULL);
`;
export class DemoCrm {
 readonly db;readonly now;
 constructor(readonly reporting:SyntheticReporting,private identity:SalesIdentityStore){
  this.db=reporting.db;this.now=reporting.now;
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
  const marker=this.db.prepare('SELECT * FROM crm_preview_metadata WHERE singleton=1').get();
  if(user.organization_id!=='demo-o1'||user.status!=='active'||!user.password_authenticated||
   !['admin','sales_manager','sales_rep'].includes(user.role)||marker?.source!=='synthetic'||marker.tenant!=='demo-o1')
   throw new ApiError(403,'The synthetic workspace requires an active demo-organization password membership.');
 }
 canAccess(user:User){try{this.guard(user);return true;}catch{return false;}}
 private employees(user:User){return this.identity.salesCrmEmployees(user);}
 private name(user:User,id:unknown){return this.employees(user).find(p=>p.id===id)?.name??({'rep-a':'Rep A (sample)','rep-b':'Rep B (sample)'}[String(id)]??'Unassigned');}
 private allowed(user:User,owner:unknown){return user.role==='admin'||owner===user.id||user.role==='sales_manager'&&this.employees(user).some(p=>p.id===owner);}
 private assign(user:User,id:string|null){
  if(user.role==='sales_rep'&&id!==user.id||id!==null&&!this.employees(user).some(p=>p.id===id))throw new ApiError(403,'Choose an authorized salesperson.');
 }
 private contact(user:User,id:string){
  this.guard(user);const row=this.db.prepare('SELECT * FROM crm_contacts WHERE id=?').get(id);
  if(!row||row.kind==='lead'&&row.owner_id!==null&&!this.allowed(user,row.owner_id))throw new ApiError(404,'Contact not found.');
  return row;
 }
 private project(user:User,r:Row):CrmContact{return {id:String(r.id),kind:r.kind as 'customer'|'lead',company:String(r.company),contact:String(r.contact),
  phone:String(r.phone),email:String(r.email),address:String(r.address),ownerId:r.owner_id as string|null,ownerName:this.name(user,r.owner_id),
  stage:r.stage as CrmContact['stage'],createdAt:Number(r.created_at),lastContacted:r.last_contacted as number|null,convertedCustomerId:r.converted_to as string|null};}
 private activity(contactId:string,actorId:string,text:string){this.db.prepare('INSERT INTO crm_activity VALUES(?,?,?,?,?)').run(randomUUID(),contactId,actorId,text,this.now());}
 private tasks(user:User):CrmTask[]{return this.db.prepare('SELECT t.*,c.company FROM crm_tasks t JOIN crm_contacts c ON c.id=t.contact_id ORDER BY t.due_at,t.id').all()
  .filter(r=>this.allowed(user,r.owner_id)).map(r=>({id:String(r.id),contactId:String(r.contact_id),company:String(r.company),ownerId:String(r.owner_id),
  owner:this.name(user,r.owner_id),title:String(r.title),dueAt:String(r.due_at),completedAt:r.completed_at as number|null,at:Number(r.at)}));}
 home(user:User):CrmHome{
  this.guard(user);const rows=this.db.prepare('SELECT * FROM crm_contacts ORDER BY company,id').all();
  const visible=rows.filter(r=>r.kind==='customer'||r.owner_id===null||this.allowed(user,r.owner_id));
  const ids=new Set(visible.map(r=>r.id));
  return {source:'synthetic',organization:'demo-o1',actorId:user.id,employees:this.employees(user),contacts:visible.filter(r=>r.kind==='customer').map(r=>this.project(user,r)),
   leads:visible.filter(r=>r.kind==='lead').map(r=>this.project(user,r)),tasks:this.tasks(user),
   activity:this.db.prepare('SELECT a.*,c.company FROM crm_activity a JOIN crm_contacts c ON c.id=a.contact_id ORDER BY a.at DESC,a.rowid DESC LIMIT 100').all()
    .filter(r=>ids.has(r.contact_id)).map(r=>({id:String(r.id),contactId:String(r.contact_id),company:String(r.company),text:String(r.text),at:Number(r.at),actor:this.name(user,r.actor_id)})),
   goal:Number(this.db.prepare('SELECT monthly_goal FROM crm_preferences WHERE user_id=?').get(user.id)?.monthly_goal??10000),
   today:this.reporting.calendar.localDate(this.now())};
 }
 private invoiceRows(user:User){
  this.guard(user);const scope=this.identity.reportingScope(user);
  const rows=this.db.prepare('SELECT snapshot FROM crm_demo_invoices ORDER BY id').all().map(r=>JSON.parse(String(r.snapshot)) as ZohoInvoice);
  return rows.filter(i=>{
   const credited=this.db.prepare('SELECT crm_user_id FROM reporting_salespeople WHERE organization_id=? AND source_salesperson_id=?').get('demo-o1',i.sourceSalespersonId);
   return scope.credit==='all'||scope.userIds.includes(String(credited?.crm_user_id??''));
  }).filter(i=>managementEligible(i,this.reporting.calendar.localDate(this.now()))).map(i=>({...i,sourceSalespersonName:
   this.db.prepare('SELECT display_name FROM reporting_salespeople WHERE organization_id=? AND source_salesperson_id=?').get('demo-o1',i.sourceSalespersonId)?.display_name as string??'Unassigned'}));
 }
 private catalog(currency:string){return {currency,bySku:new Map(currency==='USD'?[['SAMPLE-JUNIPER',425],['SAMPLE-CEDAR',700]]:[])};}
 private view(i:ZohoInvoice){return operationalView(i,i.lineItems,this.catalog(i.currency));}
 report(user:User,params:URLSearchParams):CrmReport{
  this.guard(user);const selection=parseRange(params),range=this.reporting.calendar.resolve(selection,this.now());
  const payment=params.get('payment')??'all';if(!['all','open','closed'].includes(payment))throw new ApiError(400,'Choose All, Open or Closed.');
  const query=(params.get('q')??'').trim().toLowerCase();if(query.length>200)throw new ApiError(400,'Search is too long.');
  const all=this.invoiceRows(user).map(i=>this.view(i)).filter(i=>i.date>=range.selected.start&&i.date<=range.selected.end);
  const rows=all.filter(i=>payment==='all'||(payment==='closed'?i.statusBucket==='paid':i.statusBucket==='open'))
   .filter(i=>!query||[i.number,i.customerName,i.salespersonName].join(' ').toLowerCase().includes(query)).sort((a,b)=>b.date.localeCompare(a.date)||a.number.localeCompare(b.number));
  const totals=new Map<string,number>(),trend=new Map<string,number>();
  for(const i of all){totals.set(i.currency,(totals.get(i.currency)??0)+Number(i.amount));const key=i.date+'|'+i.currency;trend.set(key,(trend.get(key)??0)+Number(i.amount));}
  return {source:'synthetic',basis:'operational',range:{selected:range.selected,previous:range.previous,timeZone:range.timeZone},invoices:rows,
   allCount:all.length,openCount:all.filter(i=>i.statusBucket==='open').length,closedCount:all.filter(i=>i.statusBucket==='paid').length,
   totals:[...totals].map(([currency,amount])=>({currency,amount})),trend:[...trend].sort(([a],[b])=>a.localeCompare(b)).map(([key,amount])=>({date:key.split('|')[0],currency:key.split('|')[1],amount}))};
 }
 invoice(user:User,id:string):CrmInvoiceDetail{
  const invoice=this.invoiceRows(user).find(i=>i.invoiceId===id);if(!invoice)throw new ApiError(404,'Invoice unavailable for this employee.');
  return {invoice:this.view(invoice),lineCosts:(invoice.lineItems??[]).map(line=>calculateManagementInvoiceCost({number:invoice.invoiceNumber,currency:invoice.currency,lines:[line]},this.catalog(invoice.currency))),
   pdfAvailable:syntheticInvoicePdf(id)!==null};
 }
 detail(user:User,id:string):CrmDetail{
  const row=this.contact(user,id),home=this.home(user),ids=[id,...(row.converted_from?[String(row.converted_from)]:[])];
  const notes=this.db.prepare('SELECT * FROM crm_notes ORDER BY at DESC,id DESC').all().filter(r=>ids.includes(String(r.contact_id)));
  return {canEdit:!row.converted_to&&(row.owner_id===null||this.allowed(user,row.owner_id)),contact:this.project(user,row),notes:notes.map(r=>({id:String(r.id),text:String(r.text),authorId:String(r.author_id),author:this.name(user,r.author_id),
   at:Number(r.at),updatedAt:Number(r.updated_at),editable:this.allowed(user,r.author_id)})),tasks:home.tasks.filter(t=>ids.includes(t.contactId)),
   activity:home.activity.filter(a=>ids.includes(a.contactId)),invoices:this.invoiceRows(user).filter(i=>i.customerId===id).map(i=>this.view(i))};
 }
 saveContact(user:User,id:string|null,input:unknown){
  this.guard(user);const data=contactInput.parse(input);const current=id?this.contact(user,id):undefined;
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
