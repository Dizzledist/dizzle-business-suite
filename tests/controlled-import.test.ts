import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createHash} from 'node:crypto';
import {writeFileSync,existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {oauthFixtureEnv} from './fixtures/zoho-oauth';
import {createApi} from '../server/api';
import {importFixture} from './fixtures/operational-import';
import {OperationalImportService} from '../server/sales-crm/reporting/import-service';
import {importPlanDigest,importPlanSchema} from '../server/sales-crm/auth/import-policy';
import {loadControlledImport} from '../server/sales-crm/auth/controlled-import';
import {runtimeDatabases} from '../server/runtime-databases';
import {csrfToken} from '../server/sales-crm/auth/sessions';
import {liveFinancialCapabilities} from '../server/sales-crm/auth/tenant-authorization';
vi.setConfig({testTimeout:20000});
const cleanup:(()=>void|Promise<void>)[]=[];
beforeEach(()=>{vi.stubEnv('NODE_ENV','test');vi.stubEnv('SALES_CRM_ENABLED','true');vi.stubEnv('SALES_CRM_AUTH_ENABLED','true');vi.stubEnv('SALES_CRM_PASSWORD_ENABLED','true');});
afterEach(async()=>{for(const work of cleanup.splice(0).reverse())await work();vi.unstubAllEnvs();});
const limits={maxInventoryRequests:40,maxAccountsRefreshes:2,maxInvoices:10,recordsPerChunk:10,pagesPerChunk:1,requestsPerChunk:40,chunksPerExecution:1,transportRetries:0 as const};
async function fixture(){
 const f=await importFixture({now:Date.now(),limits,plan:{allowRescan:false,expectedEligibleInvoices:null,populationEvidenceReference:null}});
 cleanup.push(()=>f.close());return f;
}
function controlled(f:Awaited<ReturnType<typeof fixture>>){
 const service=new OperationalImportService({identity:f.identity,plan:f.plan,policy:f.policy,connection:f.connection,now:f.now,executionControl:{maxTotalChunks:1,initialOnly:true}});
 cleanup.push(()=>service.close());return service;
}
async function approvalFixture(){
 const f=await fixture(),at=Date.now();
 const plan=importPlanSchema.parse({...f.plan,tenantId:'dizzle-distribution',through:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(at)),createdAt:at-1000,expiresAt:at+3600000});
 const approval={version:1,checkpoint:'C',approved:true,planDigest:importPlanDigest(plan),approvalReference:plan.approvalReference,
  storageApprovalReference:plan.storageApprovalReference,operatorId:plan.operatorId,tenantId:plan.tenantId,organizationId:plan.organizationId,
  approvedAt:at-1000,expiresAt:at+3600000,storageProtection:'owner-only-unencrypted-explicitly-accepted',maxTotalChunks:1,enableFinancialAccess:false};
 // Fictional B evidence only; deliberately expired B action window does not revoke its completed binding.
 const company={version:1,checkpoint:'B',approved:true,operatorId:plan.operatorId,tenantId:plan.tenantId,name:'Dizzle Distribution',organizationId:plan.organizationId,
  companyEmailReference:'fictional-email',provisioningReference:'fictional-provision',bindingReference:'fictional-binding',
  approvedAt:at-90000000,expiresAt:at-86400000,addExistingAdministrator:true,preserveHome:true,bindExistingConnection:true,enableFinancialAccess:false};
 const paths={plan:join(f.folder,'plan.json'),approval:join(f.folder,'approval.json'),company:join(f.folder,'company.json')};
 const save=()=>{writeFileSync(paths.plan,JSON.stringify(plan));writeFileSync(paths.approval,JSON.stringify(approval));writeFileSync(paths.company,JSON.stringify(company));};
 save();
 const env={SALES_DATABASE_STARTUP_MODE:'controlled',SALES_IDENTITY_DATABASE_PATH:f.identityPath,SALES_REPORTING_ENABLED:'false',
  SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',
  ZOHO_ENABLED:'true',SALES_ZOHO_LIVE_IMPORT_ENABLED:'true',SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'true',
  SALES_CONTROLLED_IMPORT_APPROVAL_PATH:paths.approval,SALES_COMPANY_APPROVAL_PATH:paths.company,
  SALES_ZOHO_IMPORT_PLAN_PATH:paths.plan,SALES_ZOHO_IMPORT_APPROVED_DIGEST:importPlanDigest(plan),SALES_ZOHO_IMPORT_APPROVAL_REFERENCE:plan.approvalReference,
  SALES_ZOHO_TENANT_ID:plan.tenantId,SALES_ZOHO_APPROVAL_REFERENCE:company.bindingReference,SALES_ZOHO_CONNECTION_REFERENCE:plan.connectionReference,
  SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE:company.provisioningReference};
 return {f,plan,approval,company,paths,env,at,save};
}
describe('Controlled first import approval gate',()=>{
 it('accepts only a matching approved private plan, independent storage decision and completed B binding',async()=>{
  const t=await approvalFixture();expect(loadControlledImport(t.env,t.at)).toEqual({maxTotalChunks:1,initialOnly:true});
  expect(runtimeDatabases(t.env)).toMatchObject({reportingEnabled:false,controlledImport:{maxTotalChunks:1,initialOnly:true}});
  expect(t.f.calls).toHaveLength(0);expect(t.f.tokenLoads).toBe(0);expect(existsSync(t.f.path)).toBe(false);
 });
 it('rejects pending or absent C approval even when all environment switches are enabled',async()=>{
  const t=await approvalFixture();writeFileSync(t.paths.approval,JSON.stringify({...t.approval,approved:false}));
  expect(()=>loadControlledImport(t.env,t.at)).toThrow();
  expect(()=>loadControlledImport({...t.env,SALES_CONTROLLED_IMPORT_APPROVAL_PATH:undefined},t.at)).toThrow();
  expect(t.f.calls).toHaveLength(0);expect(existsSync(t.f.path)).toBe(false);
 });
 it('rejects changed plan, operator, binding, storage approval and expired/not-yet-valid envelopes',async()=>{
  const t=await approvalFixture();
  for(const patch of [{planDigest:'0'.repeat(64)},{operatorId:'different-user'},{storageApprovalReference:'different-storage'},
   {approvedAt:t.at+1},{expiresAt:t.at-1},{expiresAt:t.at+1000},{enableFinancialAccess:true},{maxTotalChunks:2}]){
   writeFileSync(t.paths.approval,JSON.stringify({...t.approval,...patch}));expect(()=>loadControlledImport(t.env,t.at)).toThrow();
  }
  t.save();expect(()=>loadControlledImport({...t.env,SALES_ZOHO_APPROVAL_REFERENCE:'other-binding'},t.at)).toThrow();
  expect(()=>loadControlledImport({...t.env,SALES_ZOHO_CONNECTION_REFERENCE:'other-grant'},t.at)).toThrow();
  writeFileSync(t.paths.plan,JSON.stringify({...t.plan,through:'2026-11-17'}));expect(()=>loadControlledImport(t.env,t.at)).toThrow();
 });
 it('rejects every expansion of the first-import limits even with a matching replacement digest',async()=>{
  const t=await approvalFixture();
  for(const patch of [{maxInventoryRequests:41},{maxAccountsRefreshes:3},{maxInvoices:11},{recordsPerChunk:11},
   {pagesPerChunk:2},{requestsPerChunk:41},{chunksPerExecution:2},{transportRetries:1}]){
   const plan=importPlanSchema.parse({...t.plan,limits:{...t.plan.limits,...patch}}),digest=importPlanDigest(plan);
   writeFileSync(t.paths.plan,JSON.stringify(plan));writeFileSync(t.paths.approval,JSON.stringify({...t.approval,planDigest:digest}));
   expect(()=>loadControlledImport({...t.env,SALES_ZOHO_IMPORT_APPROVED_DIGEST:digest},t.at)).toThrow();
  }
  t.save();
  for(const patch of [{SALES_REPORTING_ENABLED:'true'},{SALES_TENANT_AUTHORIZATION_ENABLED:'true'},{ZOHO_ENABLED:'false'},
   {SALES_CRM_PASSWORD_ENABLED:'false'},{SALES_DATABASE_STARTUP_MODE:'guarded'}])
   expect(()=>runtimeDatabases({...t.env,...patch})).toThrow();
 });
});
it('starts the real controlled server entry with fictional files, no reporting initialization and no alternate provider routes',async()=>{
 const t=await approvalFixture(),probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
 const port=(probe.address() as {port:number}).port;await new Promise<void>(r=>probe.close(()=>r()));
 const trap=join(t.f.folder,'deny-network.mjs'),sentinel=join(t.f.folder,'unexpected-provider-read');
 writeFileSync(trap,"import {writeFileSync} from 'node:fs';globalThis.fetch=async()=>{writeFileSync("+JSON.stringify(sentinel)+",'blocked');throw Error('Provider requests forbidden in startup test.');};");
 const env:Record<string,string>={};
 for(const key of ['PATH','Path','SystemRoot','SYSTEMROOT','USERPROFILE','APPDATA','LOCALAPPDATA','TEMP','TMP','windir','PATHEXT'])
  if(process.env[key])env[key]=process.env[key]!;
 Object.assign(env,oauthFixtureEnv,t.env,{NODE_ENV:'development',ZOHO_TOKEN_STORE_PATH:join(t.f.folder,'absent-grant.enc'),
  DIZZLE_API_PORT:String(port),DIZZLE_WEB_PORT:'5173'});
 const child=spawn(process.execPath,['--import',pathToFileURL(trap).href,'--import','tsx','server/index.ts'],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','ignore','pipe']});
 let startupError='';child.stderr?.setEncoding('utf8');child.stderr?.on('data',chunk=>{startupError+=String(chunk);});
 const exited=once(child,'exit');
 cleanup.push(async()=>{if(child.exitCode===null){child.kill();await exited;}});
 const base='http://127.0.0.1:'+port;
 let healthy=false;for(let n=0;n<80;n++){
  if(child.exitCode!==null)throw Error('Fictional controlled startup failed: '+startupError);
  try{healthy=(await fetch(base+'/api/health')).ok;}catch{/* Child has not started listening. */}
  if(healthy)break;await new Promise(r=>setTimeout(r,100));
 }
 expect(healthy).toBe(true);
 const headers={Cookie:'__Host-dizzle_sales_session='+t.f.admin};
 expect((await fetch(base+'/api/integrations/zoho/status')).status).toBe(404);
 expect((await fetch(base+'/api/sales-crm/reporting',{headers})).status).toBe(503);
 const ready=await fetch(base+'/api/sales-crm/operational-import',{headers});expect(ready.status).toBe(200);
 expect(await ready.json()).toMatchObject({canExecute:false});
 expect(existsSync(t.f.path)).toBe(false);expect(existsSync(sentinel)).toBe(false);
});
describe('Persistent bounded execution through the existing import service',()=>{
 it('persists one started chunk, blocks repeated execution across restart, and exposes metadata without invoice content',async()=>{
  const f=await fixture(),s=controlled(f),request={planId:importPlanDigest(f.plan),mode:'continue'};
  expect(await s.execute({sessionToken:f.admin},request)).toMatchObject({outcome:'partial',liveReporting:false});
  const calls=f.calls.length,bytes=readFileSync(f.path);
  const ready=await s.readiness(f.admin);expect(ready).toMatchObject({canExecute:false,chunkBudget:{used:1,maximum:1}});
  expect(ready.blockers).toContain('approved-chunk-budget-exhausted');s.close();
  const restarted=controlled(f);expect(await restarted.readiness(f.admin)).toMatchObject({chunkBudget:{used:1,maximum:1}});
  expect(readFileSync(f.path)).toEqual(bytes);
  await expect(restarted.execute({sessionToken:f.admin},request)).rejects.toThrow('chunk budget');expect(f.calls).toHaveLength(calls);
  const run=f.read(db=>db.prepare('SELECT * FROM reporting_import_runs').get()!);
  expect(Number(run.inventory_requests)).toBeLessThanOrEqual(40);expect(Number(run.unique_invoices)).toBeLessThanOrEqual(10);
  expect(Number(run.accounts_refreshes)).toBeLessThanOrEqual(2);
  expect(f.read(db=>db.prepare("SELECT COUNT(*) AS n FROM reporting_import_events WHERE event='chunk-started'").get()!.n)).toBe(1);
  expect(Object.values(liveFinancialCapabilities).every(v=>v===false)).toBe(true);
  expect(JSON.stringify(ready)).not.toMatch(/synthetic-access|refresh_token|invoice_number|customer_name|snapshot/);
 });
 it('consumes the chunk on a failed organization check, preventing an unapproved network retry',async()=>{
  const f=await fixture(),s=controlled(f),request={planId:importPlanDigest(f.plan),mode:'continue'};f.wrongOrganization();
  expect(await s.execute({sessionToken:f.admin},request)).toMatchObject({outcome:'failed'});
  const n=f.calls.length;await expect(s.execute({sessionToken:f.admin},request)).rejects.toThrow('chunk budget');
  expect(f.calls).toHaveLength(n);expect(f.read(db=>db.prepare('SELECT COUNT(*) AS n FROM reporting_operational_invoices').get()!.n)).toBe(0);
 });
 it('rejects retry/rescan and unauthorized actors before provider access or reporting initialization',async()=>{
  const f=await fixture(),s=controlled(f),planId=importPlanDigest(f.plan);
  for(const mode of ['retry-failed','rescan'])await expect(s.execute({sessionToken:f.admin},{planId,mode})).rejects.toThrow();
  await expect(s.execute({sessionToken:f.tokens.get('North representative')},{planId,mode:'continue'})).rejects.toThrow();
  expect(f.calls).toHaveLength(0);expect(f.tokenLoads).toBe(0);expect(existsSync(f.path)).toBe(false);
 });
 it('fences simultaneous executions from separate service instances using the append-only database audit',async()=>{
  const f=await fixture(),first=controlled(f),second=controlled(f);let arrived=()=>{},release=()=>{};
  const pending=new Promise<void>(r=>{release=r;}),arrival=new Promise<void>(r=>{arrived=r;});let onceOnly=true;
  f.data.setBeforeRead(async()=>{if(onceOnly){onceOnly=false;arrived();await pending;}});
  const request={planId:importPlanDigest(f.plan),mode:'continue'},running=first.execute({sessionToken:f.admin},request);await arrival;
  try{await expect(second.execute({sessionToken:f.admin},request)).rejects.toThrow('chunk budget');}finally{release();}
  await running;expect(f.read(db=>db.prepare("SELECT COUNT(*) AS n FROM reporting_import_events WHERE event='chunk-started'").get()!.n)).toBe(1);
 });
 it('keeps financial routes unavailable while allowing existing authenticated import controls with CSRF',async()=>{
  const f=await fixture(),s=controlled(f);vi.stubEnv('SALES_OPERATIONAL_IMPORT_PANEL_ENABLED','true');
  const probe=createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');const port=(probe.address() as {port:number}).port;
  await new Promise<void>(r=>probe.close(()=>r()));
  const server=createApi(undefined,undefined,undefined,f.identity,{passwords:f.passwords,imports:s,reportingDisabled:true,ports:{api:port,web:5173}});
  server.listen(port,'127.0.0.1');await once(server,'listening');cleanup.push(()=>new Promise<void>(r=>server.close(()=>r())));
  const base='http://127.0.0.1:'+(server.address() as {port:number}).port,headers={Cookie:'__Host-dizzle_sales_session='+f.admin};
  const root='/api/sales-crm/operational-import';
  expect((await fetch(base+root,{headers})).status).toBe(200);
  expect((await fetch(base+'/api/sales-crm/reporting/dashboard',{headers})).status).toBe(503);
  const body=JSON.stringify({planId:importPlanDigest(f.plan),mode:'continue'});
  expect((await fetch(base+root+'/execute',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body})).status).toBe(403);
  expect(f.calls).toHaveLength(0);
  expect((await fetch(base+root+'/execute',{method:'POST',headers:{...headers,Origin:base,'X-CSRF-Token':csrfToken(f.admin),'Content-Type':'application/json'},body})).status).toBe(200);
  expect((await fetch(base+root+'/execute',{method:'POST',headers:{...headers,Origin:base,'X-CSRF-Token':csrfToken(f.admin),'Content-Type':'application/json'},body})).status).toBe(403);
 });
});


