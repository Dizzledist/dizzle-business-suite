import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { validateCustomDates } from '../../../shared/reporting';
import type { OperationalResult } from '../../../shared/management-engine';
import type { SalesIdentityStore } from '../auth/store';
import type { ZohoInvoice } from '../zoho/invoice';
import type { SyntheticFinancialStore } from './authorized-source';
import { transaction } from './database';
import { exactInstant } from './model';
import { managementEligible,managementToday,managementSales,operationalView,summarizeOperational } from './management-operational';
import type { ManagementCostCatalog } from './management-profit';
import { productMatchKey } from './management-profit';
import { ApiError } from '../../workflow';
import {requireLiveImportStore} from './import-store';
export function assertOperationalWriteSource(store:SyntheticFinancialStore){
 if(store.source.kind==='live')requireLiveImportStore(store);else assertOperationalSource(store);
}

export function assertOperationalSource(store:SyntheticFinancialStore){
 const h=store.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get(),s=store.source;
 if(s.kind!=='synthetic'||s.tenantId==='demo-o1'||s.tenantId===s.organizationId||s.organizationId!=='821729823'||!h||h.tenant_id!==s.tenantId||h.source_kind!=='synthetic'||
  h.organization_id!==s.organizationId||h.connection_reference!==s.connectionReference)throw new ApiError(403,'Operational source boundary denied.');
}
function assertOperationalReadSource(store:SyntheticFinancialStore){
 if(store.source.kind==='synthetic'){assertOperationalSource(store);return;}
 const h=store.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get(),s=store.source;
 if(s.tenantId==='demo-o1'||s.organizationId!=='821729823'||h?.source_kind!=='live'||h.tenant_id!==s.tenantId||h.organization_id!==s.organizationId||h.connection_reference!==s.connectionReference)
  throw new ApiError(403,'Operational source boundary denied.');
}
export function loadManagementCatalog(db:DatabaseSync,tenant:string,currency:string):ManagementCostCatalog {
 const rows=db.prepare('SELECT * FROM reporting_operational_costs WHERE tenant_id=? AND currency=?').all(tenant,currency);
 const map=(kind:string)=>new Map(rows.filter(r=>r.kind===kind).map(r=>[String(r.match_key),Number(r.unit_cost)]));
 return {currency,byLine:map('line'),byItem:map('item'),bySku:map('sku'),byName:map('name'),
  skuByItemId:new Map(db.prepare('SELECT item_id,sku FROM reporting_operational_item_skus WHERE tenant_id=?').all(tenant)
   .map(r=>[String(r.item_id),String(r.sku)]))};
}
const catalogInput=z.object({currency:z.string().regex(/^[A-Z]{3}$/),expectedRevision:z.number().int().nonnegative(),
 reference:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/),
 rows:z.array(z.object({kind:z.enum(['line','item','sku','name']),key:z.string().min(1).max(4000),
  cost:z.number().finite().min(0).max(1e12),sku:z.string().trim().min(1).max(4000).optional()}).strict()).max(5000)}).strict();
