import {beforeAll,afterAll,describe,it,expect,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import reference from './fixtures/management-engine-reference.json';
import {engineInput,syntheticEngineResponses,writeEngineCatalog} from './fixtures/management-engine';
import {tenantAuthorizationFixture,fixtureTenant} from './fixtures/tenant-authorization';
import {ManagementInvoiceSync} from '../server/sales-crm/reporting/management-sync';
import {readManagementOperational} from '../server/sales-crm/reporting/management-store';
import {openSyntheticFinancialStore,stageSyntheticInvoice} from '../server/sales-crm/reporting/authorized-source';
import {saveSalesperson} from '../server/sales-crm/reporting/database';
import {invoiceDetail,mirrorInvoice} from '../server/sales-crm/zoho/invoice';
import {managementInvoiceLineName} from '../shared/management-invoice-line';
import {managementSales} from '../server/sales-crm/reporting/management-operational';
import type {OperationalResult} from '../shared/management-engine';

describe('Independent Management engine parity at pinned source',()=>{
 let f:Awaited<ReturnType<typeof tenantAuthorizationFixture>>,store:ReturnType<typeof openSyntheticFinancialStore>;
 const actual:Record<string,OperationalResult>[]=[];
 let frozenBefore:unknown[],frozenAfter:unknown[],requests:Request[];
 beforeAll(async()=>{
  vi.stubEnv('NODE_ENV','test');f=await tenantAuthorizationFixture({now:()=>Date.parse(engineInput.now)});f.approve();
  store=openSyntheticFinancialStore(':memory:',f.source);const data=syntheticEngineResponses();requests=data.requests;
  const north=f.people.find(p=>p.name==='North representative')!;
  saveSalesperson(store.db,fixtureTenant,'501',north.id,north.name);
  const source=mirrorInvoice(fixtureTenant,invoiceDetail.parse({invoice:data.invoices.get('1008')}).invoice);
  stageSyntheticInvoice(store,source,{status:'verified',firstEmailAt:source.sourceModifiedAt!,source:'Independent synthetic receipt',
   id:'synthetic-original-1008',subtotal:source.subtotal,currency:'USD',salespersonId:'501',originalLineRevision:source.sourceModifiedAt!},'821729823',Date.parse(engineInput.now));
  const frozen=()=>[store.db.prepare('SELECT * FROM reporting_invoices').all(),store.db.prepare('SELECT * FROM reporting_invoice_lines').all(),
   store.db.prepare('SELECT original_snapshot,recognized_line_revision FROM reporting_invoices').all(),store.db.prepare('SELECT * FROM reporting_evidence_reviews').all()];
  frozenBefore=frozen();
  for(let index=0;index<engineInput.phases.length;index++){
   data.phase(index);writeEngineCatalog(f.identity,{sessionToken:f.admin},store,data.catalog);
   if(index<2){
    const sync=new ManagementInvoiceSync(f.identity,{sessionToken:f.admin},store,data.source(),()=>Date.parse(engineInput.now));
    expect(await sync.run({mode:'scan',maxRecords:100,maxPages:5,maxRequests:150})).toMatchObject({outcome:'complete',liveAccess:false});
   }
   actual.push(Object.fromEntries(['all','open','closed'].map(payment=>[payment,readManagementOperational(f.identity,{sessionToken:f.admin},store,
    {start:engineInput.start,end:engineInput.end,payment},Date.parse(engineInput.now))])));
  }
  frozenAfter=frozen();
 },30000);
 afterAll(()=>{store?.db.close();f?.identity.close();vi.unstubAllEnvs();});
 it.each(reference.invoiceSalesCases)('preserves pinned final-total validation: $input',({input,valid,value})=>{
  if(valid)expect(managementSales(input)).toBe(value);else expect(()=>managementSales(input)).toThrow('valid final total');
 });
 it('pins independent source and input digests',()=>{
  expect(reference.revision).toBe('f8da43c294545cd3f04bcc063fc9c84ad64223c3');
  expect(reference.inputDigest).toBe(createHash('sha256').update(readFileSync(new URL('./fixtures/management-engine-input.json',import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex'));
  expect(Object.keys(reference.sourceDigests)).toEqual(expect.arrayContaining(['lib/sync.ts','lib/costs.ts','app/ui.tsx','lib/invoice-filters.ts']));
  expect(reference.scenarioCount).toBe(28);
 });
 it.each(engineInput.cases)('matches actual reference invoice behavior: $label',({id})=>{
  for(let phase=0;phase<reference.phases.length;phase++){
   const expected=reference.phases[phase].rows.find(row=>row.id===id),row=actual[phase].all.invoices.find(row=>row.id===id);
   if(!expected){expect(row).toBeUndefined();continue;}
   expect(row).toBeDefined();expect(Number(row!.amount)).toBe(expected.sales);
   expect(row).toMatchObject({date:expected.date,currency:expected.currency,status:expected.status,cost:expected.cost,profit:expected.profit});
   if(expected.margin===null)expect(row!.margin).toBeNull();else expect(row!.margin).toBeCloseTo(expected.margin,10);
   expect(row!.lines!.map(line=>({sku:line.sku??'',quantity:Number(line.quantity),itemId:line.productId??undefined,
    name:managementInvoiceLineName(line.name,line.description),description:line.description??'',unit:line.unit??'',
    reference:row!.number+':'+line.lineId}))).toEqual(expected.lines);
  }
 });
 it.each(reference.phases.flatMap((phase,index)=>['all','open','closed'].map(payment=>({phase:phase.name,index,payment}))))
  ('matches counts, status buckets, sales, costs, profit and weighted margin: $phase / $payment',({index,payment})=>{
   const expected=reference.phases[index].filters[payment as 'all'],value=actual[index][payment];
   expect(value.invoices.map(i=>i.id).sort()).toEqual(expected.ids);
   expect(value).toMatchObject({count:expected.count,openCount:expected.openCount,closedCount:expected.closedCount,unknownCount:expected.unknownCount,completeness:'complete'});
   for(const summary of expected.summaries){
    const result=value.summaries.find(s=>s.currency===summary.currency)!;
    expect(result).toBeDefined();expect(result).toMatchObject({currency:summary.currency,count:summary.count,matchedCount:summary.matchedCount});
    for(const key of ['sales','knownSales','cost','profit','margin'] as const)expect(result[key]).toBeCloseTo(summary[key],9);
   }
  });
 it('matches invoice-date buckets without substituting send/creation/modification dates',()=>{
  for(let phase=0;phase<reference.phases.length;phase++)expect(actual[phase].all.buckets).toEqual(reference.phases[phase].buckets);
 });
 it('preserves structured component amounts and actual partial balance separately from broad Open status',()=>{
  expect(actual[0].all.invoices.find(i=>i.id==='1010')).toMatchObject({subtotal:'100',amount:'123',shipping:'5',tax:'8',adjustment:'10'});
  expect(actual[0].all.invoices.find(i=>i.id==='1011')).toMatchObject({discount:'20',amount:'100'});
  expect(actual[0].all.invoices.find(i=>i.id==='1004')).toMatchObject({statusBucket:'open',amount:'200',balance:'50',paymentMade:'150'});
  expect(actual[0].all.invoices.find(i=>i.id==='1028')!.lines![0].sku).toBeNull();
 });
 it('keeps every Verified row, frozen line, recognition and evidence byte-for-byte unchanged through edits/voids/reassignment',()=>{
  expect(frozenAfter).toEqual(frozenBefore);
  expect(actual[1].all.invoices.find(i=>i.id==='1008')).toMatchObject({amount:'150',salespersonId:'501'});
  expect(actual[1].all.invoices.find(i=>i.id==='1019')!.salespersonId).toBe('502');
  expect(store.db.prepare("SELECT COUNT(*) AS count FROM reporting_operational_history WHERE invoice_id='1008'").get()!.count).toBe(2);
 });
 it('revalues current-cost profitability without mutating invoice history or making another provider request',()=>{
  const first=actual[1].all.invoices.find(i=>i.id==='1001')!,last=actual[2].all.invoices.find(i=>i.id==='1001')!;
  expect(first.cost).toBe(2);expect(last.cost).toBe(5);expect(first.amount).toBe(last.amount);
  expect(requests.every(r=>r.method==='GET')).toBe(true);
  expect(requests.some(r=>/comments|payments|contacts|pdf/.test(r.url))).toBe(false);
  expect(actual[2].all.commissionEligible).toBe(false);
 });
});
