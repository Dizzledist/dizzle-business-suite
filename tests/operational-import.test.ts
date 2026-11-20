import {afterEach,describe,expect,it,vi} from 'vitest';
import {existsSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {importFixture} from './fixtures/operational-import';
import {importPlanDigest,importPlanSchema,loadImportPolicy} from '../server/sales-crm/auth/import-policy';
import {openLiveImportStore} from '../server/sales-crm/reporting/import-store';
import {liveFinancialCapabilities} from '../server/sales-crm/auth/tenant-authorization';
import {financialCapabilities} from '../shared/tenant-authorization';
import {engineInput} from './fixtures/management-engine';
vi.setConfig({testTimeout:20000});
const fixtures:Awaited<ReturnType<typeof importFixture>>[]=[];
async function setup(options:Parameters<typeof importFixture>[0]={}){vi.stubEnv('NODE_ENV','test');const f=await importFixture(options);fixtures.push(f);return f;}
afterEach(()=>{for(const f of fixtures.splice(0))f.close();vi.unstubAllEnvs();});
describe('Gated existing-connection operational import',()=>{
 it('denies disabled execution before token access, provider requests or reporting file creation',async()=>{
  const f=await setup({enabled:false});
  await expect(f.run()).rejects.toThrow('execution approval');expect(f.calls).toHaveLength(0);expect(f.tokenLoads).toBe(0);
  expect(existsSync(f.path)).toBe(false);expect((await f.service.readiness(f.admin)).canExecute).toBe(false);
 });
 it('uses the existing encrypted-connection interface, GET-only reader and reused queue for a mocked live-shaped run',async()=>{
  const f=await setup();expect((await f.service.readiness(f.admin)).canExecute).toBe(true);
  expect(await f.run()).toMatchObject({outcome:'complete',liveAccess:false,liveReporting:false});
  expect(f.read(db=>db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices WHERE active=1').get()!.count)).toBe(24);
  const inventory=f.calls.filter(r=>new URL(r.url).hostname==='www.zohoapis.com');
  expect(inventory.every(r=>r.method==='GET')).toBe(true);
  expect(f.calls.filter(r=>r.method==='POST')).toHaveLength(1);expect(f.tokenSaves).toBe(0);
  expect(f.read(db=>db.prepare('SELECT COUNT(*) AS count FROM reporting_invoices').get()!.count)).toBe(0);
  expect(f.read(db=>db.prepare('SELECT * FROM reporting_import_runs').get())).toMatchObject({coverage:'complete',accounts_refreshes:1,organization_verified:1});
  const readiness=await f.service.readiness(f.admin);expect(readiness).toMatchObject({coverage:'complete'});expect(readiness.awaitingReview).toBeGreaterThan(0);
  expect(JSON.stringify(readiness)).not.toMatch(/access_token|refresh_token|password_hash|synthetic-access|synthetic-existing-refresh/);
  const before=f.calls.length;expect(await f.run()).toMatchObject({outcome:'complete',requests:0});expect(f.calls.length).toBe(before);
 });
});


describe('Persistent budgets, identity and live-read isolation',()=>{
 it('never treats a client-shaped enabled policy or mutated plan as approval',async()=>{
  const f=await setup();
  expect(()=>f.identity.tenant.authorizeImport({sessionToken:f.admin},{tenantId:f.plan.tenantId,organizationId:'821729823',connectionReference:f.plan.connectionReference,kind:'live'},f.plan,
   {...f.policy,enabled:true})).toThrow('execution approval');
  f.plan.limits.maxInvoices++;
  await expect(f.run()).rejects.toThrow('execution approval');expect(f.calls).toHaveLength(0);
 });
 it.each(['maxInventoryRequests','maxInvoices'] as const)('persists %s across invocations instead of resetting a chunk budget',async name=>{
  const f=await setup({limits:{[name]:1}});
  expect(await f.run()).toMatchObject({outcome:'partial'});
  const used=f.calls.length;expect(await f.run()).toMatchObject({outcome:'partial'});expect(f.calls.length).toBe(used);
  const run=f.read(db=>db.prepare('SELECT * FROM reporting_import_runs').get()!);
  expect(name==='maxInvoices'?run.unique_invoices:run.inventory_requests).toBe(1);
 });
 it('does not refresh or read Inventory when the separate Accounts budget is zero',async()=>{
  const f=await setup({limits:{maxAccountsRefreshes:0}});
  expect(await f.run()).toMatchObject({outcome:'partial',requests:0});
  expect(f.calls).toHaveLength(0);expect(f.tokenSaves).toBe(0);
 });
 it('refuses a replacement refresh grant while retaining the existing stored grant',async()=>{
  const f=await setup();f.rotate();
  expect(await f.run()).toMatchObject({outcome:'failed'});expect(f.tokenSaves).toBe(0);
  expect(f.calls.filter(r=>r.method==='GET')).toHaveLength(0);
 });
 it('verifies the authorized organization before any invoice read',async()=>{
  const f=await setup();f.wrongOrganization();
  expect(await f.run()).toMatchObject({outcome:'failed'});
  expect(f.calls.some(r=>/\/invoices/.test(new URL(r.url).pathname))).toBe(false);
 });
 it('keeps every live financial read capability disabled after a successful staging run',async()=>{
  const f=await setup();await f.run();
  const source={tenantId:f.plan.tenantId,organizationId:'821729823',connectionReference:f.plan.connectionReference,kind:'live'};
  for(const capability of financialCapabilities){
   expect(liveFinancialCapabilities[capability]).toBe(false);
   expect(()=>f.identity.tenant.authorize({sessionToken:f.admin},source,capability)).toThrow('disabled');
  }
 });
 it('requires the specifically approved active administrator rather than a role header or other employee',async()=>{
  const f=await setup();
  for(const name of ['North representative','North manager'])
   await expect(f.run('continue',{sessionToken:f.tokens.get(name)!})).rejects.toThrow('administrator');
  expect(f.calls).toHaveLength(0);expect(existsSync(f.path)).toBe(false);
 });
 it('issues a plan-bound worker in the existing token store and fences it on revocation',async()=>{
  const f=await setup(),worker=f.identity.tenant.issueImportWorkload(f.admin,f.plan,f.policy,60000);
  expect(await f.run('continue',{workloadToken:worker})).toMatchObject({outcome:'complete'});
  f.identity.tenant.revokeWorkload(f.admin,worker);
  const used=f.calls.length;await expect(f.run('rescan',{workloadToken:worker})).rejects.toThrow('workload');
  expect(f.calls.length).toBe(used);expect(f.tokenSaves).toBe(0);
 });
 it('rejects an expired plan or worker before a request',async()=>{
  const f=await setup(),worker=f.identity.tenant.issueImportWorkload(f.admin,f.plan,f.policy,1000);
  f.moveClock(1001);await expect(f.run('continue',{workloadToken:worker})).rejects.toThrow('workload');
  f.moveClock(3600000);await expect(f.run()).rejects.toThrow('execution approval');expect(f.calls).toHaveLength(0);
 });
 it('rejects synthetic or existing unbound database reclassification before migration writes',async()=>{
  const f=await setup();const raw=new DatabaseSync(f.path);raw.exec('CREATE TABLE unrelated(id TEXT); PRAGMA user_version=41;');raw.close();
  const before=readFileSync(f.path);
  await expect(f.run()).rejects.toThrow('reclassified');expect(readFileSync(f.path)).toEqual(before);expect(f.calls).toHaveLength(0);
 });
 it('retains attribution from stable IDs and records unknown IDs without guessed names',async()=>{
  const f=await setup();f.data.invoices.get('1019')!.salesperson_id='999';
  await f.run();
  expect(f.read(db=>db.prepare("SELECT * FROM reporting_operational_attribution WHERE invoice_id='1019'").get())).toMatchObject({source_salesperson_id:'999',employee_id:null,verification:'unmapped'});
  expect(f.read(db=>db.prepare("SELECT * FROM reporting_operational_attribution WHERE invoice_id='1001'").get())).toMatchObject({source_salesperson_id:'501',employee_id:f.people.find(p=>p.name==='North representative')!.id,verification:'approved-current-mapping'});
  expect((await f.service.readiness(f.admin)).awaitingReview).toBeGreaterThan(0);
 });
});
describe('Historical traversal, checkpoints and stop controls',()=>{
 it('resumes a bounded multi-page import and does not select invoice IDs manually',async()=>{
  const f=await setup({limits:{recordsPerChunk:3,pagesPerChunk:1,requestsPerChunk:8}});
  expect(await f.run()).toMatchObject({outcome:'partial'});
  const first=await f.service.readiness(f.admin);expect(first.coverage).not.toBe('complete');expect(first.checkpoint).toBe(2);
  for(let chunk=0;chunk<12;chunk++){const result=await f.run();if(result.outcome==='complete')break;}
  expect((await f.service.readiness(f.admin)).coverage).toBe('complete');
  expect(f.read(db=>db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices WHERE active=1').get()!.count)).toBe(24);
 });
 it('does not trust the first old invoice when page ordering is unverified',async()=>{
  const f=await setup();
  f.data.setFailure(url=>url.pathname.endsWith('/invoices')?Response.json({code:0,
   invoices:[f.data.invoices.get('1007'),f.data.invoices.get('1001')],page_context:{page:1,has_more_page:false}}):undefined);
  expect(await f.run()).toMatchObject({outcome:'complete'});
  expect(f.read(db=>db.prepare("SELECT active FROM reporting_operational_invoices WHERE invoice_id='1001'").get()!.active)).toBe(1);
  expect((await f.service.readiness(f.admin)).coverage).toBe('source-order-unverified');
 });
 it('never claims complete company coverage without independent population evidence',async()=>{
  const f=await setup({plan:{expectedEligibleInvoices:null,populationEvidenceReference:null}});
  expect(await f.run()).toMatchObject({outcome:'complete'});
  expect((await f.service.readiness(f.admin)).coverage).toBe('incomplete');
 });
 it('stores failures for explicit retry and keeps the previous successful sync timestamp',async()=>{
  const f=await setup();await f.run();
  const before=(await f.service.readiness(f.admin)).lastSuccessfulSync;
  f.data.invoices.get('1008')!.last_modified_time='2026-11-16T19:00:00Z';
  f.data.setFailure(url=>url.pathname.endsWith('/1008')?new Response(null,{status:503}):undefined);
  expect(await f.run('rescan')).toMatchObject({outcome:'failed'});
  expect((await f.service.readiness(f.admin)).lastSuccessfulSync).toBe(before);
  f.data.setFailure(undefined);expect(await f.run('retry-failed')).toMatchObject({outcome:'complete'});
 });
 it('stops before storing a pending response when a binding is revoked',async()=>{
  const f=await setup();let release=()=>{},arrived=()=>{};const arrivedPromise=new Promise<void>(r=>{arrived=r;}),pending=new Promise<void>(r=>{release=r;});
  let first=true;f.data.setBeforeRead(async()=>{if(first){first=false;arrived();await pending;}});
  const started=f.run();const denied=expect(started).rejects.toThrow('binding');await arrivedPromise;
  f.identity.changeZohoBinding(f.admin,{action:'revoke',expectedRevision:1,approvalReference:'synthetic-owner-review'});
  release();await denied;
  expect(f.read(db=>db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices').get()!.count)).toBe(0);
 });
 it('fences a pending response across pause/resume and resumes from the durable checkpoint',async()=>{
  const f=await setup();let release=()=>{},arrived=()=>{};const arrivedPromise=new Promise<void>(r=>{arrived=r;}),pending=new Promise<void>(r=>{release=r;});
  let first=true;f.data.setBeforeRead(async()=>{if(first){first=false;arrived();await pending;}});
  const started=f.run(),denied=expect(started).rejects.toThrow('replaced or paused');await arrivedPromise;
  f.service.pause(f.admin,true);expect((await f.service.readiness(f.admin)).paused).toBe(true);
  f.service.pause(f.admin,false);release();await denied;
  expect(f.read(db=>db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices').get()!.count)).toBe(0);
  expect(await f.run()).toMatchObject({outcome:'complete'});
 });
 it('marks source absence stale instead of deleting immutable or current observations',async()=>{
  const f=await setup();await f.run();f.data.invoices.delete('1001');await f.run('rescan');
  expect(f.read(db=>db.prepare("SELECT active FROM reporting_operational_invoices WHERE invoice_id='1001'").get()!.active)).toBe(1);
  expect((await f.service.readiness(f.admin)).coverage).not.toBe('complete');
  expect(f.read(db=>db.prepare("SELECT category FROM reporting_operational_exceptions WHERE invoice_id='1001'").all())).toContainEqual({category:'source-not-observed'});
 });
});


describe('Restart, calendar and bounded full-history orchestration',()=>{
 it('reads checkpoint metadata without recreating or changing the reporting store after a service restart',async()=>{
  const f=await setup({limits:{recordsPerChunk:2,pagesPerChunk:1,requestsPerChunk:8}});
  await f.run();const before=await f.service.readiness(f.admin);f.service.close();
  const hash=readFileSync(f.path);
  const {OperationalImportService}=await import('../server/sales-crm/reporting/import-service');
  const restarted=new OperationalImportService({identity:f.identity,policy:f.policy,plan:f.plan,connection:f.connection,preview:f.scenario,now:f.now});
  try{
   expect(await restarted.readiness(f.admin)).toMatchObject({checkpoint:before.checkpoint,processed:before.processed,coverage:before.coverage});
   expect(readFileSync(f.path)).toEqual(hash);
   expect(await restarted.execute({sessionToken:f.admin},{planId:importPlanDigest(f.plan),mode:'continue'})).toMatchObject({outcome:'partial'});
  }finally{restarted.close();}
 });
 it('can process the whole eligible history in approved resumable chunks without manual IDs',async()=>{
  const f=await setup({limits:{recordsPerChunk:3,pagesPerChunk:1,requestsPerChunk:8,chunksPerExecution:20}});
  const result=await f.service.executeHistory({sessionToken:f.admin},{planId:importPlanDigest(f.plan),maxChunks:20});
  expect(result.outcome).toBe('complete');expect(result.chunks).toBeGreaterThan(1);
  expect((await f.service.readiness(f.admin)).coverage).toBe('complete');
 });
 it('cannot increase the batch size beyond the separately approved invocation limit',async()=>{
  const f=await setup({limits:{chunksPerExecution:1}});
  await expect(f.service.executeHistory({sessionToken:f.admin},{planId:importPlanDigest(f.plan),maxChunks:2})).rejects.toThrow('limit');
  expect(f.calls).toHaveLength(0);expect(existsSync(f.path)).toBe(false);
 });
 it('retains exact October/current-day boundaries and quarantines invalid source calendar dates',async()=>{
  const f=await setup();const template=f.data.invoices.get('1001')!;
  f.data.invoices.clear();
  f.data.invoices.set('1001',{...template,date:'2026-10-01'});
  f.data.invoices.set('1002',{...template,invoice_id:'1002',date:'2026-11-16'});
  f.data.invoices.set('1003',{...template,invoice_id:'1003',date:'2026-11-17'});
  f.data.invoices.set('1004',{...template,invoice_id:'1004',date:'2026-09-30'});
  f.data.invoices.set('1005',{...template,invoice_id:'1005',date:'2026-10-32'});
  await f.run();
  const eligible=f.read(db=>db.prepare('SELECT invoice_id FROM reporting_operational_invoices WHERE active=1 ORDER BY invoice_id').all().map(r=>r.invoice_id));
  expect(eligible).toEqual(['1001','1002']);
  expect((await f.service.readiness(f.admin)).coverage).toContain('unverified');
 });
 it('records payment/status changes and idempotent resends without changing invoice-date sales basis',async()=>{
  const f=await setup();await f.run();
  Object.assign(f.data.invoices.get('1004')!,{status:'paid',payment_made:'200',balance:'0',last_modified_time:'2026-11-16T19:00:00Z'});
  await f.run('rescan');
  const snapshot=f.read(db=>JSON.parse(String(db.prepare("SELECT snapshot FROM reporting_operational_invoices WHERE invoice_id='1004'").get()!.snapshot)));
  expect(snapshot).toMatchObject({total:'200',invoiceDate:'2026-10-10',paymentMade:'200',balance:'0',status:'paid'});
  const before=f.read(db=>db.prepare("SELECT revision FROM reporting_operational_invoices WHERE invoice_id='1004'").get()!.revision);
  await f.run('rescan');
  expect(f.read(db=>db.prepare("SELECT revision FROM reporting_operational_invoices WHERE invoice_id='1004'").get()!.revision)).toBe(before);
 });
});


it('records missing current costs for administrator review and clears resolved mapping exceptions on unchanged invoices',async()=>{
 const f=await setup();f.data.invoices.get('1019')!.salesperson_id='999';await f.run();
 expect(f.read(db=>Number(db.prepare("SELECT COUNT(*) AS count FROM reporting_operational_exceptions WHERE category='missing-cost'").get()!.count))).toBe(24);
 const north=f.people.find(person=>person.name==='North representative')!;
 f.identity.tenant.setMapping(f.admin,{userId:north.id,salespersonId:'999',verificationReference:'independent-synthetic-999',expectedRevision:1});
 await f.run('rescan');
 expect(f.read(db=>db.prepare("SELECT 1 FROM reporting_operational_exceptions WHERE invoice_id='1019' AND category='unmapped-salesperson'").get())).toBeUndefined();
 expect(f.read(db=>db.prepare("SELECT verification,employee_id FROM reporting_operational_attribution WHERE invoice_id='1019'").get())).toMatchObject({verification:'approved-current-mapping',employee_id:north.id});
});
it('clears absent-source warnings when a previously missing unchanged invoice is observed again',async()=>{
 const f=await setup();await f.run();const original=f.data.invoices.get('1001')!;
 f.data.invoices.delete('1001');await f.run('rescan');
 expect(f.read(db=>db.prepare("SELECT 1 FROM reporting_operational_exceptions WHERE invoice_id='1001' AND category='source-not-observed'").get())).toBeDefined();
 f.data.invoices.set('1001',original);await f.run('rescan');
 expect(f.read(db=>db.prepare("SELECT 1 FROM reporting_operational_exceptions WHERE invoice_id='1001' AND category='source-not-observed'").get())).toBeUndefined();
});

describe('Verified filtered discovery pages',()=>{
 it('advances over a nonempty out-of-range page and retains later eligible invoices without reading older details',async()=>{
  const f=await setup({plan:{expectedEligibleInvoices:null,populationEvidenceReference:null}});
  const eligible=f.data.invoices.get('1001')!,old={...eligible,invoice_id:'9991',date:'2026-09-30'};
  f.data.setFailure(url=>url.pathname.endsWith('/invoices')?Response.json({code:0,
   invoices:Number(url.searchParams.get('page'))===1?[old]:[eligible],
   page_context:{page:Number(url.searchParams.get('page')),has_more_page:Number(url.searchParams.get('page'))===1}}):undefined);
  expect(await f.run()).toMatchObject({outcome:'complete'});
  expect(f.read(db=>db.prepare('SELECT initial_done,next_page FROM reporting_sync_state').get())).toMatchObject({initial_done:1,next_page:3});
  const rows=f.read(db=>db.prepare('SELECT invoice_id FROM reporting_operational_invoices').all());
  expect(rows.map(row=>row.invoice_id)).toEqual(['1001']);
  expect(f.calls.some(req=>new URL(req.url).pathname.endsWith('/invoices/9991'))).toBe(false);
  expect(f.read(db=>db.prepare('SELECT coverage FROM reporting_import_runs').get()!.coverage)).toBe('source-order-unverified');
 });
 it('continues rejecting a genuinely empty upstream page that claims more data',async()=>{
  const f=await setup();f.data.setFailure(url=>url.pathname.endsWith('/invoices')?Response.json({code:0,invoices:[],
   page_context:{page:Number(url.searchParams.get('page')),has_more_page:true}}):undefined);
  expect(await f.run()).toMatchObject({outcome:'failed'});
  expect(f.read(db=>db.prepare('SELECT next_page,last_error FROM reporting_sync_state').get())).toMatchObject({next_page:1,last_error:'invalid-response'});
  expect(f.read(db=>db.prepare('SELECT COUNT(*) AS n FROM reporting_operational_invoices').get()!.n)).toBe(0);
 });
});
