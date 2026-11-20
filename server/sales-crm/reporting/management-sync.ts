import { z } from 'zod';
import {isImportInvoiceDate} from '../auth/import-policy';
import { ApiError } from '../../workflow';
import { createZohoInventoryReader,ZohoReadError } from '../zoho/reader';
import type { ZohoInvoice,OperationalSummary } from '../zoho/invoice';
import type { SalesIdentityStore } from '../auth/store';
import type { SyntheticFinancialStore } from './authorized-source';
import { ReportingSync } from './sync';
import { transaction } from './database';
import { exactInstant } from './model';
import { managementDateEligible,managementToday,managementSales } from './management-operational';
import { assertOperationalSource,saveOperationalSnapshot,setOperationalPause,assertOperationalWriteSource } from './management-store';

// Synthetic factory stays test-only. Approved live sources reuse the existing connection behind import authorization.
const registeredSources=new WeakSet<object>();
export interface ManagementReader {
 kind:'synthetic'|'live';through?:string;scanAllPages?:boolean;
 listPage:ReturnType<typeof createZohoInventoryReader>['listOperationalInvoicePage'];
 getInvoice:ReturnType<typeof createZohoInventoryReader>['getOperationalInvoice'];
 getItem:ReturnType<typeof createZohoInventoryReader>['getItem'];
 bounded<T>(budget:number,authorize:()=>void,work:()=>Promise<T>):Promise<{result:T;requests:number}>;
 authorize?:()=>void;orderingWarning?:()=>void;invalidSummary?:(id:string)=>void;
 recordAttribution?:(id:string,salespersonId:string|null,at:number)=>void;
 recordOutcome?:(action:'processed'|'skipped'|'stale')=>void;skippedSummaries?:(count:number)=>void;
 finished?:(outcome:string,at:number)=>void;pause?:(paused:boolean)=>void;
}
export function registerApprovedManagementSource(source:ManagementReader,store:SyntheticFinancialStore){
 if(source.kind!=='live'||store.source.kind!=='live'||!source.authorize)throw new ApiError(403,'Approved import source required.');
 assertOperationalWriteSource(store);source.authorize();registeredSources.add(source);return source;
}
export function createSyntheticManagementReader(transport:typeof fetch,options:{maxRetries?:0|1|2;wait?:(ms:number)=>Promise<void>}={}){
 if(process.env.NODE_ENV!=='test')throw new ApiError(403,'Synthetic Management source requires test mode.');
 let active=false,remaining=0,used=0,guard:(()=>void)|undefined;
 const reader=createZohoInventoryReader({region:'com',organizationId:'821729823',transport,
  accessToken:async()=> 'synthetic-management-read',maxRetries:options.maxRetries??0,wait:options.wait,
  beforeRequest:()=>{
   if(!active||!guard)throw new ApiError(403,'Bounded authorized synthetic run required.');
   guard();if(remaining<=0)throw new ZohoReadError('scan-limit');remaining--;used++;
  }});
 const source={
  kind:'synthetic' as const,
  listPage:reader.listOperationalInvoicePage,getInvoice:reader.getOperationalInvoice,getItem:reader.getItem,
  async bounded<T>(budget:number,authorize:()=>void,work:()=>Promise<T>){
   if(active)throw new ApiError(409,'Synthetic source already in use.');
   guard=authorize;remaining=budget;used=0;active=true;
   try{return {result:await work(),requests:used};}finally{active=false;guard=undefined;}
  }
 };
 registeredSources.add(source);return source;
}
export type SyntheticManagementReader=ReturnType<typeof createSyntheticManagementReader>;
const runInput=z.object({mode:z.enum(['scan','changes']),maxRecords:z.number().int().min(1).max(100),
 maxPages:z.number().int().min(1).max(5),maxRequests:z.number().int().min(1).max(500)}).strict();
