import {afterEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync,backup} from 'node:sqlite';
import {fork,spawn,type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {createSyntheticReporting} from '../server/sales-crm/reporting/demo';
import {closeSync,copyFileSync,existsSync,mkdtempSync,openSync,readFileSync,realpathSync,renameSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {openSqliteDatabase} from '../server/sqlite';
import {openSalesIdentity,SalesIdentityStore} from '../server/sales-crm/auth/store';
import {createPasswordAuth} from '../server/sales-crm/auth/passwords';
import {newSessionToken,sessionDigest} from '../server/sales-crm/auth/sessions';
import {financialCapabilities} from '../shared/tenant-authorization';
import {importPlanDigest,importPlanSchema,loadImportPolicy} from '../server/sales-crm/auth/import-policy';
import {fixturePassword} from './fixtures/tenant-authorization';

vi.setConfig({testTimeout:20000});
const now=Date.parse('2026-11-17T20:00:00Z');
const migrations=['001-identity.sql','002-password-credentials.sql','003-zoho-binding.sql','004-tenant-authorization.sql','005-import-workload.sql']
 .map(name=>new URL('../server/sales-crm/auth/migrations/'+name,import.meta.url));
const oldTables=['sales_users','sales_user_zoho_mappings','sales_sessions','sales_identity_audit','sales_password_credentials',
 'sales_password_actions','sales_password_reset_requests','sales_password_rate_limits'];
const folders:string[]=[],handles:{close:()=>void}[]=[];
function remember<T extends {close:()=>void}>(value:T):T{handles.push(value);return value;}
function hashFile(path:string){return createHash('sha256').update(readFileSync(path)).digest('hex');}
function oldFingerprint(db:DatabaseSync){
 return createHash('sha256').update(JSON.stringify(oldTables.map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]))).digest('hex');
}
function rows(db:DatabaseSync,table:string){return Number(db.prepare('SELECT COUNT(*) AS count FROM '+table).get()!.count);}
function latest(path:string,policy?:Parameters<typeof openSalesIdentity>[2]){
 return remember(openSalesIdentity(path,()=>now,policy,financialCapabilities));
}
async function seedVersionTwo(){
 vi.stubEnv('NODE_ENV','test');
 const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-identity-rehearsal-')));folders.push(folder);
 const path=join(folder,'identity.sqlite'),db=openSqliteDatabase(path,migrations.slice(0,2));
 const identity=remember(new SalesIdentityStore(db,()=>now)),passwords=await createPasswordAuth(identity);
 const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Synthetic rehearsal administrator',email:'rehearsal-admin@example.test',department:'sales',team:null});
 await passwords.redeem('rehearsal-admin@example.test',setup.code,fixturePassword);
 const admin=await passwords.login('rehearsal-admin@example.test',fixturePassword),adminId=identity.resolveSession(admin,false)!.id;
 for(const [name,email,role] of [['Synthetic rehearsal representative','rehearsal-rep@example.test','sales_rep'],
  ['Synthetic rehearsal manager','rehearsal-manager@example.test','sales_manager']] as const){
  const issued=identity.invitePasswordEmployee(admin,{name,email,role,team:'north',department:'sales'});
  await passwords.redeem(email,issued.code,fixturePassword);
 }
 identity.invitePasswordEmployee(admin,{name:'Synthetic pending employee',email:'rehearsal-pending@example.test',role:'sales_rep',team:null,department:'sales'});
 const people=identity.directory(admin,true).users;
 const rep=people.find(p=>p.email==='rehearsal-rep@example.test')!,manager=people.find(p=>p.email==='rehearsal-manager@example.test')!;
 identity.setZohoMapping(admin,rep.id,{salespersonId:'751',verificationReference:'synthetic-legacy-map'});
 identity.setZohoMapping(admin,manager.id,{salespersonId:'752',verificationReference:'synthetic-legacy-map'});
 const expired=newSessionToken(),nonPassword=newSessionToken();
 db.prepare('INSERT INTO sales_sessions VALUES(?,?,?,?,?,?)').run(sessionDigest(expired),adminId,now-3600000,now-3600000,now-1,1);
 db.prepare('INSERT INTO sales_sessions VALUES(?,?,?,?,?,?)').run(sessionDigest(nonPassword),adminId,now,now,now+3600000,0);
 db.prepare('INSERT INTO sales_password_reset_requests VALUES(?,?)').run(rep.id,now);
 db.prepare('INSERT INTO sales_password_rate_limits VALUES(?,?,?)').run('synthetic-rehearsal-attempt',1,now+60000);
 const fingerprint=oldFingerprint(db);
 expect(db.prepare('PRAGMA user_version').get()!.user_version).toBe(2);
 identity.close();
 return {folder,path,admin,adminId,rep,manager,people,expired,nonPassword,fingerprint};
}
afterEach(()=>{
 for(const handle of handles.splice(0).reverse()){try{handle.close();}catch{/* Already explicitly closed. */}}
 for(const folder of folders.splice(0)){
  if(dirname(folder)!==realpathSync(tmpdir())||!basename(folder).startsWith('dizzle-identity-rehearsal-'))throw Error('Unsafe rehearsal cleanup.');
  rmSync(folder,{recursive:true,force:true});
 }
 vi.unstubAllEnvs();
});
describe('Schema-2 identity upgrade rehearsal with fictional credentials only',()=>{
 it('preserves every legacy row, administrator identity, password hash, session and salesperson mapping through versions 3–5',async()=>{
  const f=await seedVersionTwo(),identity=latest(f.path),db=remember(new DatabaseSync(f.path,{readOnly:true}));
  expect(db.prepare('PRAGMA user_version').get()!.user_version).toBe(5);
  expect(oldFingerprint(db)).toBe(f.fingerprint);
  expect(identity.resolveSession(f.admin,false)).toMatchObject({id:f.adminId,organization_id:'demo-o1',role:'admin',status:'active',password_authenticated:1});
  expect(db.prepare('SELECT origin,role,status,team_id FROM sales_memberships WHERE user_id=? AND organization_id=?').get(f.adminId,'demo-o1'))
   .toMatchObject({origin:'home',role:'admin',status:'active',team_id:null});
  expect(rows(db,'sales_users')).toBe(4);expect(rows(db,'sales_memberships')).toBe(4);
  expect(rows(db,'sales_salesperson_owners')).toBe(2);expect(rows(db,'sales_user_zoho_mappings')).toBe(2);
  expect(db.prepare("SELECT source_kind FROM sales_organizations WHERE id='demo-o1'").get()!.source_kind).toBe('unclassified');
  expect(rows(db,'sales_binding_events')).toBe(0);expect(rows(db,'sales_import_workload_context')).toBe(0);
  expect(db.prepare("SELECT COUNT(*) AS count FROM sales_organizations WHERE source_kind='live'").get()!.count).toBe(0);
  expect(db.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok');
  expect(db.prepare('PRAGMA foreign_key_check').all()).toHaveLength(0);
  const passwords=await createPasswordAuth(identity),signed=await passwords.login('rehearsal-admin@example.test',fixturePassword);
  expect(identity.resolveSession(signed,false)?.id).toBe(f.adminId);
  expect(identity.resolveSession(f.admin,false)?.id).toBe(f.adminId);
 });
 it('skips applied versions on repeat opens; safely reapplies migrations 4/5 without duplicate projection; rejects raw replay of migration 3',async()=>{
  const f=await seedVersionTwo();latest(f.path).close();latest(f.path).close();latest(f.path).close();
  const db=remember(new DatabaseSync(f.path));
  expect(oldFingerprint(db)).toBe(f.fingerprint);
  for(const url of migrations.slice(3)){db.exec(readFileSync(url,'utf8'));db.exec(readFileSync(url,'utf8'));}
  expect(rows(db,'sales_organizations')).toBe(1);expect(rows(db,'sales_memberships')).toBe(4);
  expect(rows(db,'sales_salesperson_owners')).toBe(2);expect(oldFingerprint(db)).toBe(f.fingerprint);
  expect(()=>db.exec(readFileSync(migrations[2],'utf8'))).toThrow('already exists');
  expect(db.prepare('PRAGMA user_version').get()!.user_version).toBe(5);
  expect(rows(db,'sales_zoho_bindings')).toBe(0);
 });
 it('preserves session rows without extending expired or non-password sessions',async()=>{
  const f=await seedVersionTwo(),identity=latest(f.path),db=remember(new DatabaseSync(f.path,{readOnly:true}));
  expect(oldFingerprint(db)).toBe(f.fingerprint);
  expect(identity.resolveSession(f.expired,false)).toBeUndefined();
  expect(identity.resolveSession(f.nonPassword,false)?.password_authenticated).toBe(0);
  expect(identity.resolveSession(f.admin,false)?.password_authenticated).toBe(1);
  expect(oldFingerprint(db)).toBe(f.fingerprint);
  const later=remember(new SalesIdentityStore(remember(new DatabaseSync(f.path)),()=>now+31*60000));
  expect(later.resolveSession(f.admin,false)).toBeUndefined();
  expect(rows(db,'sales_sessions')).toBe(3);
 });
 it('supports new membership, binding, stable salesperson and import workload controls after the fictional upgrade while live financial reads remain denied',async()=>{
  const f=await seedVersionTwo(),policy={tenantId:'migration-rehearsal-company',approvalReference:'synthetic-binding-review',
   connectionReference:'existing-zoho-readonly',provisioningApprovalReference:'synthetic-provisioning-review'};
  let identity=latest(f.path,policy);
  const plan=identity.tenant.planProvisioning(f.admin,{name:'Fictional migration rehearsal company',kind:'live',reference:'synthetic-provision-input',
   members:f.people.filter(p=>p.status==='active').map(p=>({userId:p.id,role:p.role,team:p.team,status:'active',emailVerificationReference:'synthetic-email-evidence'}))});
  expect(()=>identity.tenant.applyProvisioning(f.admin,plan,{digest:plan.digest,reference:policy.provisioningApprovalReference})).toThrow('Separate');
  identity.close();identity=latest(f.path,{...policy,provisioningPlanDigest:plan.digest});
  expect(identity.tenant.applyProvisioning(f.admin,plan,{digest:plan.digest,reference:policy.provisioningApprovalReference})).toMatchObject({liveAccess:false,reloginRequired:true});
  expect(identity.resolveSession(f.admin,false)).toBeUndefined();
  const passwords=await createPasswordAuth(identity),token=await passwords.login('rehearsal-admin@example.test',fixturePassword);
  expect(identity.resolveSession(token,false)).toMatchObject({id:f.adminId,organization_id:'demo-o1',role:'admin'});
  identity.tenant.setMapping(token,{userId:f.rep.id,salespersonId:'751',verificationReference:'synthetic-company-map',expectedRevision:0});
  expect(()=>identity.tenant.setMapping(token,{userId:f.manager.id,salespersonId:'751',verificationReference:'synthetic-duplicate-map',expectedRevision:0})).toThrow('already belongs');
  expect(identity.changeZohoBinding(token,{action:'approve',expectedRevision:0,approvalReference:policy.approvalReference}).liveAccess).toBe(false);
  const source={tenantId:policy.tenantId,organizationId:'821729823' as const,connectionReference:policy.connectionReference,kind:'live' as const};
  for(const capability of financialCapabilities)expect(()=>identity.tenant.authorize({sessionToken:token},source,capability)).toThrow('disabled');
  const {kind:sourceKind,...importScope}=source;
  expect(sourceKind).toBe('live');
  const importPlan=importPlanSchema.parse({version:1,...importScope,operatorId:f.adminId,bindingRevision:1,
   from:'2026-10-01',through:'2026-11-17',storageRoot:f.folder,storagePath:join(f.folder,'reporting-never-opened.sqlite'),
   storageApprovalReference:'synthetic-storage-review',approvalReference:'synthetic-import-review',createdAt:now-1000,expiresAt:now+60000,
   limits:{maxInventoryRequests:40,maxAccountsRefreshes:2,maxInvoices:10,recordsPerChunk:10,pagesPerChunk:1,requestsPerChunk:40,chunksPerExecution:1,transportRetries:0},
   allowRescan:false,expectedEligibleInvoices:null,populationEvidenceReference:null});
  const importPolicy=loadImportPolicy({SALES_ZOHO_LIVE_IMPORT_ENABLED:'true',SALES_ZOHO_IMPORT_APPROVED_DIGEST:importPlanDigest(importPlan),
   SALES_ZOHO_IMPORT_APPROVAL_REFERENCE:importPlan.approvalReference});
  const worker=identity.tenant.issueImportWorkload(token,importPlan,importPolicy,10000);
  expect(identity.tenant.authorizeImport({workloadToken:worker},source,importPlan,importPolicy).userId).toBe(f.adminId);
  const db=remember(new DatabaseSync(f.path,{readOnly:true}));
  expect(rows(db,'sales_import_workload_context')).toBe(1);
  expect(db.prepare('SELECT plan_digest,source_kind FROM sales_import_workload_context').get()).toMatchObject({plan_digest:importPlanDigest(importPlan),source_kind:'live'});
  expect(String(db.prepare('SELECT token_digest FROM sales_financial_workloads').get()!.token_digest)===worker).toBe(false);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toHaveLength(0);
  identity.tenant.revokeWorkload(token,worker);
  expect(()=>identity.tenant.authorizeImport({workloadToken:worker},source,importPlan,importPolicy)).toThrow('workload');
  identity.changeZohoBinding(token,{action:'revoke',expectedRevision:1,approvalReference:policy.approvalReference});
  expect(()=>identity.tenant.authorizeImport({sessionToken:token},source,importPlan,importPolicy)).toThrow('binding');
 });
 it('rolls back the entire pending chain and user_version if a later migration fails, then allows a clean retry',async()=>{
  const f=await seedVersionTwo(),broken=join(f.folder,'broken-migration.sql');
  writeFileSync(broken,readFileSync(migrations[3],'utf8')+'\nSELECT * FROM deliberate_missing_rehearsal_table;');
  expect(()=>openSqliteDatabase(f.path,[...migrations.slice(0,3),pathToFileURL(broken),migrations[4]])).toThrow();
  const db=remember(new DatabaseSync(f.path,{readOnly:true}));
  expect(db.prepare('PRAGMA user_version').get()!.user_version).toBe(2);expect(oldFingerprint(db)).toBe(f.fingerprint);
  expect(db.prepare("SELECT name FROM sqlite_master WHERE name IN ('sales_zoho_bindings','sales_memberships','sales_import_workload_context')").all()).toHaveLength(0);
  const upgraded=latest(f.path);expect(upgraded.resolveSession(f.admin,false)?.id).toBe(f.adminId);
 });
 it('halts on a concurrent writer without committing partial schema changes',async()=>{
  const f=await seedVersionTwo(),writer=remember(new DatabaseSync(f.path));writer.exec('BEGIN IMMEDIATE');
  try{expect(()=>openSalesIdentity(f.path,()=>now)).toThrow('locked');}finally{writer.exec('ROLLBACK');}
  expect(writer.prepare('PRAGMA user_version').get()!.user_version).toBe(2);
  expect(oldFingerprint(writer)).toBe(f.fingerprint);
  expect(writer.prepare("SELECT name FROM sqlite_master WHERE name='sales_memberships'").all()).toHaveLength(0);
 });
 it('rehearses a closed-file backup, verified restore and matching old runtime on disposable data only',async()=>{
  const f=await seedVersionTwo(),backup=join(f.folder,'closed-v2-backup.sqlite'),quarantine=join(f.folder,'quarantined-v5.sqlite');
  copyFileSync(f.path,backup);const original=hashFile(f.path);expect(hashFile(backup)).toBe(original);
  const check=remember(new DatabaseSync(backup,{readOnly:true}));
  expect(check.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok');expect(check.prepare('PRAGMA foreign_key_check').all()).toHaveLength(0);check.close();
  latest(f.path).close();copyFileSync(f.path,quarantine);
  expect(()=>openSqliteDatabase(f.path,migrations.slice(0,2))).toThrow('Unsupported');
  copyFileSync(backup,f.path);expect(hashFile(f.path)).toBe(original);
  const restored=remember(new SalesIdentityStore(openSqliteDatabase(f.path,migrations.slice(0,2)),()=>now));
  const password=await createPasswordAuth(restored),signed=await password.login('rehearsal-admin@example.test',fixturePassword);
  expect(restored.resolveSession(signed,false)?.id).toBe(f.adminId);
  const q=remember(new DatabaseSync(quarantine,{readOnly:true}));expect(q.prepare('PRAGMA user_version').get()!.user_version).toBe(5);
 });
 it('rejects an unknown future version without changing the file or silently downgrading it',async()=>{
  const f=await seedVersionTwo(),db=remember(new DatabaseSync(f.path));db.exec('PRAGMA user_version=6');db.close();
  const before=hashFile(f.path);expect(()=>openSalesIdentity(f.path,()=>now)).toThrow('Unsupported');
  expect(hashFile(f.path)).toBe(before);
 });
});


async function stopOwnTestChild(child:ChildProcess){
 if(child.exitCode!==null||child.signalCode!==null)return;
 const stopped=once(child,'exit');child.kill();await stopped;
}
async function freePort(){
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 const port=(server.address() as {port:number}).port;await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));return port;
}
describe('Final SQLite-consistent backup and actual runtime-entry rehearsal',()=>{
 it('uses the installed SQLite backup API to include committed WAL content from a read-only source',async()=>{
  const f=await seedVersionTwo(),writer=remember(new DatabaseSync(f.path));
  writer.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0');
  writer.prepare('INSERT INTO sales_password_rate_limits VALUES(?,?,?)').run('synthetic-committed-wal',2,now+90000);
  expect(statSync(f.path+'-wal').size).toBeGreaterThan(0);
  const source=remember(new DatabaseSync(f.path,{readOnly:true}));source.exec('PRAGMA query_only=ON');
  const snapshot=join(f.folder,'consistent-backup.sqlite');
  closeSync(openSync(snapshot,'wx',0o600));
  expect(await backup(source,snapshot,{rate:1})).toBeGreaterThan(0);
  const saved=remember(new DatabaseSync(snapshot,{readOnly:true}));
  expect(saved.prepare('PRAGMA user_version').get()!.user_version).toBe(2);
  expect(saved.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok');
  expect(saved.prepare('PRAGMA foreign_key_check').all()).toHaveLength(0);
  expect(oldFingerprint(saved)).toBe(oldFingerprint(source));
  expect(saved.prepare("SELECT count FROM sales_password_rate_limits WHERE attempt_key='synthetic-committed-wal'").get()!.count).toBe(2);
 });
 it('restores a SQLite-consistent snapshot to a distinct disposable target and preserves original credential/session continuity',async()=>{
  const f=await seedVersionTwo(),source=remember(new DatabaseSync(f.path,{readOnly:true})),snapshot=join(f.folder,'recoverable.sqlite');
  await backup(source,snapshot);source.close();
  const expected=hashFile(snapshot);latest(f.path).close();
  const saved=remember(new DatabaseSync(snapshot,{readOnly:true})),restored=join(f.folder,'restored-v2.sqlite');
  await backup(saved,restored);saved.close();expect(hashFile(snapshot)).toBe(expected);
  const old=remember(new SalesIdentityStore(openSqliteDatabase(restored,migrations.slice(0,2)),()=>now));
  expect(old.resolveSession(f.admin,false)?.id).toBe(f.adminId);
  const password=await createPasswordAuth(old),signed=await password.login('rehearsal-admin@example.test',fixturePassword);
  expect(old.resolveSession(signed,false)?.id).toBe(f.adminId);
 });
 it('recovers schema 2 after abrupt termination of its own fictional uncommitted migration child',async()=>{
  const f=await seedVersionTwo(),entry=join(f.folder,'interrupted-rehearsal.mjs');
  const transactionUrl=pathToFileURL(join(process.cwd(),'server','sqlite.ts')).href;
  writeFileSync(entry,[
   'import {DatabaseSync} from "node:sqlite";',
   'import {readFileSync} from "node:fs";',
   'import {transaction} from '+JSON.stringify(transactionUrl)+';',
   'const db=new DatabaseSync(process.argv[2]);',
   'transaction(db,()=>{db.exec(readFileSync(process.argv[3],"utf8"));db.exec("PRAGMA user_version=3");',
   'process.send?.("inside-uncommitted-transaction");Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0);});'
  ].join('\n'));
  const child=fork(entry,[f.path,new URL(migrations[2]).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{
   cwd:f.folder,execArgv:['--import',pathToFileURL(join(process.cwd(),'node_modules','tsx','dist','loader.mjs')).href],
   stdio:['ignore','ignore','ignore','ipc'],
  });
  try{
   const message=await Promise.race([once(child,'message'),once(child,'exit').then(()=>{throw Error('Synthetic interruption child exited before its checkpoint.');})]);
   expect(message[0]).toBe('inside-uncommitted-transaction');
   await stopOwnTestChild(child);
   const recovered=remember(openSqliteDatabase(f.path,migrations.slice(0,2)));
   expect(recovered.prepare('PRAGMA user_version').get()!.user_version).toBe(2);
   expect(oldFingerprint(recovered)).toBe(f.fingerprint);expect(recovered.prepare('PRAGMA integrity_check').get()!.integrity_check).toBe('ok');
   recovered.close();expect(latest(f.path).resolveSession(f.admin,false)?.id).toBe(f.adminId);
  }finally{await stopOwnTestChild(child);}
 },30000);
 it('shows why a missing-path preflight is mandatory: read-only inspection refuses it while the normal initializer creates an empty store',async()=>{
  const f=await seedVersionTwo(),wrong=join(f.folder,'wrong-runtime-cwd','.sales-auth-private','identity.sqlite');
  expect(existsSync(wrong)).toBe(false);
  expect(()=>new DatabaseSync(wrong,{readOnly:true})).toThrow();expect(existsSync(wrong)).toBe(false);
  latest(wrong).close();const empty=remember(new DatabaseSync(wrong,{readOnly:true}));
  expect(rows(empty,'sales_users')).toBe(0);expect(empty.prepare('PRAGMA user_version').get()!.user_version).toBe(5);
  const original=remember(new DatabaseSync(f.path,{readOnly:true}));
  expect(original.prepare('PRAGMA user_version').get()!.user_version).toBe(2);expect(oldFingerprint(original)).toBe(f.fingerprint);
 });
 it('opens a fictional upgraded identity through the actual current server entry and correct cwd, with live routes disabled',async()=>{
  const f=await seedVersionTwo();latest(f.path).close();
  // Match the real relative path without any real file, symlink or secret.
  const identityDir=join(f.folder,'.sales-auth-private');const target=join(identityDir,'identity.sqlite');
  const {mkdirSync}=await import('node:fs');mkdirSync(identityDir);
  const original=remember(new DatabaseSync(f.path,{readOnly:true}));await backup(original,target);original.close();
  const reporting=await createSyntheticReporting({path:join(f.folder,'.sales-reporting-demo','invoices.sqlite'),now:()=>now});reporting.db.close();
  const api=await freePort(),web=await freePort();
  const child=spawn(process.execPath,['--import',pathToFileURL(join(process.cwd(),'node_modules','tsx','dist','loader.mjs')).href,join(process.cwd(),'server','index.ts')],{
   cwd:f.folder,env:{...process.env,NODE_ENV:'development',DIZZLE_API_PORT:String(api),DIZZLE_WEB_PORT:String(web),
    SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',ZOHO_ENABLED:'false',
    SALES_TENANT_AUTHORIZATION_ENABLED:'false',SALES_ZOHO_TENANT_ID:'',SALES_ZOHO_APPROVAL_REFERENCE:'',
    SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'false',SALES_ZOHO_LIVE_IMPORT_ENABLED:'false',SALES_ZOHO_IMPORT_PLAN_PATH:'',
    SALES_MANAGEMENT_ENGINE_ENABLED:'false',SALES_HISTORICAL_EVIDENCE_ENABLED:'false'},stdio:'ignore',
  });
  const base='http://127.0.0.1:'+api;
  try{
   let ready=false;
   for(let i=0;i<120;i++){
    if(child.exitCode!==null)throw Error('Fictional runtime failed to start.');
    try{ready=(await fetch(base+'/api/health')).ok;}catch{/* Test process is still starting. */}
    if(ready)break;await new Promise(resolve=>setTimeout(resolve,50));
   }
   expect(ready).toBe(true);
   const db=remember(new DatabaseSync(target,{readOnly:true}));expect(oldFingerprint(db)).toBe(f.fingerprint);db.close();
   const status=await fetch(base+'/api/sales-crm/auth/password/status');expect(await status.json()).toMatchObject({configured:true});
   const login=await fetch(base+'/api/sales-crm/auth/password/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({email:'rehearsal-admin@example.test',password:fixturePassword})});
   expect(login.status).toBe(200);
   const cookie=login.headers.get('set-cookie')!;
   expect(cookie.includes('__Host-dizzle_sales_session=')&&cookie.includes('HttpOnly')&&cookie.includes('Secure')&&cookie.includes('SameSite=Lax')).toBe(true);
   const session=await fetch(base+'/api/sales-crm/auth/session',{headers:{Cookie:cookie.split(';')[0]}});
   expect(session.status).toBe(200);expect(await session.json()).toMatchObject({role:'admin'});
   expect((await fetch(base+'/api/sales-crm/operational-import',{headers:{Cookie:cookie.split(';')[0]}})).status).toBe(404);
   expect((await fetch(base+'/api/integrations/zoho/status')).status).toBe(404);
  }finally{await stopOwnTestChild(child);}
 },30000);
 it('retains the existing sole-administrator recovery workflow without issuing any real code or replacing identity',async()=>{
  const f=await seedVersionTwo(),identity=latest(f.path);
  expect(()=>identity.recoverSolePasswordAdministrator('demo-o1','different@example.test')).toThrow('matching');
  const action=identity.recoverSolePasswordAdministrator('demo-o1','rehearsal-admin@example.test');
  expect(action.purpose).toBe('reset');expect(/^[A-Za-z0-9_-]{43}$/.test(action.code)).toBe(true);
  const passwords=await createPasswordAuth(identity),signed=await passwords.login('rehearsal-admin@example.test',fixturePassword);
  expect(identity.resolveSession(signed,false)?.id).toBe(f.adminId);
 });
 it('rejects a corrupt candidate snapshot and reserves unique destination names without overwriting a prior backup',async()=>{
  const f=await seedVersionTwo(),candidate=join(f.folder,'corrupt-backup.sqlite');
  writeFileSync(candidate,'synthetic corruption, not an identity database');
  expect(()=>{const db=remember(new DatabaseSync(candidate,{readOnly:true}));db.prepare('PRAGMA integrity_check').all();}).toThrow();
  const before=hashFile(candidate);expect(()=>openSync(candidate,'wx',0o600)).toThrow();expect(hashFile(candidate)).toBe(before);
 });
});


it('executes the exact runbook backup/migration/restore payloads only on a fictional private fixture',async()=>{
 const f=await seedVersionTwo();
 const text=readFileSync(new URL('../docs/SALES_CRM_IDENTITY_CUTOVER_RUNBOOK.md',import.meta.url),'utf8');
 const code=(name:string)=>{const found=new RegExp('\\$'+name+"=@'\\r?\\n([\\s\\S]*?)\\r?\\n'@").exec(text);if(!found)throw Error('Runbook payload missing.');return found[1];};
 const snapshot=join(f.folder,'runbook-backup.sqlite'),manifest=join(f.folder,'runbook.manifest.json'),restoreCheck=join(f.folder,'runbook-restore-check.sqlite');
 async function run(payload:string,recovery=false){
  const child=spawn(process.execPath,['--import',pathToFileURL(join(process.cwd(),'node_modules','tsx','dist','loader.mjs')).href,'--input-type=module','-'],{
   cwd:process.cwd(),env:{...process.env,DIZZLE_IDENTITY_FILE:f.path,DIZZLE_BACKUP_FILE:snapshot,
    DIZZLE_RESTORE_CHECK_FILE:restoreCheck,DIZZLE_BACKUP_MANIFEST:manifest,
    DIZZLE_MAINTENANCE_REFERENCE:'synthetic-runbook-only',DIZZLE_RECOVERY_APPROVED:recovery?'true':'false'},
   stdio:['pipe','ignore','ignore'],
  });
  try{const done=once(child,'exit');child.stdin!.end(payload);return (await done)[0];}finally{await stopOwnTestChild(child);}
 }
 expect(await run(code('backupCode'))).toBe(0);
 const savedHash=hashFile(snapshot);
 expect(await run(code('backupCode'))).not.toBe(0);expect(hashFile(snapshot)).toBe(savedHash);
 expect(await run(code('migrateCode'))).toBe(0);
 const upgraded=remember(new DatabaseSync(f.path,{readOnly:true}));
 expect(upgraded.prepare('PRAGMA user_version').get()!.user_version).toBe(5);expect(oldFingerprint(upgraded)).toBe(f.fingerprint);upgraded.close();
 const quarantine=join(f.folder,'runbook-failed-schema5.sqlite');
 if(dirname(quarantine)!==f.folder||dirname(f.path)!==f.folder||existsSync(quarantine))throw Error('Unsafe fictional quarantine.');
 renameSync(f.path,quarantine);
 expect(await run(code('restoreCode'),true)).toBe(0);
 const restored=remember(new DatabaseSync(f.path,{readOnly:true}));
 expect(restored.prepare('PRAGMA user_version').get()!.user_version).toBe(2);expect(oldFingerprint(restored)).toBe(f.fingerprint);
 expect(hashFile(snapshot)).toBe(savedHash);
},30000);