export function saveSyntheticManagementCatalog(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,input:unknown){
 assertOperationalSource(store);identity.tenant.authorize(credentials,store.source,'reconciliation');
 const next=catalogInput.parse(input),tenant=store.source.tenantId;
 const keys=new Set<string>();
 for(const row of next.rows){
  if(keys.has(row.kind+'\0'+row.key))throw new ApiError(409,'Duplicate cost identity.');keys.add(row.kind+'\0'+row.key);
  if(row.kind==='item'&&!/^[1-9]\d{0,39}$/.test(row.key))throw new ApiError(400,'Invalid item cost identity.');
  if(row.kind==='line'&&!/^[^:\r\n]{1,150}:[1-9]\d{0,39}$/.test(row.key))throw new ApiError(400,'Invalid line cost identity.');
  if(row.kind==='name'){
   let parts:unknown;try{parts=JSON.parse(row.key);}catch{throw new ApiError(400,'Invalid normalized product key.');}
   if(!Array.isArray(parts)||parts.length!==3||parts.some(p=>typeof p!=='string')||productMatchKey(parts[0],parts[1],parts[2])!==row.key)
    throw new ApiError(400,'Invalid normalized product key.');
  }
 }
 return transaction(store.db,()=>{
  store.db.prepare('INSERT OR IGNORE INTO reporting_operational_control(tenant_id) VALUES(?)').run(tenant);
  const state=store.db.prepare('SELECT catalog_revision FROM reporting_operational_control WHERE tenant_id=?').get(tenant)!;
  if(state.catalog_revision!==next.expectedRevision)throw new ApiError(409,'Cost catalog changed.');
  store.db.prepare('DELETE FROM reporting_operational_costs WHERE tenant_id=? AND currency=?').run(tenant,next.currency);
  for(const row of next.rows){
   if(row.kind==='item'&&row.sku){
    const old=store.db.prepare('SELECT sku FROM reporting_operational_item_skus WHERE tenant_id=? AND item_id=?').get(tenant,row.key);
    if(old&&old.sku!==row.sku)throw new ApiError(409,'Conflicting trusted item SKU requires review.');
    store.db.prepare('INSERT OR IGNORE INTO reporting_operational_item_skus VALUES(?,?,?,?)').run(tenant,row.key,row.sku,next.reference);
   }
   store.db.prepare('INSERT INTO reporting_operational_costs VALUES(?,?,?,?,?,?,?)')
    .run(tenant,next.currency,row.kind,row.key,row.cost,row.sku??null,next.reference);
  }
  store.db.prepare('UPDATE reporting_operational_control SET catalog_revision=catalog_revision+1 WHERE tenant_id=?').run(tenant);
  return {revision:next.expectedRevision+1,liveAccess:false};
 });
}

export function operationalSyncStatus(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore){
 assertOperationalSource(store);identity.tenant.authorize(credentials,store.source,'sync');
 const state=store.db.prepare('SELECT status,next_page,initial_done,last_success_at,last_error,retries,records_processed FROM reporting_sync_state WHERE organization_id=?').get(store.source.tenantId);
 const control=store.db.prepare('SELECT paused,catalog_revision,last_scan_started_at,last_scan_completed_at FROM reporting_operational_control WHERE tenant_id=?').get(store.source.tenantId);
 const queue=store.db.prepare('SELECT COUNT(*) AS remaining,SUM(CASE WHEN attempts>=3 THEN 1 ELSE 0 END) AS exhausted FROM reporting_sync_queue WHERE organization_id=?').get(store.source.tenantId);
 return {state:state??null,control:control??null,queue,source:'synthetic',liveAccess:false};
}

export function setOperationalPause(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,paused:boolean){
 assertOperationalSource(store);identity.tenant.authorize(credentials,store.source,'sync');
 transaction(store.db,()=>{
  store.db.prepare('UPDATE reporting_operational_control SET paused=?,execution_revision=execution_revision+1 WHERE tenant_id=?').run(Number(paused),store.source.tenantId);
  if(paused)store.db.prepare("UPDATE reporting_sync_state SET lease=NULL,lease_until=NULL,status=CASE WHEN status='running' THEN 'partial' ELSE status END WHERE organization_id=?").run(store.source.tenantId);
 });
}

