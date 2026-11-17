import type { DatabaseSync } from 'node:sqlite';
import { isAbsolute } from 'node:path';
import { existsSync } from 'node:fs';
import { DatabaseSync as ReadOnlyDatabase } from 'node:sqlite';
import { z } from 'zod';
import { ApiError } from '../../workflow';
import { financialCapabilities, type FinancialSource } from '../../../shared/tenant-authorization';
import type { SalesIdentityStore } from '../auth/store';
import { sourceSchema } from '../auth/tenant-authorization';
import { outsideCheckout } from '../zoho/config';
import type { ZohoInvoice } from '../zoho/invoice';
import { openReportingDatabase, upsertInvoice } from './database';
import { decimalAmount, moneyUnits, type RecognitionEvidence } from './model';
import { reportingCalendar } from './dates';
import { syntheticInvoicePdf } from './invoice-pdf';
import { readManagementOperational } from './management-store';

export interface SyntheticFinancialStore { db:DatabaseSync; source:Readonly<FinancialSource> }
export function openSyntheticFinancialStore(path:string,input:unknown):SyntheticFinancialStore {
 const source=sourceSchema.parse(input);
 if(source.kind!=='synthetic'||source.tenantId==='demo-o1')throw new ApiError(403,'Only isolated non-demo synthetic rehearsal stores are enabled.');
 if(path!==':memory:'&&(!isAbsolute(path)||!outsideCheckout(process.cwd(),path)))throw new ApiError(403,'Use an absolute private staging path outside the checkout.');
 if(path!==':memory:'&&existsSync(path)){
  const prior=new ReadOnlyDatabase(path,{readOnly:true});
  try{
   const hasHeader=prior.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reporting_source_boundary'").get();
   if(!hasHeader&&Number(prior.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get()?.count)>0)
    throw new ApiError(409,'An existing unbound database cannot be reclassified as staging.');
   if(hasHeader){const h=prior.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
    if(!h||h.tenant_id!==source.tenantId||h.source_kind!==source.kind||h.organization_id!==source.organizationId||h.connection_reference!==source.connectionReference)
     throw new ApiError(403,'Financial source store mismatch.');}
  }finally{prior.close();}
 }
 const db=openReportingDatabase(path);
 try{
  const boundary=db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
  if(!boundary){
   if(Number(db.prepare('SELECT COUNT(*) AS count FROM reporting_invoices').get()?.count)!==0)
    throw new ApiError(409,'An existing reporting store cannot be reclassified as staging.');
   db.prepare('INSERT INTO reporting_source_boundary VALUES(1,?,?,?,?)').run(source.tenantId,source.kind,source.organizationId,source.connectionReference);
  }else if(boundary.tenant_id!==source.tenantId||boundary.source_kind!==source.kind||boundary.organization_id!==source.organizationId||
   boundary.connection_reference!==source.connectionReference)throw new ApiError(403,'Financial source store mismatch.');
  return {db,source:Object.freeze(source)};
 }catch(error){db.close();throw error;}
}
export function stageSyntheticInvoice(store:SyntheticFinancialStore,invoice:ZohoInvoice,evidence:RecognitionEvidence,observedOrganizationId:string,now:number){
 if(store.source.kind!=='synthetic'||observedOrganizationId!==store.source.organizationId||invoice.organizationId!==store.source.tenantId)
  throw new ApiError(403,'Synthetic invoice organization mismatch.');
 const header=store.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
 if(header?.tenant_id!==store.source.tenantId||header.source_kind!=='synthetic'||header.organization_id!==observedOrganizationId||
  header.connection_reference!==store.source.connectionReference)throw new ApiError(403,'Financial source store mismatch.');
 upsertInvoice(store.db,invoice,evidence,now);
}
const query=z.object({capability:z.enum(financialCapabilities),basis:z.enum(['operational','verified']),
 invoiceId:z.string().regex(/^[1-9]\d{0,39}$/).optional(),search:z.string().max(100).optional()}).strict();
