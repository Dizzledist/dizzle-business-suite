import {afterEach,describe,expect,it,vi} from 'vitest';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openSyntheticFinancialStore,querySyntheticFinancial} from '../server/sales-crm/reporting/authorized-source';
import {ManagementInvoiceSync,createSyntheticManagementReader} from '../server/sales-crm/reporting/management-sync';
import {readManagementOperational,saveSyntheticManagementCatalog,setOperationalPause,saveOperationalSnapshot} from '../server/sales-crm/reporting/management-store';
import {openReportingDatabase} from '../server/sales-crm/reporting/database';
import {liveFinancialCapabilities} from '../server/sales-crm/auth/tenant-authorization';
import {financialCapabilities} from '../shared/tenant-authorization';
import {invoiceDetail,mirrorInvoice} from '../server/sales-crm/zoho/invoice';
import {managementStatus} from '../server/sales-crm/reporting/management-operational';
import {tenantAuthorizationFixture,fixtureTenant} from './fixtures/tenant-authorization';
import {engineInput,syntheticEngineResponses,writeEngineCatalog} from './fixtures/management-engine';

const close:(()=>void)[]=[],folders:string[]=[];
afterEach(()=>{for(const action of close.splice(0).reverse())action();for(const folder of folders.splice(0))rmSync(folder,{recursive:true,force:true});vi.unstubAllEnvs();});
const limits={mode:'scan',maxRecords:100,maxPages:5,maxRequests:100} as const;
async function setup(options:Parameters<typeof tenantAuthorizationFixture>[0]={}){
 vi.stubEnv('NODE_ENV','test');const now=options.now??(()=>Date.parse(engineInput.now));
 const f=await tenantAuthorizationFixture({...options,now});close.push(()=>f.identity.close());f.approve();
 const store=openSyntheticFinancialStore(':memory:',f.source);close.push(()=>store.db.close());
 const data=syntheticEngineResponses();writeEngineCatalog(f.identity,{sessionToken:f.admin},store,data.catalog);
 const sync=(credential:unknown={sessionToken:f.admin},source=data.source())=>new ManagementInvoiceSync(f.identity,credential,store,source,now);
 const read=(name='admin',extra={})=>readManagementOperational(f.identity,{sessionToken:f.tokens.get(name)!},store,
  {start:engineInput.start,end:engineInput.end,...extra},now());
 return {...f,store,data,sync,read};
}
describe('Operational synchronization reliability and bounds',()=>{
 it('isolates a non-finite final-total read instead of storing an invalid operational estimate',async()=>{
  const f=await setup();f.data.invoices.get('1001')!.total='1'.repeat(400);
  expect((await f.sync().run(limits)).outcome).toBe('failed');
  expect(f.store.db.prepare("SELECT error_category FROM reporting_sync_queue WHERE invoice_id='1001'").get()!.error_category).toBe('invalid-response');
  expect(f.read().invoices.some(i=>i.id==='1001')).toBe(false);
 });
 it('preserves available component amounts when line details are absent without inventing a zero cost',async()=>{
  const f=await setup();delete f.data.invoices.get('1010')!.line_items;
  await f.sync().run(limits);
  expect(f.read().invoices.find(i=>i.id==='1010')).toMatchObject({amount:'123',shipping:'5',tax:'8',adjustment:'10',cost:null,profit:null,lines:null});
 });
 it('renews its existing durable lease before each bounded SKU request during a long invoice read',async()=>{
  let at=Date.parse(engineInput.now);const f=await setup({now:()=>at});
  const invoice=f.data.invoices.get('1001')!;
  invoice.line_items=Array.from({length:10},(_,index)=>({line_item_id:String(10011+index),item_id:String(9900+index),sku:'',
   name:'Synthetic slow item',quantity:'1',rate:'10',item_total:'10'}));
  f.data.invoices.clear();f.data.invoices.set('1001',invoice);
  f.data.setBeforeRead(async()=>{at+=20000;});
  expect((await f.sync().run(limits)).outcome).toBe('complete');
  expect(f.data.requests).toHaveLength(12);expect(f.read().count).toBe(1);
 });
 it('discovers descending pages, stops at October and skips unchanged detail reads on a later scan',async()=>{
  const f=await setup();expect((await f.sync().run(limits)).outcome).toBe('complete');
  const first=f.data.requests.length;expect((await f.sync().run(limits)).outcome).toBe('complete');
  const later=f.data.requests.slice(first);
  expect(later).toHaveLength(2);expect(later.every(r=>new URL(r.url).pathname.endsWith('/invoices'))).toBe(true);
  expect(later.every(r=>new URL(r.url).searchParams.get('sort_column')==='date'&&new URL(r.url).searchParams.get('sort_order')==='D')).toBe(true);
  expect(f.data.requests.some(r=>new URL(r.url).pathname.endsWith('/1007'))).toBe(false);
  expect(f.read().completeness).toBe('complete');
 });
 it('accounts for physical GET attempts including retries and resumes after a strict one-request budget',async()=>{
  const f=await setup();const first=await f.sync().run({...limits,maxRequests:1});
  expect(first).toMatchObject({outcome:'partial',requests:1});expect(f.read().count).toBe(0);
  expect(f.store.db.prepare('SELECT SUM(attempts) AS attempts FROM reporting_sync_queue').get()!.attempts).toBe(0);
  const next=await f.sync().run(limits);expect(next.outcome).toBe('complete');expect(f.read().count).toBeGreaterThan(20);
 });
 it('resumes a partial durable queue after process-style replacement without losing records',async()=>{
  const f=await setup();const first=await f.sync().run({...limits,maxRecords:2,maxPages:1});
  expect(first.outcome).toBe('partial');expect(f.read().completeness).toBe('incomplete');
  expect(f.store.db.prepare('SELECT next_page FROM reporting_sync_state').get()!.next_page).toBe(2);
  expect((await f.sync().run(limits)).outcome).toBe('complete');
  expect(f.store.db.prepare('SELECT COUNT(*) AS count FROM reporting_sync_queue').get()!.count).toBe(0);
  expect(f.read().completeness).toBe('complete');
 });
 it('retains failed jobs with sanitized retry state and supports an explicit retry',async()=>{
  let at=Date.parse(engineInput.now);const f=await setup({now:()=>at});
  f.data.setFailure(url=>url.pathname.endsWith('/1012')?new Response(null,{status:503}):undefined);
  expect((await f.sync().run(limits)).outcome).toBe('failed');
  expect(f.store.db.prepare("SELECT attempts,error_category FROM reporting_sync_queue WHERE invoice_id='1012'").get()).toMatchObject({attempts:1,error_category:'unavailable'});
  expect(f.read().completeness).toBe('incomplete');
  f.data.setFailure(undefined);at+=1500;
  const retry=f.sync();retry.retryFailed(['1012']);expect((await retry.run({...limits,mode:'changes'})).outcome).toBe('complete');
  expect(f.read().invoices.some(i=>i.id==='1012')).toBe(true);
 });
 it('handles rate limits through the existing bounded reader and charges each retry',async()=>{
  const f=await setup();let once=true;const waits:number[]=[];
  f.data.setFailure(url=>{if(once&&url.pathname.endsWith('/invoices')){once=false;return new Response(null,{status:429,headers:{'Retry-After':'1'}});}});
  const result=await f.sync(undefined,f.data.source({maxRetries:1,wait:async ms=>{waits.push(ms);}})).run(limits);
  expect(result.outcome).toBe('complete');expect(waits).toEqual([1000]);expect(result.requests).toBe(f.data.requests.length);
 });
 it('retains previous observations and reports incomplete coverage when the listing omits a previously seen row',async()=>{
  const f=await setup();await f.sync().run(limits);f.data.invoices.delete('1001');
  await f.sync().run(limits);expect(f.read().invoices.some(i=>i.id==='1001')).toBe(true);
  expect(f.read().completeness).toBe('incomplete');
 });
 it('keeps a current record after an older detail and exposes an exception rather than overwriting it',async()=>{
  const f=await setup();await f.sync().run(limits);
  const old=f.data.invoices.get('1001')!;old.total='1';old.last_modified_time='2026-10-01T20:00:00Z';
  const changed=f.sync();changed.enqueueChanges(['1001']);await changed.run({...limits,mode:'changes'});
  expect(f.read().invoices.find(i=>i.id==='1001')!.amount).toBe('120');expect(f.read().exceptions).toBeGreaterThan(0);expect(f.read().completeness).toBe('incomplete');
 });
 it('makes duplicate change events idempotent while preserving an append-only revision history',async()=>{
  const f=await setup();await f.sync().run(limits);
  const count=f.store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_history').get()!.count;
  const changed=f.sync();changed.enqueueChanges(['1020','1020']);await changed.run({...limits,mode:'changes'});
  expect(f.store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_history').get()!.count).toBe(count);
  expect(()=>f.store.db.prepare("DELETE FROM reporting_operational_history WHERE invoice_id='1020'").run()).toThrow('append-only');
 });
 it('blocks overlapping workers and preserves the first lease',async()=>{
  const f=await setup();let release=()=>{},arrived=()=>{};
  const arrivedPromise=new Promise<void>(r=>{arrived=r;}),pending=new Promise<void>(r=>{release=r;});
  let first=true;f.data.setBeforeRead(async()=>{if(first){first=false;arrived();await pending;}});
  const started=f.sync().run(limits);await arrivedPromise;
  expect((await f.sync().run(limits)).outcome).toBe('busy');release();
  expect((await started).outcome).toBe('complete');
 });
 it('fences an in-flight worker across pause/resume and never commits its late read',async()=>{
  const f=await setup();let release=()=>{},arrived=()=>{};
  const arrivedPromise=new Promise<void>(r=>{arrived=r;}),pending=new Promise<void>(r=>{release=r;});
  let first=true;f.data.setBeforeRead(async()=>{if(first){first=false;arrived();await pending;}});
  const started=f.sync().run(limits);const rejected=expect(started).rejects.toThrow('replaced or paused');await arrivedPromise;
  setOperationalPause(f.identity,{sessionToken:f.admin},f.store,true);
  expect(()=>f.sync()).toThrow('paused');
  setOperationalPause(f.identity,{sessionToken:f.admin},f.store,false);release();await rejected;
  expect(f.read().count).toBe(0);expect((await f.sync().run(limits)).outcome).toBe('complete');
 });
 it('rejects bad source ordering rather than claiming cutoff coverage',async()=>{
  const f=await setup();f.data.setFailure(url=>url.pathname.endsWith('/invoices')?Response.json({code:0,
   invoices:[f.data.invoices.get('1007'),f.data.invoices.get('1001')],page_context:{page:1,has_more_page:false}}):undefined);
  const result=await f.sync().run(limits);
  // An early cutoff is only safe when the entire returned page honors descending order.
  expect(result.outcome).toBe('failed');expect(f.read().completeness).toBe('incomplete');
 });
});
describe('Employee, tenant, worker and cost isolation',()=>{
 it('rejects a foreign invoice before an operational snapshot can be persisted',async()=>{
  const f=await setup(),invoice=mirrorInvoice('foreign-company',invoiceDetail.parse({invoice:f.data.invoices.get('1001')}).invoice);
  expect(()=>saveOperationalSnapshot(f.store,'1001',invoice,invoice.lineItems,null,false,Date.parse(engineInput.now),1)).toThrow('organization mismatch');
  expect(f.store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices').get()!.count).toBe(0);
 });
 it('retains a newer exclusion timestamp and refuses stale detail reactivation',async()=>{
  const f=await setup();await f.sync().run(limits);
  f.data.invoices.get('1001')!.status='void';f.data.invoices.get('1001')!.last_modified_time='2026-11-16T19:00:00Z';
  await f.sync().run(limits);
  expect(f.store.db.prepare("SELECT active,source_modified_at FROM reporting_operational_invoices WHERE invoice_id='1001'").get()).toMatchObject({active:0,source_modified_at:Date.parse('2026-11-16T19:00:00Z')});
  f.data.invoices.get('1001')!.status='sent';f.data.invoices.get('1001')!.last_modified_time='2026-11-15T19:00:00Z';
  const old=f.sync();old.enqueueChanges(['1001']);await old.run({...limits,mode:'changes'});
  expect(f.read().invoices.some(i=>i.id==='1001')).toBe(false);expect(f.read().completeness).toBe('incomplete');
 });
 it('uses current stable ID/team scopes and reassigns only Operational visibility',async()=>{
  const f=await setup();await f.sync().run(limits);
  expect(f.read('South representative').invoices).toEqual([]);
  f.data.phase(1);await f.sync().run(limits);
  expect(f.read('South representative').invoices.map(i=>i.id)).toEqual(['1019']);
  expect(f.read('North representative').invoices.some(i=>i.id==='1019')).toBe(false);
  expect(f.read('North manager').invoices.some(i=>i.id==='1019')).toBe(false);
  expect(f.read().invoices.some(i=>i.id==='1019')).toBe(true);
 });
 it.each(['dashboard','invoices','detail','products','pdf','payments','search','export'] as const)('enforces scoped SQL for %s',async capability=>{
  const f=await setup();f.data.invoices.get('1019')!.salesperson_id='502';await f.sync().run(limits);
  expect(()=>f.read('North representative',{capability,invoiceId:'1019'})).toThrow('not found');
  expect(f.read('South representative',{capability,invoiceId:'1019'}).count).toBe(1);
 });
 it('does not expose company-wide exception counts to a different representative',async()=>{
  const f=await setup();f.data.invoices.get('1019')!.salesperson_id='502';await f.sync().run(limits);
  expect(f.read('North representative').exceptions).toBeGreaterThan(0);expect(f.read('South representative').exceptions).toBe(0);
 });
 it('rejects an unbranded or live reader and every live capability remains disabled',async()=>{
  const f=await setup();
  expect(()=>new ManagementInvoiceSync(f.identity,{sessionToken:f.admin},f.store,{} as never)).toThrow('synthetic');
  for(const capability of financialCapabilities)expect(liveFinancialCapabilities[capability]).toBe(false);
  expect(()=>openSyntheticFinancialStore(':memory:',{...f.source,kind:'live'})).toThrow();
  vi.stubEnv('NODE_ENV','development');expect(()=>createSyntheticManagementReader(f.data.transport)).toThrow('test mode');
 });
 it('allows a narrow authorized worker and rejects revoked binding access before another request',async()=>{
  const f=await setup(),token=f.identity.tenant.issueSyntheticWorkload(f.admin,60000);
  const sync=f.sync({workloadToken:token});expect((await sync.run(limits)).outcome).toBe('complete');
  const used=f.data.requests.length;
  f.identity.changeZohoBinding(f.admin,{action:'revoke',expectedRevision:1,approvalReference:'synthetic-owner-review'});
  expect(()=>f.sync({workloadToken:token})).toThrow('binding');expect(f.data.requests.length).toBe(used);
 });
 it('rechecks session revocation after a pending GET before recording data',async()=>{
  const f=await setup();let release=()=>{},arrived=()=>{};
  const arrivedPromise=new Promise<void>(r=>{arrived=r;}),pending=new Promise<void>(r=>{release=r;});
  f.data.setBeforeRead(async()=>{arrived();await pending;});
  const started=f.sync().run(limits);const denied=expect(started).rejects.toThrow('sign-in');await arrivedPromise;
  f.identity.logout(f.admin);release();await denied;
  expect(f.store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices').get()!.count).toBe(0);
 });
 it('rejects client selectors, missing capabilities and non-admin sync/cost writes',async()=>{
  const f=await setup();
  for(const value of [{tenantId:'foreign-company'},{employeeId:f.people[0].id},{role:'admin'},{source:'live'}])
   expect(()=>f.read('North representative',value)).toThrow();
  expect(()=>f.sync({sessionToken:f.tokens.get('North representative')!})).toThrow('Administrator');
  expect(()=>saveSyntheticManagementCatalog(f.identity,{sessionToken:f.tokens.get('North manager')!},f.store,
   {currency:'USD',expectedRevision:2,reference:'fixture-cost-review',rows:[]})).toThrow('Administrator');
 });
 it('denies ambiguous/stale cost catalogs and keeps currency-specific costs independent',async()=>{
  const f=await setup();
  const input={currency:'USD',expectedRevision:2,reference:'fixture-cost-review',rows:[{kind:'sku',key:'DUP',cost:0},{kind:'sku',key:'DUP',cost:1}]};
  expect(()=>saveSyntheticManagementCatalog(f.identity,{sessionToken:f.admin},f.store,input)).toThrow('Duplicate');
  expect(()=>saveSyntheticManagementCatalog(f.identity,{sessionToken:f.admin},f.store,{...input,expectedRevision:0,rows:[]})).toThrow('changed');
  await f.sync().run(limits);
  expect(f.read().invoices.find(i=>i.id==='1018')).toMatchObject({currency:'CAD',cost:6});
  expect(f.read().invoices.find(i=>i.id==='1024')!.cost).toBe(0);
 });
 it('keeps the previous verified query entry point scoped to the new operational mirror',async()=>{
  const f=await setup();await f.sync().run(limits);
  const report=querySyntheticFinancial(f.identity,{sessionToken:f.tokens.get('North representative')!},f.store,{basis:'operational',capability:'invoices'},Date.parse(engineInput.now));
  expect(Buffer.isBuffer(report)).toBe(false);if(Buffer.isBuffer(report))return;
  expect(report.invoices.every(row=>row.sourceSalespersonId==='501')).toBe(true);
 });
 it('safely reapplies the additive operational migration on a disposable existing reporting store',()=>{
  const folder=mkdtempSync(join(tmpdir(),'management-operational-'));folders.push(folder);const path=join(folder,'reporting.sqlite');
  const db=openReportingDatabase(path);db.exec(readFileSync(new URL('../server/sales-crm/reporting/migrations/006-management-operational.sql',import.meta.url),'utf8'));
  expect(db.prepare('PRAGMA user_version').get()!.user_version).toBe(6);db.close();
  const reopened=openReportingDatabase(path);expect(reopened.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices').get()!.count).toBe(0);reopened.close();
 });
 it.each([[null,'unknown'],['paid','paid'],['cancelled','open'],['draft','open'],['odd-status','open']] as const)('preserves broad reference status %s', (status,expected)=>{
  expect(managementStatus(status)).toBe(expected);
 });
});
