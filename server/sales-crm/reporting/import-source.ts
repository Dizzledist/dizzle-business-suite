import type {ZohoConnection} from '../zoho/connection';
import {ZohoReadError,type createZohoInventoryReader} from '../zoho/reader';
import type {SalesIdentityStore} from '../auth/store';
import {importPlanDigest,type OperationalImportPlan,type ImportPolicy} from '../auth/import-policy';
import {ManagementInvoiceSync,registerApprovedManagementSource,type ManagementReader} from './management-sync';
import type {SourceBoundFinancialStore} from './source-store';
import {initializeImportRun,importRun,requireLiveImportStore,chargeImportRead,chargeAccountsRefresh,observeImportAttribution} from './import-store';
import {transaction} from './database';
import {ApiError} from '../../workflow';
import type {ZohoInvoice} from '../zoho/invoice';
import {loadManagementCatalog} from './management-store';
import {operationalView} from './management-operational';

export function createApprovedImportSource(identity:SalesIdentityStore,credentials:unknown,store:SourceBoundFinancialStore,
 plan:OperationalImportPlan,policy:ImportPolicy,connection:ZohoConnection,now:()=>number=Date.now):ManagementReader{
 const authorize=()=>{identity.tenant.authorizeImport(credentials,store.source,plan,policy);requireLiveImportStore(store);};
 authorize();initializeImportRun(store,plan,now());
 let reader:ReturnType<typeof createZohoInventoryReader>|undefined,guard:(()=>void)|undefined,used=0,remaining=0;
 const active=()=>{
  authorize();if(!reader||!guard)throw new ApiError(403,'Authorized import execution required.');guard();
 };
 async function verified(){
  active();
  if(importRun(store,plan).organization_verified!==1){
   const organization=await reader!.getOrganization();active();
   if(organization.id!==plan.organizationId)throw new ZohoReadError('rejected');
   store.db.prepare('UPDATE reporting_import_runs SET organization_verified=1 WHERE plan_digest=?').run(importPlanDigest(plan));
  }
 }
 const source:ManagementReader={
  kind:'live',through:plan.through,scanAllPages:true,authorize,
  async listPage(page,perPage){await verified();return reader!.listOperationalInvoicePage(page,perPage);},
  async getInvoice(id){await verified();return reader!.getOperationalInvoice(id);},
  async getItem(id){await verified();return reader!.getItem(id);},
  async bounded<T>(budget:number,before:()=>void,work:()=>Promise<T>){
   authorize();if(reader)throw new ApiError(409,'Import source already running.');
   remaining=Math.min(budget,plan.limits.requestsPerChunk);used=0;guard=before;
   try{
    return await connection.withOperationalReader({authorize:()=>{authorize();if(reader)guard?.();},maxRetries:plan.limits.transportRetries,
     beforeInventory:path=>{
      active();if(remaining<=0)throw new ZohoReadError('scan-limit');
      chargeImportRead(store,plan,path);remaining--;used++;
     },beforeAccounts:()=>{active();chargeAccountsRefresh(store,plan);}},async candidate=>{
      reader=candidate;return {result:await work(),requests:used};
     });
   }finally{reader=undefined;guard=undefined;}
  },
  recordOutcome(action){
   store.db.prepare('UPDATE reporting_import_runs SET records_processed=records_processed+1,records_skipped=records_skipped+? WHERE plan_digest=?').run(Number(action==='skipped'),importPlanDigest(plan));
  },
  skippedSummaries(count){store.db.prepare('UPDATE reporting_import_runs SET records_skipped=records_skipped+? WHERE plan_digest=?').run(count,importPlanDigest(plan));},
  invalidSummary(id){
   active();store.db.prepare("UPDATE reporting_import_runs SET coverage='source-metadata-unverified' WHERE plan_digest=?").run(importPlanDigest(plan));
   store.db.prepare('INSERT OR REPLACE INTO reporting_operational_exceptions VALUES(?,?,?,?)').run(plan.tenantId,id,'invalid-summary-date',now());
  },
  orderingWarning(){
   active();store.db.prepare("UPDATE reporting_import_runs SET coverage='source-order-unverified' WHERE plan_digest=?").run(importPlanDigest(plan));
  },
  recordAttribution(id,sourceId,at){
   const row=store.db.prepare('SELECT snapshot,resolved_lines,active FROM reporting_operational_invoices WHERE tenant_id=? AND invoice_id=?').get(plan.tenantId,id);
   if(!row?.snapshot)return;
   const attribution=identity.tenant.importAttribution(credentials,store.source,plan,policy,sourceId);
   observeImportAttribution(store,id,attribution,at);
   store.db.prepare("DELETE FROM reporting_operational_exceptions WHERE tenant_id=? AND invoice_id=? AND category IN ('unmapped-salesperson','missing-cost','source-not-observed')").run(plan.tenantId,id);
   if(row.active!==1)return;
   if(['unmapped','missing-source-id','inactive-owner'].includes(attribution.status))
    store.db.prepare('INSERT OR REPLACE INTO reporting_operational_exceptions VALUES(?,?,?,?)').run(plan.tenantId,id,'unmapped-salesperson',at);
   const snapshot=JSON.parse(String(row.snapshot)) as ZohoInvoice;
   const lines=row.resolved_lines?JSON.parse(String(row.resolved_lines)) as ZohoInvoice['lineItems']:snapshot.lineItems;
   if(operationalView(snapshot,lines,loadManagementCatalog(store.db,plan.tenantId,snapshot.currency)).cost===null)
    store.db.prepare('INSERT OR REPLACE INTO reporting_operational_exceptions VALUES(?,?,?,?)').run(plan.tenantId,id,'missing-cost',at);
  },
  finished(outcome,at){
   authorize();
   const prior=importRun(store,plan);
   const state=store.db.prepare('SELECT initial_done,status FROM reporting_sync_state WHERE organization_id=?').get(plan.tenantId);
   const count=Number(store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices WHERE tenant_id=? AND active=1').get(plan.tenantId)!.count);
   const stale=Number(store.db.prepare('SELECT COUNT(*) AS count FROM reporting_operational_invoices WHERE tenant_id=? AND active=1 AND last_seen_generation<>(SELECT generation FROM reporting_operational_control WHERE tenant_id=?)').get(plan.tenantId,plan.tenantId)!.count);
   if(stale)store.db.prepare("INSERT OR REPLACE INTO reporting_operational_exceptions SELECT tenant_id,invoice_id,'source-not-observed',? FROM reporting_operational_invoices WHERE tenant_id=? AND active=1 AND last_seen_generation<>(SELECT generation FROM reporting_operational_control WHERE tenant_id=?)").run(at,plan.tenantId,plan.tenantId);
   const complete=outcome==='complete'&&state?.initial_done===1&&state.status==='complete'&&!stale&&
    plan.expectedEligibleInvoices!==null&&plan.expectedEligibleInvoices===count&&!!plan.populationEvidenceReference&&!String(prior.coverage).startsWith('source-');
   const coverage=complete?'complete':String(prior.coverage).startsWith('source-')?String(prior.coverage):
    plan.expectedEligibleInvoices!==null&&plan.expectedEligibleInvoices!==count?'population-difference':'incomplete';
   store.db.prepare('UPDATE reporting_import_runs SET last_chunk_at=?,coverage=? WHERE plan_digest=?').run(at,coverage,importPlanDigest(plan));
   const row=importRun(store,plan);
   store.db.prepare('INSERT INTO reporting_import_events(plan_digest,event,at,category,inventory_requests,accounts_refreshes) VALUES(?,?,?,?,?,?)')
    .run(importPlanDigest(plan),'chunk-finished',at,outcome,row.inventory_requests,row.accounts_refreshes);
  },
  pause(paused){
   authorize();transaction(store.db,()=>{
    store.db.prepare('UPDATE reporting_operational_control SET paused=?,execution_revision=execution_revision+1 WHERE tenant_id=?').run(Number(paused),plan.tenantId);
    if(paused)store.db.prepare("UPDATE reporting_sync_state SET lease=NULL,lease_until=NULL,status=CASE WHEN status='running' THEN 'partial' ELSE status END WHERE organization_id=?").run(plan.tenantId);
   });
  }
 };
 return registerApprovedManagementSource(source,store);
}
export function importEngine(identity:SalesIdentityStore,credentials:unknown,store:SourceBoundFinancialStore,
 plan:OperationalImportPlan,policy:ImportPolicy,connection:ZohoConnection,now:()=>number=Date.now){
 return new ManagementInvoiceSync(identity,credentials,store,createApprovedImportSource(identity,credentials,store,plan,policy,connection,now),now);
}
