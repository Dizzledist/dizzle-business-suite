import {afterEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,basename,dirname} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {request as httpRequest} from 'node:http';
import {openSalesIdentity} from '../server/sales-crm/auth/store';
import {createPasswordAuth} from '../server/sales-crm/auth/passwords';
import {createSyntheticReporting} from '../server/sales-crm/reporting/demo';
import {DemoCrm,openDemoCrm} from '../server/sales-crm/crm-demo';
import {fixturePassword} from './fixtures/tenant-authorization';
import {saveSalesperson} from '../server/sales-crm/reporting/database';
import {managementEligible,operationalView} from '../server/sales-crm/reporting/management-operational';
import {createApi} from '../server/api';
import {sessionCookieName,csrfToken} from '../server/sales-crm/auth/sessions';
import {liveFinancialCapabilities} from '../server/sales-crm/auth/tenant-authorization';
vi.setConfig({testTimeout:30000});
const cleanup:(()=>void|Promise<void>)[]=[];
afterEach(async()=>{for(const f of cleanup.splice(0).reverse())await f();vi.unstubAllEnvs();});
async function fixture(){
 vi.stubEnv('NODE_ENV','test');const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-usability-test-')));
 cleanup.push(()=>{if(dirname(folder)!==realpathSync(tmpdir())||!basename(folder).startsWith('dizzle-usability-test-'))throw Error('Unsafe cleanup');rmSync(folder,{recursive:true,force:true,maxRetries:3});});
 const identity=openSalesIdentity(join(folder,'identity.sqlite')),passwords=await createPasswordAuth(identity);cleanup.push(()=>identity.close());
 const email='demo-admin@example.test',setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Fictional demo administrator',email,department:'sales',team:'north'});
 await passwords.redeem(email,setup.code,fixturePassword);const token=await passwords.login(email,fixturePassword),admin=identity.resolveSession(token,false)!;
 const users=new Map([['admin',{user:admin,token}]]);
 for(const [name,role,team] of [['north','sales_rep','north'],['south','sales_rep','south'],['manager','sales_manager','north']] as const){
  const next=identity.invitePasswordEmployee(token,{name,email:name+'@example.test',role,team,department:'sales'});await passwords.redeem(name+'@example.test',next.code,fixturePassword);
  const t=await passwords.login(name+'@example.test',fixturePassword),user=identity.resolveSession(t,false)!;users.set(name,{user,token:t});
  if(role==='sales_rep')identity.setZohoMapping(token,user.id,{salespersonId:name==='north'?'1':'2',verificationReference:'fictional-demo-mapping'});
 }
 const reporting=await createSyntheticReporting({path:join(folder,'reporting.sqlite')}),service=new DemoCrm(reporting,identity);cleanup.push(()=>reporting.db.close());
 saveSalesperson(reporting.db,'demo-o1','1',users.get('north')!.user.id,'North sample salesperson');
 saveSalesperson(reporting.db,'demo-o1','2',users.get('south')!.user.id,'South sample salesperson');
 return {folder,identity,passwords,token,admin,users,reporting,service};
}
const lead=(ownerId:string|null)=>({company:'Fictional MVP Market',contact:'Sample Contact',phone:'202-555-0199',email:'mvp@example.test',address:'99 Fictional Street',ownerId,stage:'Lead'});
describe('Usable synthetic CRM',()=>{
 it('persists edited notes, follow-ups, completions and activity through a reopened development data store',async()=>{
  const f=await fixture(),s=f.service;
  const note=s.addNote(f.admin,'1',{text:'Called about the sample order.'}),detail=s.detail(f.admin,'1'),prior=detail.notes.find(n=>n.id===note.id)!;
  s.editNote(f.admin,note.id,{text:'Updated call context.',updatedAt:prior.updatedAt});
  expect(()=>s.editNote(f.admin,note.id,{text:'Stale edit.',updatedAt:prior.updatedAt})).toThrow('changed');
  const task=s.addTask(f.admin,'1',{title:'Follow up on demo',dueAt:new Date(Date.now()+86400000).toISOString(),ownerId:f.admin.id});
  s.completeTask(f.admin,task.id,{});s.completeTask(f.admin,task.id,{});
  expect(s.home(f.admin).activity.filter(a=>a.text==='Follow-up completed · Follow up on demo')).toHaveLength(1);
  const reopened=await createSyntheticReporting({path:join(f.folder,'reporting.sqlite')}),again=new DemoCrm(reopened,f.identity);
  try{expect(again.detail(f.admin,'1').notes[0].text).toBe('Updated call context.');
   expect(again.detail(f.admin,'1').tasks.find(t=>t.id===task.id)?.completedAt).toBeTypeOf('number');
   expect(again.detail(f.admin,'1').contact.lastContacted).toBeTypeOf('number');
  }finally{reopened.db.close();}
 });
 it('creates, assigns, advances and idempotently converts a lead while retaining notes and follow-ups',async()=>{
  const f=await fixture(),s=f.service,c=s.saveContact(f.admin,null,lead(f.admin.id));
  s.addNote(f.admin,c.id,{text:'Lead discovery call.'});const t=s.addTask(f.admin,c.id,{title:'Present sample catalog',dueAt:new Date().toISOString(),ownerId:f.admin.id});
  s.saveContact(f.admin,c.id,{...lead(f.admin.id),stage:'Negotiation'});
  expect(s.detail(f.admin,c.id).contact.stage).toBe('Negotiation');
  const converted=s.convert(f.admin,c.id,{});expect(s.convert(f.admin,c.id,{})).toEqual(converted);
  expect(()=>s.saveContact(f.admin,c.id,{...lead(f.admin.id),stage:'Lost'})).toThrow('converted customer');
  const customer=s.detail(f.admin,converted.customerId);expect(customer.contact.kind).toBe('customer');
  expect(customer.notes).toHaveLength(1);expect(customer.tasks.some(task=>task.id===t.id)).toBe(true);
  expect(s.home(f.admin).contacts.filter(r=>r.id===converted.customerId)).toHaveLength(1);
 });
 it('enforces organization, representative and manager financial scopes before invoice detail or customer history is returned',async()=>{
  const f=await fixture(),s=f.service,north=f.users.get('north')!.user,south=f.users.get('south')!.user,manager=f.users.get('manager')!.user;
  const query=new URLSearchParams('preset=ytd');
  const rep=s.report(north,query),team=s.report(manager,query),admin=s.report(f.admin,query);
  expect(rep.invoices.length).toBeGreaterThan(0);expect(team.invoices.map(i=>i.id)).toEqual(rep.invoices.map(i=>i.id));
  expect(admin.invoices.length).toBeGreaterThan(rep.invoices.length);
  const southInvoice=s.report(south,query).invoices[0];expect(()=>s.invoice(north,southInvoice.id)).toThrow('unavailable');
  expect(s.detail(north,'2').invoices).toHaveLength(0);
  expect(()=>s.home({...f.admin,organization_id:'another-company'})).toThrow('demo-organization');
  expect(Object.values(liveFinancialCapabilities).every(v=>v===false)).toBe(true);
 });
 it('rejects cross-representative lead/task/note mutations and source/role injection',async()=>{
  const f=await fixture(),s=f.service,north=f.users.get('north')!.user,south=f.users.get('south')!.user;
  const c=s.saveContact(north,null,lead(north.id)),note=s.addNote(north,'1',{text:'Private author edit ownership.'});
  expect(()=>s.saveContact(south,c.id,lead(south.id))).toThrow('not found');
  expect(()=>s.saveContact(north,null,lead(south.id))).toThrow('authorized salesperson');
  expect(()=>s.editNote(south,note.id,{text:'Forged edit.',updatedAt:s.detail(north,'1').notes[0].updatedAt})).toThrow('cannot edit');
  const task=s.addTask(north,'1',{title:'Own follow-up',dueAt:new Date().toISOString(),ownerId:north.id});
  expect(()=>s.completeTask(south,task.id,{})).toThrow('not found');
  expect(()=>s.saveContact(f.admin,null,{...lead(f.admin.id),organizationId:'forged'})).toThrow();
  expect(()=>s.addTask(f.admin,'1',{title:'Bad date',dueAt:'2026-11-99',ownerId:f.admin.id})).toThrow();
 });
 it('reuses Management calculation helpers, respects date/status filters and preserves unknown costs',async()=>{
  const f=await fixture(),result=f.service.report(f.admin,new URLSearchParams('preset=ytd'));
  const expected=f.reporting.sampleInvoices!.filter(i=>managementEligible(i,f.reporting.calendar.localDate(Date.now()))).map(i=>operationalView(i,i.lineItems,{currency:i.currency,bySku:new Map(i.currency==='USD'?[['SAMPLE-JUNIPER',425],['SAMPLE-CEDAR',700]]:[])}));
  expect(result.invoices.map(i=>i.id).sort()).toEqual(expected.map(i=>i.id).sort());
  for(const invoice of result.invoices)expect({...invoice,salespersonName:null}).toMatchObject(expected.find(i=>i.id===invoice.id)!);
  expect(f.service.report(f.admin,new URLSearchParams('preset=ytd&payment=closed')).invoices.every(i=>i.statusBucket==='paid')).toBe(true);
  expect(f.service.report(f.admin,new URLSearchParams('preset=ytd&payment=open')).invoices.every(i=>i.statusBucket==='open')).toBe(true);
  expect(result.invoices.find(i=>i.currency==='CAD')?.cost).toBeNull();
  expect(f.service.report(f.admin,new URLSearchParams('preset=custom&start=2026-01-01&end=2026-01-02')).invoices).toHaveLength(0);
 });
 it('preserves development salesperson associations across application startup without changing employee credentials',async()=>{
  const f=await fixture(),north=f.users.get('north')!.user;
  const first=await openDemoCrm(f.identity,f.folder);
  try{saveSalesperson(first.db,'demo-o1','1',north.id,'North sample salesperson');expect(first.report(north,new URLSearchParams('preset=ytd')).invoices.length).toBeGreaterThan(0);}
  finally{first.db.close();}
  const reopened=await openDemoCrm(f.identity,f.folder);
  try{expect(reopened.report(north,new URLSearchParams('preset=ytd')).invoices.length).toBeGreaterThan(0);}
  finally{reopened.db.close();}
 });
 it('uses normal password cookies/CSRF, denies tenant overrides and keeps original financial routes closed',async()=>{
  const f=await fixture();for(const [k,v] of Object.entries({SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true'}))vi.stubEnv(k,v);
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(r=>probe.close(()=>r()));
  const api=createApi(undefined,undefined,undefined,f.identity,{passwords:f.passwords,demoCrm:f.service,reportingDisabled:true,ports:{web:5173,api:port}});
  api.listen(port,'127.0.0.1');await once(api,'listening');cleanup.push(()=>new Promise<void>(r=>api.close(()=>r())));
  const base='http://127.0.0.1:'+port,headers={Cookie:sessionCookieName+'='+f.token};
  expect((await fetch(base+'/api/sales-crm/demo/home')).status).toBe(401);
  expect((await fetch(base+'/api/sales-crm/demo/home?tenant=forged',{headers})).status).toBe(400);
  expect((await fetch(base+'/api/sales-crm/reporting',{headers})).status).toBe(503);
  expect((await fetch(base+'/api/sales-crm/demo/leads',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(lead(f.admin.id))})).status).toBe(403);
  expect((await fetch(base+'/api/sales-crm/demo/leads',{method:'POST',headers:{...headers,'Content-Type':'application/json',Origin:base,'X-CSRF-Token':csrfToken(f.token)},body:JSON.stringify(lead(f.admin.id))})).status).toBe(200);
  expect((await(await fetch(base+'/api/sales-crm/workspace',{headers})).json()).demoWorkspaceEnabled).toBe(true);
  const north=f.users.get('north')!,pendingBody=JSON.stringify({text:'A revoked request must not save this note.'});
  let finished:(status:number)=>void=()=>{};const responseStatus=new Promise<number>(r=>{finished=r;});
  const slow=httpRequest(base+'/api/sales-crm/demo/contacts/1/notes',{method:'POST',headers:{Cookie:sessionCookieName+'='+north.token,
   'Content-Type':'application/json','Content-Length':Buffer.byteLength(pendingBody),Origin:base,'X-CSRF-Token':csrfToken(north.token),Expect:'100-continue'}},
   response=>{response.resume();response.on('end',()=>finished(response.statusCode!));});
  const continued=once(slow,'continue');slow.flushHeaders();await continued;
  f.identity.changeAccess(f.token,north.user.id,{role:'sales_rep',status:'disabled',team:'north'});
  slow.end(pendingBody);expect(await responseStatus).toBe(401);
  expect(f.service.detail(f.admin,'1').notes.some(n=>n.text===JSON.parse(pendingBody).text)).toBe(false);
 });
});