type Pending={summary:OperationalSummary|null;excluded:boolean;skipped:boolean;lines?:ZohoInvoice['lineItems'];skus?:Map<string,string>};
export class ManagementInvoiceSync{
 private core:ReportingSync;
 private running=false;
 private executionRevision=0;
 private page:{summaries:OperationalSummary[];lastDate:string|null;skipped:number;sourceCount:number}|undefined;
 private pending=new Map<string,Pending>();
 constructor(private identity:SalesIdentityStore,private credentials:unknown,private store:SyntheticFinancialStore,
  private source:ManagementReader,private now:()=>number=Date.now){
  if(!registeredSources.has(source)||source.kind!==store.source.kind)throw new ApiError(403,'Approved synthetic or live Management source required.');
  this.guard();
  store.db.prepare('INSERT OR IGNORE INTO reporting_operational_control(tenant_id) VALUES(?)').run(store.source.tenantId);
  this.core=new ReportingSync(store.db,{organizationId:store.source.tenantId,
   listInvoicePage:(page,perPage)=>this.discover(page,perPage!),getInvoice:async()=>{throw new ZohoReadError('rejected');}},now,new Map(),{
   guard:()=>this.guard(),resolve:id=>this.resolve(id),apply:(invoice,id,at)=>this.apply(invoice,id,at),
   // The reader already rejects genuinely empty provider pages with hasMore=true.
   filteredPageVerified:()=>this.source.kind==='live'&&this.source.scanAllPages===true&&!!this.page&&this.page.sourceCount>0&&this.page.summaries.length===0,
   discovered:()=>this.saveDiscovery(),enqueued:ids=>{
    for(const id of ids)store.db.prepare(`INSERT INTO reporting_operational_discovery VALUES(?,?,NULL,1)
     ON CONFLICT(tenant_id,invoice_id) DO UPDATE SET force_detail=1`).run(store.source.tenantId,id);
   }});
 }
 private authorize(){
  if(this.source.kind==='live'){assertOperationalWriteSource(this.store);this.source.authorize!();}
  else{assertOperationalSource(this.store);this.identity.tenant.authorize(this.credentials,this.store.source,'sync');}
 }
 private guard(){
  this.authorize();
  const control=this.store.db.prepare('SELECT paused,execution_revision FROM reporting_operational_control WHERE tenant_id=?').get(this.store.source.tenantId);
  if(this.running&&control?.execution_revision!==this.executionRevision)throw new ApiError(409,'Operational execution was replaced or paused.');
  if(control?.paused===1)
   throw new ApiError(409,'Operational synchronization is paused.');
 }
 enqueueChanges(ids:readonly string[]){
  this.guard();
  if(this.source.kind==='live'&&ids.some(id=>!this.store.db.prepare('SELECT 1 FROM reporting_operational_discovery WHERE tenant_id=? AND invoice_id=?').get(this.store.source.tenantId,id)))
   throw new ApiError(403,'Only previously discovered import records can be retried.');
  this.core.enqueueChanges(ids);
 }
 retryFailed(ids:readonly string[]){this.enqueueChanges(ids);}
 private async discover(page:number,perPage:number){
  const result=await this.source.listPage(page,perPage);this.guard();
  const tenant=this.store.source.tenantId;
  let lastDate=this.store.db.prepare('SELECT last_page_date FROM reporting_operational_control WHERE tenant_id=?').get(tenant)?.last_page_date as string|null;
  const selected:OperationalSummary[]=[];let cutoff=false,skipped=0;
  // Validate the whole page before trusting an early cutoff.
  for(const summary of result.summaries)if(summary.date&&/^\d{4}-\d{2}-\d{2}$/.test(summary.date)){
   if(lastDate&&summary.date>lastDate){
    if(!this.source.scanAllPages)throw new ZohoReadError('invalid-response');
    this.source.orderingWarning?.();
   }
   lastDate=summary.date;
  }
  for(const summary of result.summaries){
   if(this.source.scanAllPages){
    const inRange=isImportInvoiceDate(summary.date,this.source.through??managementToday(this.now()));
    const invalidDate=!summary.date||!/^\d{4}-\d{2}-\d{2}$/.test(summary.date)||
     (summary.date>='2026-10-01'&&summary.date<=(this.source.through??managementToday(this.now()))&&!inRange);
    if(invalidDate)this.source.invalidSummary?.(summary.invoice_id);
    if(!inRange&&!this.store.db.prepare('SELECT 1 FROM reporting_operational_invoices WHERE tenant_id=? AND invoice_id=?').get(tenant,summary.invoice_id)){skipped++;continue;}
   }else if(summary.date&&/^\d{4}-\d{2}-\d{2}$/.test(summary.date)&&summary.date<'2026-10-01'){cutoff=true;break;}
   selected.push(summary);
  }
  this.page={summaries:selected,lastDate:lastDate??null,skipped,sourceCount:result.summaries.length};
  return {invoiceIds:selected.map(i=>i.invoice_id),hasMore:!cutoff&&result.hasMore};
 }
 private saveDiscovery(){
  if(!this.page)throw new ZohoReadError('invalid-response');
  const tenant=this.store.source.tenantId;
  for(const summary of this.page.summaries)this.store.db.prepare(`INSERT INTO reporting_operational_discovery VALUES(?,?,?,0)
   ON CONFLICT(tenant_id,invoice_id) DO UPDATE SET summary=excluded.summary`).run(tenant,summary.invoice_id,JSON.stringify(summary));
  this.store.db.prepare('UPDATE reporting_operational_control SET last_page_date=? WHERE tenant_id=?').run(this.page.lastDate,tenant);
  this.source.skippedSummaries?.(this.page.skipped);
  this.page=undefined;
 }
 private async resolve(id:string){
  const tenant=this.store.source.tenantId;
  const discovery=this.store.db.prepare('SELECT summary,force_detail FROM reporting_operational_discovery WHERE tenant_id=? AND invoice_id=?').get(tenant,id);
  const summary=discovery?.summary?JSON.parse(String(discovery.summary)) as OperationalSummary:null;
  const prior=this.store.db.prepare('SELECT snapshot FROM reporting_operational_invoices WHERE tenant_id=? AND invoice_id=?').get(tenant,id);
  const existing=prior?.snapshot?JSON.parse(String(prior.snapshot)) as ZohoInvoice:null;
  if(summary&&!discovery?.force_detail&&(summary.status?.toLowerCase()==='void'||summary.is_emailed===false||
    !!summary.date&&!(this.source.kind==='live'?isImportInvoiceDate(summary.date,this.source.through??managementToday(this.now())):managementDateEligible(summary.date,this.source.through??managementToday(this.now()))))){
   this.pending.set(id,{summary,excluded:true,skipped:false});return null;
  }
  if(summary&&!discovery?.force_detail&&existing&&summary.last_modified_time&&
   existing.sourceModifiedAt===summary.last_modified_time&&existing.status===(summary.status?.toLowerCase()??'')&&
   existing.invoiceDate===summary.date&&summary.total!==null&&Number(existing.total)===Number(summary.total)&&
   existing.lineItems!==null&&existing.lineItems!==undefined){
   this.pending.set(id,{summary,excluded:false,skipped:true});return null;
  }
  const observed=await this.source.getInvoice(id);this.guard();
  if(observed.organizationId!==this.store.source.organizationId||observed.invoiceId!==id)throw new ZohoReadError('invalid-response');
  if(this.source.kind==='live'&&!isImportInvoiceDate(observed.invoiceDate,this.source.through??managementToday(this.now()))){
   this.pending.set(id,{summary:{invoice_id:id,date:observed.invoiceDate,status:observed.status,is_emailed:observed.emailed,
    total:null,last_modified_time:observed.sourceModifiedAt},excluded:true,skipped:false});return null;
  }
  try{managementSales(observed.total);}catch{throw new ZohoReadError('invalid-response');}
  const invoice={...observed,organizationId:tenant,sourceModifiedAt:observed.sourceModifiedAt||summary?.last_modified_time||null};
  const known=new Map(this.store.db.prepare('SELECT item_id,sku FROM reporting_operational_item_skus WHERE tenant_id=?').all(tenant)
   .map(r=>[String(r.item_id),String(r.sku)]));
  const lookedUp=new Map<string,string>();
  const lines=invoice.lineItems?.map(line=>({...line}))??invoice.lineItems;
  for(const line of lines??[]){
   if(line.sku||!line.productId)continue;
   let sku=known.get(line.productId);
   if(sku===undefined){
    const item=await this.source.getItem(line.productId);this.guard();
    sku=item.sku??'';known.set(line.productId,sku);lookedUp.set(line.productId,sku);
   }
   if(sku)line.sku=sku;
  }
  this.pending.set(id,{summary,excluded:false,skipped:false,lines,skus:lookedUp});return invoice;
 }
 private apply(invoice:ZohoInvoice|null,id:string,at:number){
  const work=this.pending.get(id);this.pending.delete(id);if(!work)throw new ZohoReadError('invalid-response');
  const tenant=this.store.source.tenantId,generation=Number(this.store.db.prepare('SELECT generation FROM reporting_operational_control WHERE tenant_id=?').get(tenant)!.generation);
  if(!invoice){
   const old=this.store.db.prepare('SELECT source_modified_at FROM reporting_operational_invoices WHERE tenant_id=? AND invoice_id=?').get(tenant,id);
   const modified=exactInstant(work.summary?.last_modified_time??null);
   if(work.excluded&&typeof old?.source_modified_at==='number'&&(modified===null||modified<old.source_modified_at)){
    this.exception(id,'stale-summary',at);this.source.recordOutcome?.('stale');return;
   }
   if(work.skipped){
    this.store.db.prepare('UPDATE reporting_operational_invoices SET last_observed_at=?,last_seen_generation=? WHERE tenant_id=? AND invoice_id=?').run(at,generation,tenant,id);
    this.store.db.prepare("DELETE FROM reporting_operational_exceptions WHERE tenant_id=? AND invoice_id=? AND category IN ('stale-detail','stale-summary')").run(tenant,id);
   }
   else saveOperationalSnapshot(this.store,id,null,null,work.summary,true,at,generation);
  }else{
   if(!saveOperationalSnapshot(this.store,id,invoice,work.lines,work.summary,false,at,generation)){
    this.exception(id,'stale-detail',at);this.source.recordOutcome?.('stale');return;
   }
   this.store.db.prepare('DELETE FROM reporting_operational_exceptions WHERE tenant_id=? AND invoice_id=?').run(tenant,id);
   if(!invoice.lineItems)this.exception(id,'invalid-or-missing-lines',at);
   if(work.lines?.some(l=>!l.sku))this.exception(id,'missing-sku',at);
   for(const [item,sku] of work.skus??[])if(sku)this.store.db.prepare('INSERT OR IGNORE INTO reporting_operational_item_skus VALUES(?,?,?,?)')
    .run(tenant,item,sku,this.source.kind==='live'?'zoho-inventory-item-read':'synthetic-inventory-item-read');
  }
  const sourceId=invoice?.sourceSalespersonId??(()=>{const prior=this.store.db.prepare('SELECT snapshot FROM reporting_operational_invoices WHERE tenant_id=? AND invoice_id=?').get(tenant,id);return prior?.snapshot?(JSON.parse(String(prior.snapshot)) as ZohoInvoice).sourceSalespersonId:null;})();
  this.source.recordAttribution?.(id,sourceId,at);
  this.source.recordOutcome?.(work.excluded||work.skipped?'skipped':'processed');
  this.store.db.prepare('UPDATE reporting_operational_discovery SET force_detail=0 WHERE tenant_id=? AND invoice_id=?').run(tenant,id);
 }
 private exception(id:string,category:string,at:number){
  this.store.db.prepare('INSERT OR REPLACE INTO reporting_operational_exceptions VALUES(?,?,?,?)').run(this.store.source.tenantId,id,category,at);
 }
 async run(input:unknown){
  const limits=runInput.parse(input);this.guard();
  if(this.running)return {outcome:'busy',requests:0,liveAccess:false};
  const tenant=this.store.source.tenantId,db=this.store.db;
  const current=db.prepare('SELECT * FROM reporting_sync_state WHERE organization_id=?').get(tenant)!;
  const queued=Number(db.prepare('SELECT COUNT(*) AS count FROM reporting_sync_queue WHERE organization_id=?').get(tenant)!.count);
  if(limits.mode==='scan'&&(!current.lease||Number(current.lease_until)<=this.now())){
   transaction(db,()=>{
    const fresh=db.prepare('SELECT * FROM reporting_sync_state WHERE organization_id=?').get(tenant)!;
    if(fresh.lease&&Number(fresh.lease_until)>this.now())return;
    if(fresh.initial_done===1&&!queued){
     db.prepare(`UPDATE reporting_sync_state SET next_page=1,initial_done=0,status='idle' WHERE organization_id=?`).run(tenant);
     db.prepare('UPDATE reporting_operational_control SET generation=generation+1,last_page_date=NULL,last_scan_started_at=?,last_scan_completed_at=NULL WHERE tenant_id=?').run(this.now(),tenant);
    }else db.prepare('UPDATE reporting_operational_control SET last_scan_started_at=COALESCE(last_scan_started_at,?) WHERE tenant_id=?').run(this.now(),tenant);
   });
  }
  this.executionRevision=Number(db.prepare('SELECT execution_revision FROM reporting_operational_control WHERE tenant_id=?').get(tenant)!.execution_revision);
  this.running=true;
  let bounded:{result:Awaited<ReturnType<ReportingSync['run']>>;requests:number};
  try{bounded=await this.source.bounded(limits.maxRequests,()=>{this.guard();this.core.heartbeat();},()=>this.core.run(limits.mode==='scan'?'initial':'incremental',limits.maxRecords,limits.maxPages));}
  finally{this.running=false;}
  this.guard();
  if(this.source.kind==='live'&&['busy','interrupted'].includes(bounded.result))return {outcome:bounded.result,requests:bounded.requests,liveAccess:false};
  if(bounded.result==='complete'&&db.prepare('SELECT initial_done FROM reporting_sync_state WHERE organization_id=?').get(tenant)?.initial_done===1)db.prepare('UPDATE reporting_operational_control SET last_scan_completed_at=? WHERE tenant_id=?').run(this.now(),tenant);
  const salespeople=db.prepare(`SELECT DISTINCT json_extract(snapshot,'$.sourceSalespersonId') AS id FROM reporting_operational_invoices WHERE tenant_id=? AND snapshot IS NOT NULL`)
   .all(tenant).map(r=>r.id).filter((id):id is string=>typeof id==='string'&&/^[1-9]\d{0,39}$/.test(id));
  if(this.source.kind==='synthetic')this.identity.tenant.observeSyntheticSalespeople(this.store.source,salespeople);
  this.source.finished?.(bounded.result,this.now());
  return {outcome:bounded.result,requests:bounded.requests,liveAccess:false};
 }
 status(){this.authorize();return this.store.db.prepare('SELECT status,next_page,initial_done,last_success_at,last_error,retries,records_processed FROM reporting_sync_state WHERE organization_id=?').get(this.store.source.tenantId);}
 setPaused(paused:boolean){
  this.authorize();if(typeof paused!=='boolean')throw new ApiError(400,'Pause state required.');
  if(this.source.kind==='live')this.source.pause?.(paused);else setOperationalPause(this.identity,this.credentials,this.store,paused);
 }
}
