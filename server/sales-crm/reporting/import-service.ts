import {existsSync,lstatSync,readFileSync} from 'node:fs';
import {isAbsolute,resolve,dirname,join,parse} from 'node:path';
import {realpathSync} from 'node:fs';
import {z} from 'zod';
import {DatabaseSync} from 'node:sqlite';
import type {ImportReadiness} from '../../../shared/operational-import';
import type {SalesIdentityStore} from '../auth/store';
import type {ZohoConnection} from '../zoho/connection';
import {outsideCheckout,zohoScopes} from '../zoho/config';
import {importPlanSchema,importPlanDigest,requireApprovedImportPlan,type ImportPolicy,type OperationalImportPlan} from '../auth/import-policy';
import {openLiveImportStore,importRun,validateImportStorage,readImportMetadata} from './import-store';
import type {SourceBoundFinancialStore} from './source-store';
import {importEngine} from './import-source';
import {previewOperationalImport,type ImportPreviewScenario} from './import-preview';
import {reconcileOperationalSnapshots,type OperationalComparison} from './import-reconciliation';
import {transaction} from './database';
import {ApiError} from '../../workflow';
const request=z.object({planId:z.string().regex(/^[a-f0-9]{64}$/),mode:z.enum(['continue','rescan','retry-failed'])}).strict();
const safeErrors=new Set(['authorization','rate-limited','unavailable','rejected','not-found','invalid-response','invalid-record','token-store','credential-review']);
export function loadOptionalImportPlan(env:Record<string,string|undefined>){
 const path=env.SALES_ZOHO_IMPORT_PLAN_PATH;if(!path)return undefined;
 if(!isAbsolute(path)||!outsideCheckout(process.cwd(),resolve(path))||lstatSync(path).isSymbolicLink()||lstatSync(path).size>32000)
  throw new Error('Unsafe private import plan.');
 const canonical=realpathSync(path);
 if(canonical!==resolve(path)||!lstatSync(path).isFile())throw new Error('Unsafe private import plan.');
 for(let folder=dirname(canonical);;folder=dirname(folder)){
  if(existsSync(join(folder,'.git')))throw new Error('Import plans must be outside Git.');
  if(folder===parse(folder).root)break;
 }
 return importPlanSchema.parse(JSON.parse(readFileSync(path,'utf8')));
}
export interface ImportServiceOptions {
 identity:SalesIdentityStore;policy:ImportPolicy;plan?:OperationalImportPlan;connection?:ZohoConnection;
 preview?:()=>ImportPreviewScenario;comparison?:()=>{actual:OperationalComparison;reference:OperationalComparison};
 now?:()=>number;configurationError?:boolean;
 executionControl?:{maxTotalChunks:number;initialOnly?:boolean};
}
export class OperationalImportService {
 private store:SourceBoundFinancialStore|undefined;
 private running=false;
 private historyRunning=false;
 private now:()=>number;
 constructor(private options:ImportServiceOptions){
  this.now=options.now??Date.now;
  if(options.executionControl&&(!Number.isSafeInteger(options.executionControl.maxTotalChunks)||options.executionControl.maxTotalChunks<1))
   throw Error('A positive cumulative chunk limit is required.');
 }
 canReview(token:string){try{this.options.identity.tenant.readinessAdministrator(token);return true;}catch{return false;}}
 private credentialsSource(){
  const p=this.options.plan;if(!p)throw new ApiError(403,'A separately approved private import plan is required.');
  return {tenantId:p.tenantId,organizationId:p.organizationId,connectionReference:p.connectionReference,kind:'live' as const};
 }
 async readiness(token:string):Promise<ImportReadiness>{
  const {identity,policy,plan,connection}=this.options,review=identity.tenant.readinessAdministrator(token);
  const blockers:string[]=[];
  if(!policy.enabled)blockers.push('live-import-capability-disabled');
  if(!plan)blockers.push('approved-private-plan-missing');
  if(this.options.configurationError)blockers.push('private-import-configuration-invalid');
  if(!review.eligible)blockers.push('real-company-membership-required');
  if(review.bindingState!=='approved')blockers.push('approved-tenant-binding-required');
  let connectionState='not-configured';
  if(connection){try{connectionState=(await connection.status()).connection;}catch{connectionState='storage-error';}}
  if(!['connected','authorization-saved'].includes(connectionState))blockers.push('existing-connection-authorization-required');
  if(plan){
   try{identity.tenant.authorizeImport({sessionToken:token},this.credentialsSource(),plan,policy);}catch{blockers.push('separate-execution-approval-required');}
   try{validateImportStorage(plan);}catch{blockers.push('approved-private-storage-required');}
  }
  let state:Record<string,unknown>|undefined,run:Record<string,unknown>|undefined,paused=false,awaitingReview:number|null=null,chunksStarted=0;
  if(this.store&&plan&&review.tenantId===plan.tenantId){
   chunksStarted=Number(this.store.db.prepare("SELECT COUNT(*) AS n FROM reporting_import_events WHERE plan_digest=? AND event='chunk-started'").get(importPlanDigest(plan))?.n??0);
   state=this.store.db.prepare('SELECT * FROM reporting_sync_state WHERE organization_id=?').get(plan.tenantId);
   run=this.store.db.prepare('SELECT * FROM reporting_import_runs WHERE plan_digest=?').get(importPlanDigest(plan));
   paused=this.store.db.prepare('SELECT paused FROM reporting_operational_control WHERE tenant_id=?').get(plan.tenantId)?.paused===1;
   awaitingReview=Number(this.store.db.prepare('SELECT COUNT(DISTINCT invoice_id) AS count FROM reporting_operational_exceptions WHERE tenant_id=?').get(plan.tenantId)?.count??0);
  }
  if(!this.store&&plan&&review.eligible&&review.tenantId===plan.tenantId&&policy.digest===importPlanDigest(plan)){
   try{const metadata=readImportMetadata(plan);if(metadata){state=metadata.state;run=metadata.run;paused=metadata.paused;awaitingReview=metadata.awaitingReview;chunksStarted=metadata.chunksStarted;}}
   catch{blockers.push('import-checkpoint-metadata-unavailable');}
  }
  if(this.options.executionControl&&chunksStarted>=this.options.executionControl.maxTotalChunks)blockers.push('approved-chunk-budget-exhausted');
  if(paused)blockers.push('import-paused');
  if(this.running||this.historyRunning)blockers.push('import-already-running');
  const error=state?.last_error&&safeErrors.has(String(state.last_error))?String(state.last_error):null;
  return {source:'readiness',organizationId:'821729823',internalOrganization:review.eligible?review.tenantId:null,bindingState:review.bindingState,
   liveImportEnabled:policy.enabled,canExecute:blockers.length===0,blockers,connection:connectionState,from:'2026-10-01',
   through:plan?.through??new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(this.now())),
   limits:plan?{recordsPerChunk:plan.limits.recordsPerChunk,pagesPerChunk:plan.limits.pagesPerChunk,requestsPerChunk:plan.limits.requestsPerChunk}:null,
   lastSuccessfulSync:typeof state?.last_success_at==='number'?new Date(state.last_success_at).toISOString():null,
   checkpoint:typeof state?.next_page==='number'?state.next_page:null,processed:typeof run?.records_processed==='number'?run.records_processed:null,
   skipped:typeof run?.records_skipped==='number'?run.records_skipped:null,awaitingReview,errors:error?[error]:[],
   coverage:typeof run?.coverage==='string'?run.coverage:'not-started',freshness:typeof run?.last_chunk_at==='number'?new Date(run.last_chunk_at).toISOString():'not-observed',
   reconciliation:typeof run?.reconciliation_status==='string'?run.reconciliation_status:'not-reviewed',
   planId:plan&&review.eligible?importPlanDigest(plan):null,paused,
   ...(this.options.executionControl?{chunkBudget:{used:chunksStarted,maximum:this.options.executionControl.maxTotalChunks}}:{}),
   ...(this.options.executionControl&&!this.options.executionControl.initialOnly&&plan?{executionBatchLimit:Math.max(0,Math.min(plan.limits.chunksPerExecution,this.options.executionControl.maxTotalChunks-chunksStarted))}:{})};
 }
 reviewExceptions(token:string){
  const {identity,plan,policy}=this.options;
  if(!plan)throw new ApiError(403,'An approved import source is required for review.');
  identity.tenant.authorizeImport({sessionToken:token},this.credentialsSource(),plan,policy);
  const path=validateImportStorage(plan);
  if(!existsSync(path))return {items:[],truncated:false};
  const db=new DatabaseSync(path,{readOnly:true});
  try{
   const rows=db.prepare('SELECT invoice_id,category,at AS observed_at FROM reporting_operational_exceptions WHERE tenant_id=? ORDER BY invoice_id,category LIMIT 101').all(plan.tenantId);
   return {items:rows.slice(0,100).map(row=>({invoiceId:String(row.invoice_id),category:String(row.category),observedAt:Number(row.observed_at)})),truncated:rows.length>100};
  }finally{db.close();}
 }
 dryRun(token:string){
  this.options.identity.tenant.readinessAdministrator(token);
  if(!this.options.preview)throw new ApiError(503,'Synthetic preview source unavailable.');
  return previewOperationalImport(this.options.identity,token,this.options.preview(),this.now(),this.options.plan?.through);
 }
 reconcile(token:string){
  this.options.identity.tenant.readinessAdministrator(token);
  if(!this.options.comparison)return {source:'synthetic',status:'not-configured',reason:'An independent comparison fixture is required.'};
  const pair=this.options.comparison();
  if(pair.actual.source!=='synthetic'||pair.reference.source!=='synthetic')throw new ApiError(403,'Only a separately reviewed private comparison may use real records.');
  return {source:'synthetic',...reconcileOperationalSnapshots(pair.actual,pair.reference)};
 }
 approvalPacket(token:string){
  const review=this.options.identity.tenant.readinessAdministrator(token),plan=this.options.plan;
  return {organizationId:'821729823',internalOrganization:review.eligible?review.tenantId:null,
   operatorConfigured:!!plan&&plan.operatorId===review.actorId,executionApproved:this.options.policy.enabled,
   dateRange:{from:'2026-10-01',through:plan?.through??null},limits:plan?.limits??null,
   scopes:[...zohoScopes],endpoints:['GET /organizations','GET /invoices?page={page}&per_page=20&sort_column=date&sort_order=D',
    'GET /invoices/{id}','GET /items/{id} only when SKU is unresolved'],
   refresh:'Existing Accounts POST /oauth/v2/token, independently limited; no grant replacement.',
   storageConfigured:!!plan,fullHistory:'Automatic controlled pagination; no manual invoice selection required.',
   missingInputs:!plan?['canonical-company-tenant','approved-operator','membership-and-binding-review','private-storage-and-permissions',
    'exact-plan-digest-and-execution-reference','cumulative-GET/invoice/refresh-budgets','independent-count-or-coverage-evidence']:[],
   liveReporting:false,requiresSeparateApproval:true};
 }
 async execute(credentials:unknown,input:unknown){
  if(this.historyRunning)throw new ApiError(409,'An approved import batch is running.');
  return this.executeChunk(credentials,input);
 }
 async executeHistory(credentials:unknown,input:unknown){
  const selected=z.object({planId:z.string().regex(/^[a-f0-9]{64}$/),maxChunks:z.number().int().min(1).max(100)}).strict().parse(input);
  const plan=this.options.plan;
  if(!plan)throw new ApiError(403,'A separately approved import plan is required.');
  requireApprovedImportPlan(plan,this.options.policy,this.now());
  this.options.identity.tenant.authorizeImport(credentials,this.credentialsSource(),plan,this.options.policy);
  if(selected.maxChunks>plan.limits.chunksPerExecution)throw new ApiError(403,'The approved chunk invocation limit cannot be expanded.');
  if(this.historyRunning||this.running)throw new ApiError(409,'Import already running.');
  this.historyRunning=true;let requests=0,chunks=0,outcome='partial';
  try{
   while(chunks<selected.maxChunks){
    const result=await this.executeChunk(credentials,{planId:selected.planId,mode:'continue'});chunks++;requests+=result.requests;outcome=result.outcome;
    if(result.outcome!=='partial'||result.requests===0)break;
   }
   return {chunks,requests,outcome,liveReporting:false};
  }finally{this.historyRunning=false;}
 }
 private async executeChunk(credentials:unknown,input:unknown){
  const selected=request.parse(input),{identity,plan,policy,connection}=this.options;
  if(!plan||!connection)throw new ApiError(403,'Approved plan and existing Zoho connection required.');
  requireApprovedImportPlan(plan,policy,this.now());
  identity.tenant.authorizeImport(credentials,this.credentialsSource(),plan,policy);
  if(selected.planId!==importPlanDigest(plan))throw new ApiError(409,'Import plan changed; review preflight again.');
  if(selected.mode==='rescan'&&!plan.allowRescan)throw new ApiError(403,'A separately approved rescan policy is required.');
  if(this.options.executionControl?.initialOnly&&selected.mode!=='continue')throw new ApiError(403,'Only the separately approved initial chunk is allowed.');
  if(this.running)throw new ApiError(409,'Import already running.');
  this.running=true;
  try{
   this.store?.db.close();this.store=undefined;this.store=openLiveImportStore(identity,credentials,plan,policy);
   const engine=importEngine(identity,credentials,this.store,plan,policy,connection,this.now);
   const currentRun=importRun(this.store,plan);
   const lease=this.store.db.prepare('SELECT lease,lease_until FROM reporting_sync_state WHERE organization_id=?').get(plan.tenantId);
   if(currentRun.discovery_started_at===null&&(!lease?.lease||Number(lease.lease_until)<=this.now()))transaction(this.store.db,()=>{
    const previous=this.store!.db.prepare('SELECT plan FROM reporting_import_runs WHERE plan_digest<>? ORDER BY started_at DESC,rowid DESC LIMIT 1').get(importPlanDigest(plan));
    if(previous&&JSON.parse(String(previous.plan)).through!==plan.through){
     this.store!.db.prepare("UPDATE reporting_sync_state SET initial_done=0,next_page=1,status='idle' WHERE organization_id=?").run(plan.tenantId);
     this.store!.db.prepare('UPDATE reporting_operational_control SET generation=generation+1,last_page_date=NULL,last_scan_completed_at=NULL WHERE tenant_id=?').run(plan.tenantId);
    }
    this.store!.db.prepare('UPDATE reporting_import_runs SET discovery_started_at=? WHERE plan_digest=?').run(this.now(),importPlanDigest(plan));
   });
   const state=this.store.db.prepare('SELECT * FROM reporting_sync_state WHERE organization_id=?').get(plan.tenantId)!;
   const queued=Number(this.store.db.prepare('SELECT COUNT(*) AS count FROM reporting_sync_queue WHERE organization_id=?').get(plan.tenantId)!.count);
   if(selected.mode==='continue'&&state.initial_done===1&&!queued&&Number(importRun(this.store,plan).organization_verified)===1)return {outcome:'complete' as const,requests:0,liveReporting:false};
   if(this.options.executionControl)transaction(this.store.db,()=>{
    const db=this.store!.db,digest=importPlanDigest(plan);
    const started=Number(db.prepare("SELECT COUNT(*) AS n FROM reporting_import_events WHERE plan_digest=? AND event='chunk-started'").get(digest)!.n);
    if(started>=this.options.executionControl!.maxTotalChunks)throw new ApiError(403,'The approved cumulative chunk budget is exhausted.');
    const run=importRun(this.store!,plan);
    db.prepare('INSERT INTO reporting_import_events(plan_digest,event,at,category,inventory_requests,accounts_refreshes) VALUES(?,?,?,?,?,?)')
     .run(digest,'chunk-started',this.now(),'approved-execution',run.inventory_requests,run.accounts_refreshes);
   });
   if(selected.mode==='retry-failed'){
    const ids=this.store.db.prepare('SELECT invoice_id FROM reporting_sync_queue WHERE organization_id=? AND attempts>0 LIMIT 100').all(plan.tenantId).map(r=>String(r.invoice_id));
    engine.retryFailed(ids);
   }
   return {...await engine.run({mode:selected.mode==='retry-failed'?'changes':'scan',maxRecords:plan.limits.recordsPerChunk,
    maxPages:plan.limits.pagesPerChunk,maxRequests:plan.limits.requestsPerChunk}),liveReporting:false};
  }finally{this.running=false;}
 }
 pause(token:string,paused:boolean){
  const review=this.options.identity.tenant.readinessAdministrator(token),plan=this.options.plan;
  if(!this.store||!plan||review.tenantId!==plan.tenantId)throw new ApiError(409,'No authorized import store is open.');
  if(!paused)this.options.identity.tenant.authorizeImport({sessionToken:token},this.credentialsSource(),plan,this.options.policy);
  transaction(this.store.db,()=>{
   this.store!.db.prepare('UPDATE reporting_operational_control SET paused=?,execution_revision=execution_revision+1 WHERE tenant_id=?').run(Number(paused),plan.tenantId);
   if(paused)this.store!.db.prepare("UPDATE reporting_sync_state SET lease=NULL,lease_until=NULL,status=CASE WHEN status='running' THEN 'partial' ELSE status END WHERE organization_id=?").run(plan.tenantId);
  });
  return {paused,liveReporting:false};
 }
 close(){this.store?.db.close();this.store=undefined;}
}
