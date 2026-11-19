import {createHash} from 'node:crypto';
import {closeSync,existsSync,lstatSync,openSync,realpathSync} from 'node:fs';
import {dirname,join,parse,relative,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ApiError} from '../../workflow';
import {ZohoReadError} from '../zoho/reader';
import type {SalesIdentityStore} from '../auth/store';
import {importPlanDigest,type ImportPolicy,type OperationalImportPlan} from '../auth/import-policy';
import {openBoundReportingStore,type SourceBoundFinancialStore} from './source-store';
import {transaction} from './database';

const liveStores=new WeakMap<object,()=>void>();
export function requireLiveImportStore(store:SourceBoundFinancialStore){
 const guard=liveStores.get(store);if(!guard||store.source.kind!=='live')throw new ApiError(403,'Approved live-import storage required.');
 guard();
 const h=store.db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get(),s=store.source;
 if(!h||h.tenant_id!==s.tenantId||h.source_kind!=='live'||h.organization_id!==s.organizationId||h.connection_reference!==s.connectionReference)
  throw new ApiError(403,'Live-import source boundary mismatch.');
}
export function validateImportStorage(plan:OperationalImportPlan){
 const root=realpathSync(plan.storageRoot),path=resolve(plan.storagePath);
 if(root!==resolve(plan.storageRoot)||dirname(path)!==root||lstatSync(root).isSymbolicLink()||
  !relative(root,path)||relative(root,path).startsWith('..'))throw new ApiError(403,'Approved private storage root required.');
 for(let folder=root;;folder=dirname(folder)){
  if(existsSync(join(folder,'.git')))throw new ApiError(403,'Import storage must be outside Git worktrees.');
  if(folder===parse(folder).root)break;
 }
 if(existsSync(path)&&(!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink()))throw new ApiError(403,'Unsafe import destination.');
 if(existsSync(path)){
  const db=new DatabaseSync(path,{readOnly:true});
  try{
   const hasHeader=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reporting_source_boundary'").get();
   if(!hasHeader&&Number(db.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").get()!.count))
    throw new ApiError(409,'An existing unbound database cannot be reclassified as staging.');
   if(hasHeader){
    const h=db.prepare('SELECT * FROM reporting_source_boundary WHERE singleton=1').get();
    if(!h||h.source_kind!=='live'||h.tenant_id!==plan.tenantId||h.organization_id!==plan.organizationId||h.connection_reference!==plan.connectionReference)
     throw new ApiError(403,'Approved storage source mismatch.');
    const version=Number(db.prepare('PRAGMA user_version').get()!.user_version);
    if(version>7)throw new ApiError(409,'Unsupported import storage version.');
   }
  }finally{db.close();}
 }
 return path;
}
export function readImportMetadata(plan:OperationalImportPlan){
 const path=validateImportStorage(plan);if(!existsSync(path))return undefined;
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  const h=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='reporting_import_runs'").get();if(!h)return undefined;
  return {
   state:db.prepare('SELECT next_page,last_success_at,last_error FROM reporting_sync_state WHERE organization_id=?').get(plan.tenantId),
   run:db.prepare('SELECT records_processed,records_skipped,coverage,last_chunk_at,reconciliation_status FROM reporting_import_runs WHERE plan_digest=?').get(importPlanDigest(plan)),
   chunksStarted:Number(db.prepare("SELECT COUNT(*) AS n FROM reporting_import_events WHERE plan_digest=? AND event='chunk-started'").get(importPlanDigest(plan))?.n??0),
   paused:db.prepare('SELECT paused FROM reporting_operational_control WHERE tenant_id=?').get(plan.tenantId)?.paused===1,
   awaitingReview:Number(db.prepare('SELECT COUNT(DISTINCT invoice_id) AS count FROM reporting_operational_exceptions WHERE tenant_id=?').get(plan.tenantId)?.count??0)
  };
 }finally{db.close();}
}
export function openLiveImportStore(identity:SalesIdentityStore,credentials:unknown,plan:OperationalImportPlan,policy:ImportPolicy){
 const source={tenantId:plan.tenantId,organizationId:plan.organizationId,connectionReference:plan.connectionReference,kind:'live' as const};
 const guard=()=>{identity.tenant.authorizeImport(credentials,source,plan,policy);};
 guard();const path=validateImportStorage(plan);
 if(!existsSync(path)){const fd=openSync(path,'wx',0o600);closeSync(fd);}
 const store=openBoundReportingStore(path,source,guard);liveStores.set(store,guard);
 return store;
}
export function initializeImportRun(store:SourceBoundFinancialStore,plan:OperationalImportPlan,now:number){
 requireLiveImportStore(store);
 store.db.prepare(`INSERT OR IGNORE INTO reporting_import_runs(plan_digest,tenant_id,organization_id,connection_reference,binding_revision,plan,started_at)
 VALUES(?,?,?,?,?,?,?)`).run(importPlanDigest(plan),plan.tenantId,plan.organizationId,plan.connectionReference,plan.bindingRevision,JSON.stringify(plan),now);
}
export function importRun(store:SourceBoundFinancialStore,plan:OperationalImportPlan){
 return store.db.prepare('SELECT * FROM reporting_import_runs WHERE plan_digest=?').get(importPlanDigest(plan))!;
}
export function chargeImportRead(store:SourceBoundFinancialStore,plan:OperationalImportPlan,path:string){
 requireLiveImportStore(store);
 if(!/^\/(?:organizations|invoices(?:\/[1-9]\d*)?|items\/[1-9]\d*)$/.test(path))throw new ZohoReadError('rejected');
 transaction(store.db,()=>{
  const row=importRun(store,plan),id=/^\/invoices\/([1-9]\d*)$/.exec(path)?.[1],digest=importPlanDigest(plan);
  if(!row||Number(row.inventory_requests)>=plan.limits.maxInventoryRequests)throw new ZohoReadError('scan-limit');
  if(id&&!store.db.prepare('SELECT 1 FROM reporting_import_invoice_budget WHERE plan_digest=? AND invoice_id=?').get(digest,id)){
   if(Number(row.unique_invoices)>=plan.limits.maxInvoices)throw new ZohoReadError('scan-limit');
   store.db.prepare('INSERT INTO reporting_import_invoice_budget VALUES(?,?)').run(digest,id);
   store.db.prepare('UPDATE reporting_import_runs SET unique_invoices=unique_invoices+1 WHERE plan_digest=?').run(digest);
  }
  store.db.prepare('UPDATE reporting_import_runs SET inventory_requests=inventory_requests+1 WHERE plan_digest=?').run(digest);
 });
}
export function chargeAccountsRefresh(store:SourceBoundFinancialStore,plan:OperationalImportPlan){
 requireLiveImportStore(store);
 const result=store.db.prepare('UPDATE reporting_import_runs SET accounts_refreshes=accounts_refreshes+1 WHERE plan_digest=? AND accounts_refreshes<?')
  .run(importPlanDigest(plan),plan.limits.maxAccountsRefreshes);
 if(!result.changes)throw new ZohoReadError('scan-limit');
}
export function observeImportAttribution(store:SourceBoundFinancialStore,id:string,attribution:object,now:number){
 requireLiveImportStore(store);
 const value=attribution as {sourceSalespersonId:string|null;employeeId:string|null;status:string;reference:string|null};
 const digest=createHash('sha256').update(JSON.stringify(attribution)).digest('hex');
 const prior=store.db.prepare('SELECT digest FROM reporting_operational_attribution WHERE tenant_id=? AND invoice_id=?').get(store.source.tenantId,id);
 store.db.prepare(`INSERT INTO reporting_operational_attribution VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(tenant_id,invoice_id)
 DO UPDATE SET source_salesperson_id=excluded.source_salesperson_id,employee_id=excluded.employee_id,verification=excluded.verification,
 reference=excluded.reference,observed_at=excluded.observed_at,digest=excluded.digest`)
 .run(store.source.tenantId,id,value.sourceSalespersonId,value.employeeId,value.status,value.reference,now,digest);
 if(prior?.digest!==digest)store.db.prepare('INSERT INTO reporting_import_attribution_history(tenant_id,invoice_id,observed_at,digest,attribution) VALUES(?,?,?,?,?)')
  .run(store.source.tenantId,id,now,digest,JSON.stringify(attribution));
}