export function saveOperationalSnapshot(store:SyntheticFinancialStore,id:string,invoice:ZohoInvoice|null,
 lines:ZohoInvoice['lineItems'],summary:unknown,exclude:boolean,now:number,generation:number){
 assertOperationalWriteSource(store);
 const tenant=store.source.tenantId,prior=store.db.prepare('SELECT * FROM reporting_operational_invoices WHERE tenant_id=? AND invoice_id=?').get(tenant,id);
 if(invoice&&(invoice.organizationId!==tenant||invoice.invoiceId!==id))throw new ApiError(403,'Operational invoice organization mismatch.');
 if(invoice)managementSales(invoice.total);
 const rawModified=summary&&typeof summary==='object'?(summary as {last_modified_time?:unknown}).last_modified_time:null;
 const modified=invoice?exactInstant(invoice.sourceModifiedAt):exactInstant(typeof rawModified==='string'?rawModified:null);
 if(prior&&typeof prior.source_modified_at==='number'&&(modified===null||modified<prior.source_modified_at))return false;
 const snapshot=invoice?JSON.stringify(invoice):prior?.snapshot??null;
 const resolved=invoice?JSON.stringify(lines??null):prior?.resolved_lines??null;
 const active=invoice?Number(managementEligible(invoice,managementToday(now))):exclude?0:Number(prior?.active??0);
 const reason=active?null:exclude?'source-summary-ineligible':'source-detail-ineligible';
 const digest=createHash('sha256').update(JSON.stringify([snapshot,resolved,active,reason])).digest('hex');
 if(prior?.digest===digest){
  store.db.prepare('UPDATE reporting_operational_invoices SET last_observed_at=?,last_seen_generation=?,source_modified_at=COALESCE(?,source_modified_at) WHERE tenant_id=? AND invoice_id=?')
   .run(now,generation,modified,tenant,id);return true;
 }
 const revision=Number(prior?.revision??0)+1;
 store.db.prepare(`INSERT INTO reporting_operational_invoices(tenant_id,invoice_id,organization_id,snapshot,resolved_lines,active,exclusion_reason,
  source_modified_at,summary,digest,revision,first_observed_at,last_observed_at,last_seen_generation) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  ON CONFLICT(tenant_id,invoice_id) DO UPDATE SET snapshot=excluded.snapshot,resolved_lines=excluded.resolved_lines,active=excluded.active,
  exclusion_reason=excluded.exclusion_reason,source_modified_at=excluded.source_modified_at,summary=excluded.summary,digest=excluded.digest,
  revision=excluded.revision,last_observed_at=excluded.last_observed_at,last_seen_generation=excluded.last_seen_generation`)
  .run(tenant,id,store.source.organizationId,snapshot,resolved,active,reason,modified??prior?.source_modified_at??null,
   summary?JSON.stringify(summary):null,digest,revision,prior?.first_observed_at??now,now,generation);
 store.db.prepare('INSERT INTO reporting_operational_history VALUES(?,?,?,?,?,?,?,?,?)')
  .run(tenant,id,revision,now,active?'current-upsert':'operational-excluded',digest,snapshot,resolved,active);
 return true;
}
const readInput=z.object({start:z.string(),end:z.string(),payment:z.enum(['all','open','closed']).default('all'),
 capability:z.enum(['dashboard','invoices','detail','products','pdf','payments','search','export','reconciliation']).default('invoices'),
 invoiceId:z.string().regex(/^[1-9]\d{0,39}$/).optional(),search:z.string().max(100).optional()}).strict();
