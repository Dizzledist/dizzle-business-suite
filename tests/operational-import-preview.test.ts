import {afterEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {importFixture} from './fixtures/operational-import';
import reference from './fixtures/management-engine-reference.json';
import {previewOperationalImport} from '../server/sales-crm/reporting/import-preview';
import {comparisonFromOperational,reconcileOperationalSnapshots,type OperationalComparison} from '../server/sales-crm/reporting/import-reconciliation';
import {managementEligible,operationalView,summarizeOperational} from '../server/sales-crm/reporting/management-operational';
import {importPlanSchema,importPlanDigest,loadImportPolicy} from '../server/sales-crm/auth/import-policy';
import {openLiveImportStore} from '../server/sales-crm/reporting/import-store';
import {saveSalesperson,upsertInvoice} from '../server/sales-crm/reporting/database';
import {invoiceDetail,mirrorInvoice} from '../server/sales-crm/zoho/invoice';
vi.setConfig({testTimeout:20000});
const fixtures:Awaited<ReturnType<typeof importFixture>>[]=[];
async function setup(){vi.stubEnv('NODE_ENV','test');const f=await importFixture();fixtures.push(f);return f;}
afterEach(()=>{for(const f of fixtures.splice(0))f.close();vi.unstubAllEnvs();});
describe('Read-only synthetic import preview',()=>{
 it('uses the independent Management fixture for qualifying IDs, current totals, costs, margins and exclusions',async()=>{
  const f=await setup(),result=f.service.dryRun(f.admin),expected=reference.phases[0].filters.all;
  expect(result).toMatchObject({writes:0,providerRequests:0,count:expected.count,duplicateCount:0,missingCost:2});
  expect(result.eligible).toEqual(expected.ids);expect(result.excluded.map(r=>r.id).sort()).toEqual(['1005','1006','1007','1025']);
  expect(result.operations.find(r=>r.id==='1007')!.action).toBe('skip');
  for(const row of expected.summaries){
   const actual=result.summaries.find(r=>r.currency===row.currency)!;
   for(const key of ['sales','cost','profit','margin'] as const)expect(actual[key]).toBeCloseTo(row[key],9);
  }
  expect(f.calls).toHaveLength(0);expect(f.tokenLoads).toBe(0);
  const scenario=f.scenario();scenario.invoices=[{...scenario.invoices[0],invoiceDate:'2026-10-32'}];
  expect(previewOperationalImport(f.identity,f.admin,scenario,f.now()).count).toBe(0);
 });
 it('runs with identity query_only enforced, leaves file bytes unchanged and creates no reporting database',async()=>{
  const f=await setup(),raw=(f.identity as unknown as {db:DatabaseSync}).db;
  raw.exec('PRAGMA query_only=ON');const before=readFileSync(f.identityPath);
  expect(f.service.dryRun(f.admin).writes).toBe(0);expect(readFileSync(f.identityPath)).toEqual(before);
  const packet=f.service.approvalPacket(f.admin);expect(packet.requiresSeparateApproval).toBe(true);
  expect(f.calls).toHaveLength(0);
 });
 it('reports duplicate, stale and unchanged operations with the saved checkpoint without writing it',async()=>{
  const f=await setup(),scenario=f.scenario(),row=scenario.invoices[0];
  scenario.invoices=[...scenario.invoices,row];
  scenario.existing=new Map([[row.invoiceId,{snapshot:row,modifiedAt:Date.parse(row.sourceModifiedAt!),active:true}]]);
  scenario.checkpoint={nextPage:3,remaining:7,initialDone:false};
  const preview=previewOperationalImport(f.identity,f.admin,scenario,f.now());
  expect(preview.duplicateCount).toBe(1);expect(preview.operations.find(r=>r.id===row.invoiceId)!.action).toBe('unchanged');
  expect(preview.checkpoint).toEqual(scenario.checkpoint);
  scenario.existing=new Map([[row.invoiceId,{snapshot:row,modifiedAt:Date.parse(row.sourceModifiedAt!)+1000,active:true}]]);
  expect(previewOperationalImport(f.identity,f.admin,scenario,f.now()).operations.find(r=>r.id===row.invoiceId)!.action).toBe('stale');
 });
 it('rejects a wrong source/tenant and does not use salesperson names as employee credit',async()=>{
  const f=await setup(),scenario=f.scenario();
  expect(()=>previewOperationalImport(f.identity,f.admin,{...scenario,organizationId:'999' as never},f.now())).toThrow('source');
  expect(()=>previewOperationalImport(f.identity,f.admin,{...scenario,tenantId:'foreign-company'},f.now())).toThrow('source');
  const id=scenario.invoices[0].invoiceId;
  scenario.invoices=scenario.invoices.map(row=>row.invoiceId===id?{...row,sourceSalespersonId:'999',sourceSalespersonName:'North representative'}:row);
  const result=previewOperationalImport(f.identity,f.admin,scenario,f.now());expect(result.unmappedSalespeople).toBe(1);
 });
 it('preserves every original Verified invoice, normalized line and evidence row during current import, edits and exclusions',async()=>{
  const f=await setup(),store=openLiveImportStore(f.identity,{sessionToken:f.admin},f.plan,f.policy);
  const north=f.people.find(p=>p.name==='North representative')!;
  saveSalesperson(store.db,f.plan.tenantId,'501',north.id,north.name);
  const original=mirrorInvoice(f.plan.tenantId,invoiceDetail.parse({invoice:f.data.invoices.get('1008')}).invoice);
  upsertInvoice(store.db,original,{status:'verified',id:'independent-synthetic-first-send',source:'Synthetic original receipt',
   firstEmailAt:original.sourceModifiedAt!,subtotal:original.subtotal,currency:'USD',salespersonId:'501',originalLineRevision:original.sourceModifiedAt!},f.now());
  const frozen=()=>f.read(db=>[db.prepare('SELECT * FROM reporting_invoices').all(),db.prepare('SELECT * FROM reporting_invoice_lines').all(),db.prepare('SELECT * FROM reporting_evidence_reviews').all()]);
  store.db.close();const before=frozen();
  const migration=readFileSync(new URL('../server/sales-crm/reporting/migrations/007-operational-import.sql',import.meta.url),'utf8');
  const migrated=new DatabaseSync(f.path);try{migrated.exec(migration);migrated.exec(migration);}finally{migrated.close();}
  expect(frozen()).toEqual(before);await f.run();f.data.phase(1);await f.run('rescan');expect(frozen()).toEqual(before);
  expect(f.read(db=>JSON.parse(String(db.prepare("SELECT snapshot FROM reporting_operational_invoices WHERE invoice_id='1008'").get()!.snapshot)).total)).toBe('150');
  expect(f.read(db=>db.prepare("SELECT active FROM reporting_operational_invoices WHERE invoice_id='1002'").get()!.active)).toBe(0);
 });
 it('will not adopt the administrator identity database as reporting storage even with a separately signed wrong plan',async()=>{
  const f=await setup(),plan=importPlanSchema.parse({...f.plan,storagePath:f.identityPath});
  const policy=loadImportPolicy({SALES_ZOHO_LIVE_IMPORT_ENABLED:'true',SALES_ZOHO_IMPORT_APPROVED_DIGEST:importPlanDigest(plan),
   SALES_ZOHO_IMPORT_APPROVAL_REFERENCE:plan.approvalReference});
  const before=readFileSync(f.identityPath);
  expect(()=>openLiveImportStore(f.identity,{sessionToken:f.admin},plan,policy)).toThrow('reclassified');
  expect(readFileSync(f.identityPath)).toEqual(before);
 });
});
describe('Explicit operational reconciliation reasons',()=>{
 function comparison():OperationalComparison{
  const phase=reference.phases[0];
  return {source:'synthetic',organizationId:'821729823',from:'2026-10-01',through:'2026-11-16',payment:'all',
   salespersonScope:'all-approved',coverage:'complete',capturedAt:'2026-11-16T20:00:00Z',summaries:phase.filters.all.summaries,
   rows:phase.rows.map(row=>({id:row.id,date:row.date,currency:row.currency,total:String(row.sales),status:row.status,salespersonId:'501',
    cost:row.cost,lines:row.lines,stale:false}))};
 }
 it('compares equivalent independent reference snapshots without forcing differences away',()=>{
  const baseline=comparison();expect(reconcileOperationalSnapshots(structuredClone(baseline),baseline)).toMatchObject({status:'matched',missingInvoiceCount:0,extraInvoiceCount:0});
  const actual=structuredClone(baseline);actual.rows=actual.rows.filter(row=>row.id!=='1001');
  actual.rows.push({...actual.rows[0],id:'9999',total:'5'});actual.summaries=undefined;
  const row=actual.rows.find(r=>r.id==='1008')!;row.total='500';row.cost=999;row.status='paid';row.lines=[];row.salespersonId=null;row.stale=true;actual.coverage='incomplete';
  const result=reconcileOperationalSnapshots(actual,baseline);
  expect(result).toMatchObject({status:'differences',missingInvoiceCount:1,extraInvoiceCount:1,incompleteCoverage:true});
  expect(result.findings.find(r=>r.id==='1008')!.reasons).toEqual(expect.arrayContaining(['status-difference','current-total-difference','current-cost-difference','product-line-difference','salesperson-id-difference','stale-source','unmapped-or-missing-salesperson']));
  expect(result.profitability.some(r=>r.profitDifference!==0)).toBe(true);
  expect(result.revenueDifferences.some(r=>r.amount!=='0.00')).toBe(true);
 });
 it('rejects different populations/date/status/currency selection and ambiguous duplicates',()=>{
  const a=comparison();
  for(const delta of [{through:'2026-10-31'},{payment:'open' as const},{salespersonScope:'another-team'},{organizationId:'999' as never}])
   expect(()=>reconcileOperationalSnapshots({...a,...delta},a)).toThrow('populations');
  expect(()=>reconcileOperationalSnapshots({...a,rows:[...a.rows,a.rows[0]]},a)).toThrow('duplicate');
 });
 it('reports an incomplete source even when all current figures match',()=>{
  const a=comparison();expect(reconcileOperationalSnapshots({...a,coverage:'incomplete'},a)).toMatchObject({status:'incomplete',incompleteCoverage:true});
 });
});


describe('Default demo preview stays read-only',()=>{
 it('uses query_only on both existing identity and reporting databases',async()=>{
  const f=await setup();
  const {createSyntheticReporting}=await import('../server/sales-crm/reporting/demo');
  const {demoImportScenario}=await import('../server/sales-crm/reporting/import-preview');
  const reporting=await createSyntheticReporting({path:':memory:',now:f.now});
  try{
   reporting.db.exec('PRAGMA query_only=ON');(f.identity as unknown as {db:DatabaseSync}).db.exec('PRAGMA query_only=ON');
   const before=reporting.db.prepare('SELECT total_changes() AS count').get()!.count;
   const result=previewOperationalImport(f.identity,f.admin,demoImportScenario(reporting),f.now());
   expect(result.count).toBeGreaterThan(0);expect(result.writes).toBe(0);
   expect(reporting.db.prepare('SELECT total_changes() AS count').get()!.count).toBe(before);
   expect(f.calls).toHaveLength(0);
  }finally{reporting.db.close();}
 });
});


it('projects actual Suite views against independently generated pinned Management rows for every status filter',async()=>{
 const f=await setup(),scenario=f.scenario();
 for(const payment of ['all','open','closed'] as const){
  const pinned=reference.phases[0].filters[payment],wanted=new Set(pinned.ids);
  const views=scenario.invoices.filter(row=>managementEligible(row,f.plan.through)).map(row=>{
   const catalog=scenario.catalog(row.currency);
   const lines=row.lineItems?.map(line=>({...line,sku:line.sku||(line.productId?catalog.skuByItemId?.get(line.productId):null)||null}))??null;
   return operationalView(row,lines,catalog);
  }).filter(row=>payment==='all'||(payment==='closed'?row.statusBucket==='paid':row.statusBucket==='open'));
  const metadata={source:'synthetic' as const,organizationId:'821729823' as const,from:'2026-10-01',through:f.plan.through,
   payment,salespersonScope:'all-approved',coverage:'complete' as const,capturedAt:'2026-11-16T20:00:00Z'};
  const actual=comparisonFromOperational({invoices:views,summaries:summarizeOperational(views).summaries},metadata);
  const referenceSnapshot:OperationalComparison={...metadata,summaries:pinned.summaries,rows:reference.phases[0].rows.filter(row=>wanted.has(row.id)).map(row=>({
   id:row.id,date:row.date,currency:row.currency,total:String(row.sales),status:row.status,
   salespersonId:scenario.invoices.find(invoice=>invoice.invoiceId===row.id)!.sourceSalespersonId,
   cost:row.cost,lines:row.lines,stale:false
  }))};
  const result=reconcileOperationalSnapshots(actual,referenceSnapshot);
  expect(result.findings).toEqual([]);expect(result.status).toBe('matched');
  expect(result.matchingInvoiceCount).toBe(pinned.count);
 }
 expect(f.calls).toHaveLength(0);
});
