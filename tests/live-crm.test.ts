import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {readFileSync,writeFileSync} from 'node:fs';
import {liveCrmFixture} from './fixtures/live-crm';
import {createApi} from '../server/api';
import {csrfToken} from '../server/sales-crm/auth/sessions';
import {loadLiveCrmPolicy,liveCrmPlanDigest,liveCrmPlanSchema} from '../server/sales-crm/auth/live-crm';
import {liveFinancialCapabilities} from '../server/sales-crm/auth/tenant-authorization';
import {companySetupApi} from '../shared/company-setup';
import {openDemoCrm} from '../server/sales-crm/crm-demo';
import {openLiveCrm} from '../server/sales-crm/crm-live';
import {runtimeDatabases} from '../server/runtime-databases';
vi.setConfig({testTimeout:30000});
const cleanup:(()=>void|Promise<void>)[]=[];
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('SALES_CRM_ENABLED','true');vi.stubEnv('SALES_CRM_AUTH_ENABLED','true');vi.stubEnv('SALES_CRM_PASSWORD_ENABLED','true');});
afterEach(async()=>{for(const f of cleanup.splice(0).reverse())await f();vi.unstubAllEnvs();});
async function fixture(options:Parameters<typeof liveCrmFixture>[0]={}){const t=await liveCrmFixture(options);cleanup.push(()=>t.close());return t;}
describe('Separately approved bounded live CRM',()=>{
 it('starts the real existing server entry with a private fictional E envelope and no provider access',async()=>{
  const t=await fixture({now:Date.now()}),probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=(probe.address() as {port:number}).port;await new Promise<void>(r=>probe.close(()=>r()));
  const trap=join(t.f.folder,'deny-network.mjs'),sentinel=join(t.f.folder,'blocked-network');
  writeFileSync(trap,"import {writeFileSync} from 'node:fs';globalThis.fetch=async()=>{writeFileSync("+JSON.stringify(sentinel)+",'blocked');throw Error('Network forbidden');};");
  const env:Record<string,string>={};
  for(const key of ['PATH','Path','SystemRoot','SYSTEMROOT','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','windir','PATHEXT'])if(process.env[key])env[key]=process.env[key]!;
  Object.assign(env,t.env,{NODE_ENV:'development',SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',
   SALES_IDENTITY_DATABASE_PATH:t.f.identityPath,SALES_CRM_DEMO_ROOT:t.f.folder,DIZZLE_API_PORT:String(port),DIZZLE_WEB_PORT:'5173'});
  const child=spawn(process.execPath,['--import',pathToFileURL(trap).href,'--import','tsx','server/index.ts'],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','ignore','pipe']});
  const exited=once(child,'exit');cleanup.push(async()=>{if(child.exitCode===null){child.kill();await exited;}});
  const base='http://127.0.0.1:'+port;let healthy=false;
  for(let i=0;i<80;i++){if(child.exitCode!==null)break;try{if((await fetch(base+'/api/health')).ok){healthy=true;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
  expect(healthy).toBe(true);
  const headers={Cookie:'__Host-dizzle_sales_session='+t.f.admin+'; __Host-dizzle_sales_organization='+t.plan.source.tenantId};
  expect((await fetch(base+'/api/sales-crm/live/home',{headers})).status).toBe(200);
  expect((await fetch(base+'/api/integrations/zoho/status',{headers})).status).toBe(404);
  expect((await fetch(base+'/api/sales-crm/reporting/dashboard',{headers})).status).toBe(503);
  expect(()=>readFileSync(sentinel)).toThrow();expect(t.requests).toHaveLength(0);
 });
 it('defaults off and rejects altered, pending, stale, broad or non-expiring approvals without provider reads',async()=>{
  const t=await fixture();
  expect(loadLiveCrmPolicy({})).toBeUndefined();expect(Object.values(liveFinancialCapabilities).every(v=>!v)).toBe(true);
  for(const patch of [{approved:false},{checkpoint:'D'},{planDigest:'0'.repeat(64)},{approvedAt:t.plan.expiresAt+1}]){
   t.save(t.paths.approval,{...t.envelope,...patch});expect(()=>loadLiveCrmPolicy(t.env,t.f.now())).toThrow();
  }
  t.save(t.paths.approval,t.envelope);expect(()=>loadLiveCrmPolicy(t.env,t.plan.expiresAt)).toThrow();
  for(const patch of [{expiresAt:null},{expiresAt:t.plan.createdAt+86400001},{capabilities:['sync']},{roles:['warehouse']}]){
   expect(()=>liveCrmPlanSchema.parse({...t.plan,...patch})).toThrow();
  }
  for(const flag of ['ZOHO_ENABLED','SALES_ZOHO_LIVE_IMPORT_ENABLED','SALES_OPERATIONAL_IMPORT_PANEL_ENABLED','SALES_TENANT_AUTHORIZATION_ENABLED'])
   expect(()=>loadLiveCrmPolicy({...t.env,[flag]:'true'},t.f.now())).toThrow();
  writeFileSync(t.paths.validation,'changed fictional proof');expect(()=>loadLiveCrmPolicy(t.env,t.f.now())).toThrow();
  expect(t.requests).toHaveLength(0);
 });
 it('reuses canonical Operational totals and costs, invoice dates/status, local notes and durable follow-ups with no samples',async()=>{
  const t=await fixture(),actor=t.actor(),home=t.live.home(actor),crm=t.live.crm;
  expect(home).toMatchObject({source:'live',organization:t.plan.source.tenantId,goal:null,coverage:'incomplete'});
  expect(home.contacts).toHaveLength(t.ids.length);expect(home.contacts.every(c=>c.origin==='zoho')).toBe(true);
  const report=crm.report(actor,new URLSearchParams('preset=ytd'));expect(report.invoices).toHaveLength(24);
  expect(report.invoices.every(i=>i.cost===null&&i.profit===null)).toBe(true);
  expect(report.allCount).toBe(report.openCount+report.closedCount+report.invoices.filter(i=>i.statusBucket==='unknown').length);
  for(const currency of report.totals){expect(currency.amount).toBe(report.invoices.filter(i=>i.currency===currency.currency).reduce((n,i)=>n+Number(i.amount),0));}
  const invoice=crm.invoice(actor,report.invoices[0].id);expect(invoice.pdfAvailable).toBe(false);expect(invoice.invoice.lines?.length).toBeGreaterThan(0);
  const id=home.contacts[0].id,note=crm.addNote(actor,id,{text:'Fictional durable call note.'});
  const task=crm.addTask(actor,id,{title:'Fictional follow-up',dueAt:new Date(t.f.now()+60000).toISOString(),ownerId:actor.id});crm.completeTask(actor,task.id,{});
  expect(crm.detail(actor,id).notes.some(n=>n.id===note.id)).toBe(true);expect(crm.detail(actor,id).tasks[0].completedAt).toBeTypeOf('number');
  const reopened=openLiveCrm(t.identity,t.policy,{now:t.f.now});
  try{expect(reopened.crm.detail(t.actor(),id).notes.some(n=>n.id===note.id)).toBe(true);expect(reopened.crm.detail(t.actor(),id).tasks[0].completedAt).toBeTypeOf('number');}finally{reopened.close();}
  expect(t.requests).toHaveLength(0);expect(t.live.store.db.prepare('SELECT COUNT(*) AS n FROM reporting_invoices').get()!.n).toBe(0);
 });
 it('enforces company memberships, current binding, self/team salesperson mappings, detail and capability restrictions',async()=>{
  const t=await fixture(),north=t.actor(t.f.tokens.get('North representative')),south=t.actor(t.f.tokens.get('South representative')),manager=t.actor(t.f.tokens.get('North manager')),crm=t.live.crm;
  const query=new URLSearchParams('preset=ytd'),rep=crm.report(north,query),team=crm.report(manager,query),other=crm.report(south,query);
  expect(rep.invoices.length).toBeGreaterThan(0);expect(rep.invoices.every(i=>i.salespersonId==='501')).toBe(true);
  expect(team.invoices.every(i=>['501','503'].includes(i.salespersonId!))).toBe(true);
  expect(()=>crm.invoice(north,other.invoices[0].id)).toThrow();await expect(t.live.readProfiles(north)).rejects.toThrow('administrator');
  t.identity.tenant.setMapping(t.f.admin,{userId:north.id,salespersonId:null,verificationReference:'fictional-unmapping-review',expectedRevision:1});
  expect(()=>crm.home(north)).toThrow('verified salesperson');
  for(const capability of ['pdf','payments','export','reconciliation','sync'])
   expect(()=>t.identity.tenant.authorize({sessionToken:t.f.admin},t.plan.source,capability as 'sync')).toThrow();
  t.identity.tenant.changeBinding(t.f.admin,{action:'revoke',expectedRevision:1,approvalReference:t.plan.bindingReference});
  expect(()=>crm.home(t.actor())).toThrow('binding');
  expect(t.requests).toHaveLength(0);
 });
 it('reads only the frozen customer cohort with persistent bounded attempts, refresh and safe idempotent cache updates',async()=>{
  const t=await fixture(),actor=t.actor(),id=t.ids[0];t.live.crm.addNote(actor,id,{text:'Do not overwrite this fictional note.'});t.failOnce();
  const result=await t.live.readProfiles(actor);expect(result).toMatchObject({outcome:'complete',read:t.ids.length,failures:0,accountsRefreshes:1,inventoryRequests:t.ids.length+1});
  const detail=t.live.crm.detail(actor,id);expect(detail.contact).toMatchObject({contact:'Example Buyer',email:'buyer@example.test',origin:'zoho'});
  expect(detail.notes[0].text).toBe('Do not overwrite this fictional note.');expect(detail.canEdit).toBe(false);
  expect(()=>t.live.crm.saveContact(actor,id,{company:'Changed'})).toThrow();
  const n=t.requests.length;await t.live.readProfiles(actor);expect(t.requests).toHaveLength(n);
  const reopened=openLiveCrm(t.identity,t.policy,{now:t.f.now,connection:()=>{throw Error('Cached reads must not touch the connector.');}});
  try{expect(await reopened.readProfiles(t.actor())).toMatchObject({read:t.ids.length,accountsRefreshes:1,inventoryRequests:t.ids.length+1});}finally{reopened.close();}
  expect(t.requests).toHaveLength(n);
  expect(JSON.stringify(result)).not.toMatch(/fictional-access|fictional-refresh|buyer@example/);
  expect(t.requests.filter(r=>new URL(r.url).hostname==='www.zohoapis.com').every(r=>r.method==='GET'&&new URL(r.url).pathname.includes('/contacts/'))).toBe(true);
 });
 it('retains consumed customer GET budgets across another service instance',async()=>{
  const t=await fixture({contactRequests:1,multipleCustomers:true});expect(t.ids.length).toBeGreaterThan(1);
  expect(await t.live.readProfiles(t.actor())).toMatchObject({outcome:'partial',read:1,inventoryRequests:1});
  const n=t.requests.length,reopened=openLiveCrm(t.identity,t.policy,{now:t.f.now,connection:()=>t.connection});
  try{expect(await reopened.readProfiles(t.actor())).toMatchObject({outcome:'partial',read:1,inventoryRequests:1});}finally{reopened.close();}
  expect(t.requests).toHaveLength(n);
 });
 it('denies expiry and in-flight revocation before local cache writes, and stops a rate-limited run',async()=>{
  const t=await fixture(),actor=t.actor();t.beforeRead(async()=>{t.identity.logout(t.f.admin);});
  await expect(t.live.readProfiles(actor)).rejects.toThrow();
  expect(t.live.store.db.prepare("SELECT COUNT(*) AS n FROM crm_customer_sources WHERE profile_status='read'").get()!.n).toBe(0);
  const other=await fixture();other.setRateLimit();expect(await other.live.readProfiles(other.actor())).toMatchObject({outcome:'partial',read:0});
  expect(other.requests.filter(r=>r.method==='GET').length).toBeLessThanOrEqual(2);
  other.f.moveClock(3600001);expect(()=>other.live.home(other.actor())).toThrow('expired');
 });
 it('requires selected company and normal password/CSRF, isolates sample APIs, and keeps old financial/import routes closed',async()=>{
  const t=await fixture(),demo=await openDemoCrm(t.identity,t.f.folder);cleanup.push(()=>demo.db.close());
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;await new Promise<void>(r=>probe.close(()=>r()));
  const server=createApi(undefined,undefined,undefined,t.identity,{passwords:t.passwords,reportingDisabled:true,demoCrm:demo,liveCrm:t.live,ports:{api:port,web:5173}});
  server.listen(port,'127.0.0.1');await once(server,'listening');cleanup.push(()=>new Promise<void>(r=>server.close(()=>r())));
  const base='http://127.0.0.1:'+port,cookie='__Host-dizzle_sales_session='+t.f.admin;
  const headers={Cookie:cookie+'; __Host-dizzle_sales_organization='+t.plan.source.tenantId},root='/api/sales-crm/live';
  expect((await fetch(base+root+'/home')).status).toBe(401);
  expect((await fetch(base+root+'/home',{headers:{Cookie:cookie}})).status).toBe(403);
  expect((await fetch(base+root+'/home',{headers})).status).toBe(200);
  expect((await fetch(base+'/api/sales-crm/demo/home',{headers})).status).toBe(403);
  expect((await fetch(base+root+'/report?preset=ytd&tenantId=demo-o1',{headers})).status).toBe(400);
  expect((await fetch(base+root+'/profiles/read',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:'{}'})).status).toBe(403);
  expect((await fetch(base+'/api/sales-crm/reporting/dashboard',{headers})).status).toBe(503);
  expect((await fetch(base+root+'/invoices/1001/pdf',{headers})).status).toBe(404);
  const workspace=await(await fetch(base+'/api/sales-crm/workspace',{headers})).json();expect(workspace).toMatchObject({liveWorkspaceEnabled:true,companySwitchingEnabled:true});expect(workspace.demoWorkspaceEnabled).toBeUndefined();
  const invalid=await(await fetch(base+'/api/sales-crm/workspace',{headers:{Cookie:cookie+'; __Host-dizzle_sales_organization=foreign'}})).json();expect(invalid).toMatchObject({liveWorkspaceEnabled:false,liveWorkspaceBlocked:true});expect(invalid.demoWorkspaceEnabled).toBeUndefined();
  const choose=await fetch(base+companySetupApi+'/context/select',{method:'POST',headers:{...headers,Origin:base,'X-CSRF-Token':csrfToken(t.f.admin),'Content-Type':'application/json'},body:JSON.stringify({organizationId:'demo-o1'})});expect(choose.status).toBe(200);
  expect(t.requests).toHaveLength(0);expect(JSON.stringify(workspace)).not.toMatch(/approvalReference|storagePath|crmSession|password_hash/);
 });
});