export function querySyntheticFinancial(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,input:unknown,now:number){
 const request=query.parse(input),permit=identity.tenant.authorize(credentials,store.source,request.capability);
 if(['detail','pdf','payments'].includes(request.capability)&&!request.invoiceId)throw new ApiError(400,'Select an organization-scoped invoice.');
 const header=store.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
 if(header?.tenant_id!==permit.source.tenantId||header.source_kind!==permit.source.kind||
  header.organization_id!==permit.source.organizationId||header.connection_reference!==permit.source.connectionReference)
  throw new ApiError(403,'Financial source store mismatch.');
 if(request.basis==='operational'&&request.capability!=='sync'&&store.db.prepare('SELECT 1 FROM reporting_operational_control WHERE tenant_id=?').get(store.source.tenantId)){
  const report=readManagementOperational(identity,credentials,store,{start:'2026-10-01',end:reportingCalendar('America/Los_Angeles').localDate(now),
   capability:request.capability,...(request.invoiceId?{invoiceId:request.invoiceId}:{}),...(request.search?{search:request.search}:{})},now);
  if(request.capability==='pdf'){const pdf=syntheticInvoicePdf(request.invoiceId!);if(!pdf)throw new ApiError(404,'Synthetic PDF unavailable.');return pdf;}
  return {...report,invoices:report.invoices.map(i=>({...i,sourceSalespersonId:i.salespersonId,creditedEmployeeId:null,
   payments:{paymentMade:i.paymentMade,balance:i.balance}})),capability:request.capability,totals:report.summaries.map(s=>({currency:s.currency,amount:decimalAmount(report.buckets.filter(b=>b.currency===s.currency).reduce((sum,b)=>sum+moneyUnits(b.sales),0n))}))};
 }
 const calendar=reportingCalendar('America/Los_Angeles');
 const cutoff=calendar.startOfDay('2026-10-01'),today=calendar.localDate(now);
 const scope=request.basis==='verified'?'i.credited_user_id':'json_extract(i.current_snapshot,\'$.sourceSalespersonId\')';
 const ids=request.basis==='verified'?permit.employeeIds:permit.salespersonIds;
 const conditions=[
  'i.organization_id=b.tenant_id',"json_extract(i.current_snapshot,'$.organizationId')=i.organization_id","json_extract(i.current_snapshot,'$.invoiceId')=i.invoice_id",'b.tenant_id=?','b.source_kind=?','b.organization_id=?','b.connection_reference=?',
  '(?=1 OR '+scope+' IN (SELECT value FROM json_each(?)))'
 ];
 const args:(string|number)[]=[permit.source.tenantId,permit.source.kind,permit.source.organizationId,
  permit.source.connectionReference,permit.all?1:0,JSON.stringify(ids)];
 if(request.basis==='verified'){
  conditions.push(`i.verification='verified' AND i.send_verification='verified' AND i.amount_verification='verified'
   AND i.review_reason IS NULL AND i.first_email_at>=? AND i.first_email_at<=?`);
  args.push(cutoff,now);
 }else{
  conditions.push(`json_extract(i.current_snapshot,'$.emailed')=1 AND json_extract(i.current_snapshot,'$.status')<>'void'
   AND json_extract(i.current_snapshot,'$.invoiceDate') GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
   AND json_extract(i.current_snapshot,'$.invoiceDate')>=? AND json_extract(i.current_snapshot,'$.invoiceDate')<=?`);
  args.push('2026-10-01',today);
 }
 if(request.invoiceId){conditions.push('i.invoice_id=?');args.push(request.invoiceId);}
 if(request.search){conditions.push('instr(lower(i.invoice_number),lower(?))>0');args.push(request.search);}
 const rows=store.db.prepare(`SELECT i.*,CAST(i.recognized_subtotal AS TEXT) AS original_amount
  FROM reporting_invoices i JOIN reporting_source_boundary b ON b.singleton=1 WHERE `+conditions.join(' AND ')+' ORDER BY i.invoice_id').all(...args);
 if(request.invoiceId&&!rows.length)throw new ApiError(404,'Financial invoice not found.');
 if(request.capability==='pdf'){
  const pdf=syntheticInvoicePdf(String(rows[0].invoice_id));if(!pdf)throw new ApiError(404,'Synthetic PDF unavailable.');return pdf;
 }
 const invoices=rows.map(row=>{
  const current=JSON.parse(String(row.current_snapshot)) as ZohoInvoice;
  return {id:String(row.invoice_id),number:String(row.invoice_number),sourceSalespersonId:current.sourceSalespersonId,
   creditedEmployeeId:row.credited_user_id as string|null,currency:request.basis==='verified'?String(row.currency):current.currency,
   amount:request.basis==='verified'?decimalAmount(BigInt(String(row.original_amount))):current.total,
   lines:request.basis==='verified'?(row.original_snapshot?JSON.parse(String(row.original_snapshot)).lineItems:null):current.lineItems,
   payments:{paymentMade:current.paymentMade??null,balance:current.balance}};
 });
 const totals=new Map<string,bigint>();
 for(const invoice of invoices)totals.set(invoice.currency,(totals.get(invoice.currency)??0n)+moneyUnits(invoice.amount));
 return {source:'synthetic' as const,liveAccess:false as const,basis:request.basis,capability:request.capability,
  commissionEligible:false as const,invoices,count:invoices.length,totals:[...totals].map(([currency,value])=>({currency,amount:decimalAmount(value)}))};
}