async function expandedApprovalFixture(){
 const t=await approvalFixture(),priorPlanDigest=importPlanDigest(t.plan);
 const plan=importPlanSchema.parse({...t.plan,approvalReference:'fictional-expanded-import',limits:{
  maxInventoryRequests:1000,maxAccountsRefreshes:10,maxInvoices:500,recordsPerChunk:25,pagesPerChunk:2,
  requestsPerChunk:100,chunksPerExecution:3,transportRetries:1}});
 const validationPath=join(t.f.folder,'initial-validation.json'),backupManifestPath=join(t.f.folder,'initial-backup.json'),backup=join(t.f.folder,'synthetic-backup');
 writeFileSync(backup,'Fictional backup fixture, never actual identity or financial records.');
 const proof={planDigest:priorPlanDigest,readOnlyVerification:true,sourceOrganizationVerified:true,
  actualInvoiceSnapshots:10,comparisonFindings:0,duplicates:0,budget:{inventoryAttempts:12,refreshAttempts:1,distinctInvoiceDetails:10,chunks:1},financialDisplayEnabled:false};
 const manifest={verified:true,planDigest:priorPlanDigest,source:plan.storagePath,backup,
  backupSha256:createHash('sha256').update(readFileSync(backup)).digest('hex')};
 const approval={...t.approval,checkpoint:'D',maxTotalChunks:3,planDigest:importPlanDigest(plan),approvalReference:plan.approvalReference,priorPlanDigest,validationPath,backupManifestPath};
 writeFileSync(validationPath,JSON.stringify(proof));writeFileSync(backupManifestPath,JSON.stringify(manifest));
 writeFileSync(t.paths.plan,JSON.stringify(plan));writeFileSync(t.paths.approval,JSON.stringify(approval));
 const env={...t.env,SALES_ZOHO_IMPORT_APPROVED_DIGEST:importPlanDigest(plan),SALES_ZOHO_IMPORT_APPROVAL_REFERENCE:plan.approvalReference};
 return {...t,plan,proof,manifest,approval,env,backup};
}
describe('Separately approved bounded historical continuation',()=>{
 it('requires a new D envelope, matching initial validation and intact private backup, without provider reads',async()=>{
  const t=await expandedApprovalFixture();
  expect(loadControlledImport(t.env,t.at)).toEqual({maxTotalChunks:3,initialOnly:false});
  expect(t.f.calls).toHaveLength(0);expect(t.f.tokenLoads).toBe(0);
  for(const patch of [{approved:false},{checkpoint:'C'},{priorPlanDigest:'0'.repeat(64)},{maxTotalChunks:101},{enableFinancialAccess:true}]){
   writeFileSync(t.paths.approval,JSON.stringify({...t.approval,...patch}));expect(()=>loadControlledImport(t.env,t.at)).toThrow();
  }
  writeFileSync(t.paths.approval,JSON.stringify(t.approval));
  for(const patch of [{comparisonFindings:1},{actualInvoiceSnapshots:0},{sourceOrganizationVerified:false},{duplicates:1},{planDigest:'1'.repeat(64)}]){
   writeFileSync(t.approval.validationPath,JSON.stringify({...t.proof,...patch}));expect(()=>loadControlledImport(t.env,t.at)).toThrow();
  }
  writeFileSync(t.approval.validationPath,JSON.stringify(t.proof));
  writeFileSync(t.backup,'Changed fictional backup');expect(()=>loadControlledImport(t.env,t.at)).toThrow();
  expect(t.f.calls).toHaveLength(0);
 });
 it('rejects expanded limits, old approval reuse and mismatched source backup even with replacement digests',async()=>{
  const t=await expandedApprovalFixture();
  for(const patch of [{maxInventoryRequests:1001},{maxAccountsRefreshes:11},{maxInvoices:501},{recordsPerChunk:26},{pagesPerChunk:3},
   {requestsPerChunk:101},{chunksPerExecution:4},{transportRetries:2}]){
   const next=importPlanSchema.parse({...t.plan,limits:{...t.plan.limits,...patch}}),digest=importPlanDigest(next);
   writeFileSync(t.paths.plan,JSON.stringify(next));writeFileSync(t.paths.approval,JSON.stringify({...t.approval,planDigest:digest}));
   expect(()=>loadControlledImport({...t.env,SALES_ZOHO_IMPORT_APPROVED_DIGEST:digest},t.at)).toThrow();
  }
  writeFileSync(t.paths.plan,JSON.stringify(t.plan));writeFileSync(t.paths.approval,JSON.stringify(t.approval));
  writeFileSync(t.approval.backupManifestPath,JSON.stringify({...t.manifest,source:join(t.f.folder,'wrong-source.sqlite')}));
  expect(()=>loadControlledImport(t.env,t.at)).toThrow();expect(t.f.calls).toHaveLength(0);
 });
 it('resumes the first queue with the same engine, caps a history batch across restarts, and preserves existing snapshots',async()=>{
  const f=await fixture(),first=controlled(f);await first.execute({sessionToken:f.admin},{planId:importPlanDigest(f.plan),mode:'continue'});first.close();
  const originalIds=f.read(db=>db.prepare('SELECT invoice_id FROM reporting_operational_invoices WHERE snapshot IS NOT NULL ORDER BY invoice_id').all()).map(r=>r.invoice_id);
  const plan=importPlanSchema.parse({...f.plan,approvalReference:'fictional-history-run',limits:{...f.plan.limits,maxInventoryRequests:1000,maxAccountsRefreshes:10,maxInvoices:500,
   recordsPerChunk:2,pagesPerChunk:1,requestsPerChunk:100,chunksPerExecution:3,transportRetries:1}});
  const policy=(await import('../server/sales-crm/auth/import-policy')).loadImportPolicy({SALES_ZOHO_LIVE_IMPORT_ENABLED:'true',
   SALES_ZOHO_IMPORT_APPROVED_DIGEST:importPlanDigest(plan),SALES_ZOHO_IMPORT_APPROVAL_REFERENCE:plan.approvalReference});
  const options={identity:f.identity,plan,policy,connection:f.connection,now:f.now,executionControl:{maxTotalChunks:3,initialOnly:false}};
  const s=new OperationalImportService(options);cleanup.push(()=>s.close());
  expect(await s.readiness(f.admin)).toMatchObject({executionBatchLimit:3,chunkBudget:{used:0,maximum:3}});
  await expect(s.executeHistory({sessionToken:f.tokens.get('North representative')},{planId:importPlanDigest(plan),maxChunks:3})).rejects.toThrow();
  const result=await s.executeHistory({sessionToken:f.admin},{planId:importPlanDigest(plan),maxChunks:3});
  expect(result).toMatchObject({chunks:3,liveReporting:false});
  expect(await s.readiness(f.admin)).toMatchObject({canExecute:false,executionBatchLimit:0,chunkBudget:{used:3,maximum:3},coverage:'incomplete'});
  const after=f.read(db=>db.prepare('SELECT invoice_id FROM reporting_operational_invoices WHERE snapshot IS NOT NULL').all()).map(r=>r.invoice_id);
  expect(originalIds.every(id=>after.includes(id))).toBe(true);expect(new Set(after).size).toBe(after.length);
  const calls=f.calls.length;s.close();const restarted=new OperationalImportService(options);cleanup.push(()=>restarted.close());
  await expect(restarted.executeHistory({sessionToken:f.admin},{planId:importPlanDigest(plan),maxChunks:1})).rejects.toThrow('chunk budget');
  expect(f.calls).toHaveLength(calls);expect(Object.values(liveFinancialCapabilities).every(v=>v===false)).toBe(true);
 });
});