export function readManagementOperational(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,input:unknown,now:number):OperationalResult{
 return transaction(store.db,()=>projectManagementOperational(identity,credentials,store,input,now),'read');
}
function selectOperationalRows(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,input:unknown,now:number){
 assertOperationalReadSource(store);const r=readInput.parse(input);validateCustomDates(r.start,r.end);
 const permit=identity.tenant.authorize(credentials,store.source,r.capability),tenant=permit.source.tenantId;
 if(['detail','pdf','payments'].includes(r.capability)&&!r.invoiceId)throw new ApiError(400,'Select an organization-scoped invoice.');
 const conditions=[`i.tenant_id=b.tenant_id AND i.organization_id=b.organization_id AND b.singleton=1 AND b.source_kind=?`,
  'b.tenant_id=? AND b.organization_id=? AND b.connection_reference=?',
  `json_extract(i.snapshot,'$.organizationId')=i.tenant_id AND json_extract(i.snapshot,'$.invoiceId')=i.invoice_id`,
  `i.active=1 AND json_extract(i.snapshot,'$.emailed')=1 AND json_extract(i.snapshot,'$.status')<>'void'`,
  `json_extract(i.snapshot,'$.invoiceDate')>=? AND json_extract(i.snapshot,'$.invoiceDate')<=?`,
  `(?=1 OR json_extract(i.snapshot,'$.sourceSalespersonId') IN(SELECT value FROM json_each(?)))`];
 const args:(string|number)[]=[permit.source.kind,tenant,permit.source.organizationId,permit.source.connectionReference,
  r.start<'2026-10-01'?'2026-10-01':r.start,r.end>(permit.dataThrough??managementToday(now))?(permit.dataThrough??managementToday(now)):r.end,permit.all?1:0,JSON.stringify(permit.salespersonIds)];
 if(r.payment!=='all')conditions.push(r.payment==='closed'?`lower(json_extract(i.snapshot,'$.status'))='paid'`:
  `length(json_extract(i.snapshot,'$.status'))>0 AND lower(json_extract(i.snapshot,'$.status'))<>'paid'`);
 if(r.invoiceId){conditions.push('i.invoice_id=?');args.push(r.invoiceId);}
 if(r.search){conditions.push(`instr(lower(json_extract(i.snapshot,'$.invoiceNumber')||' '||coalesce(json_extract(i.snapshot,'$.customerName'),'')),lower(?))>0`);args.push(r.search);}
 const rows=store.db.prepare('SELECT i.* FROM reporting_operational_invoices i JOIN reporting_source_boundary b ON b.singleton=1 WHERE '+
  conditions.join(' AND ')+" ORDER BY json_extract(i.snapshot,'$.invoiceDate') DESC,i.invoice_id DESC").all(...args);
 if(r.invoiceId&&!rows.length)throw new ApiError(404,'Operational invoice not found.');
 return {r,permit,tenant,conditions,args,rows};
}
export function readManagementSnapshotRows(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,input:unknown,now:number){
 return transaction(store.db,()=>selectOperationalRows(identity,credentials,store,input,now).rows.map(row=>({
  invoice:JSON.parse(String(row.snapshot)) as ZohoInvoice,
  lines:row.resolved_lines?JSON.parse(String(row.resolved_lines)) as ZohoInvoice['lineItems']:undefined,
 })),'read');
}
function projectManagementOperational(identity:SalesIdentityStore,credentials:unknown,store:SyntheticFinancialStore,input:unknown,now:number):OperationalResult{
 const {r,permit,tenant,conditions,args,rows}=selectOperationalRows(identity,credentials,store,input,now);
 const invoices=rows.map(row=>{
  const invoice=JSON.parse(String(row.snapshot)) as ZohoInvoice;
  return operationalView(invoice,row.resolved_lines?JSON.parse(String(row.resolved_lines)):invoice.lineItems,loadManagementCatalog(store.db,tenant,invoice.currency));
 });
 const state=store.db.prepare('SELECT * FROM reporting_sync_state WHERE organization_id=?').get(tenant);
 const control=store.db.prepare('SELECT * FROM reporting_operational_control WHERE tenant_id=?').get(tenant);
 const stale=store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices WHERE tenant_id=? AND active=1 AND (last_seen_generation IS NULL OR last_seen_generation<>?)').get(tenant,control?.generation??0);
 const exceptions=Number(store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_exceptions e JOIN reporting_operational_invoices i ON i.tenant_id=e.tenant_id AND i.invoice_id=e.invoice_id JOIN reporting_source_boundary b ON b.singleton=1 WHERE '+conditions.join(' AND ')).get(...args)?.count??0);
 const sourceConflict=Number(store.db.prepare("SELECT COUNT(*) AS count FROM reporting_operational_exceptions WHERE tenant_id=? AND category IN ('stale-detail','stale-summary')").get(tenant)?.count??0)>0;
 const population=store.source.kind==='live'?store.db.prepare('SELECT coverage FROM reporting_import_runs WHERE tenant_id=? ORDER BY started_at DESC,rowid DESC LIMIT 1').get(tenant):undefined;
 const complete=(store.source.kind==='synthetic'||population?.coverage==='complete')&&!sourceConflict&&!!control?.last_scan_completed_at&&state?.initial_done===1&&state.status==='complete'&&Number(stale?.count??0)===0&&r.start>='2026-10-01';
 return {source:store.source.kind,basis:'operational',liveAccess:store.source.kind==='live',commissionEligible:false,payment:r.payment,
  ...summarizeOperational(invoices),invoices,completeness:complete?'complete':state?'incomplete':'unknown',
  lastSuccessfulSync:typeof state?.last_success_at==='number'?new Date(state.last_success_at).toISOString():null,exceptions,
  estimateLabel:'Current-cost operational estimates; not historical accounting profit.'};
}
