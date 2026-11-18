import {afterEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtempSync,realpathSync,readFileSync,writeFileSync,copyFileSync,existsSync,readdirSync,rmSync,mkdirSync,linkSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn,spawnSync,type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {pathToFileURL} from 'node:url';
import {openSqliteDatabase} from '../server/sqlite';
import {SalesIdentityStore,openSalesIdentity} from '../server/sales-crm/auth/store';
import {createPasswordAuth} from '../server/sales-crm/auth/passwords';
import {identityMigrations} from '../server/sales-crm/auth/schema';
import {identityLegacyFingerprint,identitySchemaFingerprint,maintenanceFileHash,identityMaintenanceDigest,
 maintenanceApproval,migrateIdentityOnly,readIdentityMaintenancePlan,type IdentityMaintenancePlan} from '../server/sales-crm/auth/maintenance';
import {databasePreflight} from '../server/database-preflight';
import {databaseUsers,requireNoOtherDatabaseUsers,type DatabaseUserProbe} from '../server/database-ownership';
import {inspectDatabaseHeader,databaseUri} from '../server/database-files';
import {runtimeDatabases,validateGuardedRuntime} from '../server/runtime-databases';
import {createSyntheticReporting} from '../server/sales-crm/reporting/demo';
import {fixturePassword} from './fixtures/tenant-authorization';

const tracked=vi.hoisted(()=>({opens:[] as string[]}));
vi.mock('node:sqlite',async original=>{
 const actual=await original<typeof import('node:sqlite')>();
 return {...actual,DatabaseSync:class extends actual.DatabaseSync {
  constructor(...args:ConstructorParameters<typeof actual.DatabaseSync>){tracked.opens.push(String(args[0]));super(...args);}
 }};
});
vi.setConfig({testTimeout:30000});
const now=Date.parse('2026-11-17T21:00:00Z');
const unused:DatabaseUserProbe=()=>({status:'unused',processIds:[]});
const folders:string[]=[],handles:{close:()=>void}[]=[];
function track<T extends {close:()=>void}>(value:T){handles.push(value);return value;}
function approval(plan:IdentityMaintenancePlan){
 return maintenanceApproval({SALES_IDENTITY_MAINTENANCE_ENABLED:'true',SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST:identityMaintenanceDigest(plan),
  SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE:plan.approvalReference});
}
function perform(plan:IdentityMaintenancePlan,probe=unused){return migrateIdentityOnly(plan,approval(plan),{probe,now:()=>now});}
async function fixture(){
 const folder=realpathSync(mkdtempSync(join(tmpdir(),'dizzle-migration-isolation-')));folders.push(folder);
 const path=join(folder,'identity.sqlite'),reportingPath=join(folder,'reporting.sqlite');
 const db=openSqliteDatabase(path,identityMigrations.slice(0,2)),identity=track(new SalesIdentityStore(db,()=>now));
 const passwords=await createPasswordAuth(identity);
 const setup=identity.bootstrapPasswordAdministrator('demo-o1',{name:'Fictional migration admin',email:'isolation-admin@example.test',department:'sales',team:null});
 await passwords.redeem('isolation-admin@example.test',setup.code,fixturePassword);
 const token=await passwords.login('isolation-admin@example.test',fixturePassword),admin=identity.resolveSession(token,false)!;
 const invite=identity.invitePasswordEmployee(token,{name:'Fictional representative',email:'isolation-rep@example.test',role:'sales_rep',department:'sales',team:null});
 await passwords.redeem('isolation-rep@example.test',invite.code,fixturePassword);
 const snapshot={legacy:identityLegacyFingerprint(db),schema:identitySchemaFingerprint(db)};
 const backupPath=join(folder,'backup.sqlite'),restoreCheck=join(folder,'restore-check.sqlite');
 await backup(db,backupPath);const saved=track(new DatabaseSync(backupPath,{readOnly:true}));
 await backup(saved,restoreCheck);saved.close();identity.close();
 const reporting=openSqliteDatabase(reportingPath,[new URL('../server/sales-crm/reporting/migrations/001-invoice-reporting.sql',import.meta.url)]);
 reporting.exec("CREATE TABLE synthetic_marker(value TEXT); INSERT INTO synthetic_marker VALUES('must remain untouched')");
 reporting.close();
 const backupManifestPath=join(folder,'backup.manifest.json'),approvalReference='synthetic-isolation-maintenance';
 writeFileSync(backupManifestPath,JSON.stringify({status:'verified',restoreVerified:true,maintenanceReference:approvalReference,
  source:path,backup:backupPath,backupSha256:maintenanceFileHash(backupPath),restoreCheck,snapshot}));
 const plan:IdentityMaintenancePlan={version:1,operation:'identity-2-to-5',identityPath:path,reportingPath,backupPath,backupManifestPath,
  backupSha256:maintenanceFileHash(backupPath),backupManifestSha256:maintenanceFileHash(backupManifestPath),
  approvalReference,createdAt:now-1000,expiresAt:now+60000};
 return {folder,path,reportingPath,plan,token,admin,snapshot,restoreCheck};
}
afterEach(()=>{
 for(const h of handles.splice(0).reverse())try{h.close();}catch{/* Explicitly closed fixture handle. */}
 for(const folder of folders.splice(0)){
  if(dirname(folder)!==realpathSync(tmpdir())||!basename(folder).startsWith('dizzle-migration-isolation-'))throw Error('Unsafe fixture cleanup.');
  rmSync(folder,{recursive:true,force:true});
 }
 vi.unstubAllEnvs();
});

describe('Approved, independent identity-only migration',()=>{
 it('migrates only 3–5, preserves every old row, administrator, password, membership and session while reporting stays byte-identical at 1',async()=>{
  const f=await fixture(),reportHash=maintenanceFileHash(f.reportingPath);tracked.opens.length=0;
  const native=process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite');
  const Base=native.DatabaseSync,corePaths:string[]=[];
  native.DatabaseSync=class extends Base {constructor(...args:ConstructorParameters<typeof Base>){corePaths.push(String(args[0]));super(...args);}};
  let result:ReturnType<typeof perform>;
  try{result=perform(f.plan);}finally{native.DatabaseSync=Base;}
  expect(corePaths).toEqual([databaseUri(f.path,'existing')]);
  expect(result).toMatchObject({status:'upgraded',from:2,to:5,reportingOpened:false,administratorPreserved:true});
  expect(result.migrations).toHaveLength(3);
  expect(tracked.opens).toHaveLength(3); // Every immutable probe plus the separately instrumented shared-loader open is accounted for.
  expect(tracked.opens.every(path=>!path.includes('reporting.sqlite'))).toBe(true);
  expect(maintenanceFileHash(f.reportingPath)).toBe(reportHash);
  expect(inspectDatabaseHeader(f.reportingPath).schemaVersion).toBe(1);
  const db=track(new DatabaseSync(f.path,{readOnly:true}));
  expect(identityLegacyFingerprint(db)).toBe(f.snapshot.legacy);
  expect(db.prepare("SELECT origin,role,status FROM sales_memberships WHERE user_id=?").get(f.admin.id))
   .toMatchObject({origin:'home',role:'admin',status:'active'});
  expect(db.prepare('SELECT COUNT(*) AS n FROM sales_memberships').get()!.n).toBe(2);
  for(const table of ['sales_zoho_bindings','sales_binding_events','sales_import_workload_context'])
   expect(db.prepare('SELECT COUNT(*) AS n FROM '+table).get()!.n).toBe(0);
  db.close();
  const identity=track(openSalesIdentity(f.path,()=>now,undefined,[],{mode:'current'}));
  expect(identity.resolveSession(f.token,false)?.id).toBe(f.admin.id);
  const passwords=await createPasswordAuth(identity);
  const signed=await passwords.login('isolation-admin@example.test',fixturePassword);
  expect(identity.resolveSession(signed,false)?.id).toBe(f.admin.id);
 });
 it('is safe to repeat before runtime resumes and does not duplicate memberships',async()=>{
  const f=await fixture();perform(f.plan);const hash=maintenanceFileHash(f.path);
  expect(perform(f.plan)).toMatchObject({status:'already-current',from:5,to:5,migrations:[]});
  expect(maintenanceFileHash(f.path)).toBe(hash);
 });
 it('does not open reporting even when an exclusive reporting transaction is held',async()=>{
  const f=await fixture(),report=track(new DatabaseSync(f.reportingPath));report.exec('BEGIN EXCLUSIVE');
  try{expect(perform(f.plan).to).toBe(5);}finally{report.exec('ROLLBACK');}
  expect(report.prepare('PRAGMA user_version').get()!.user_version).toBe(1);
  expect(report.prepare('SELECT value FROM synthetic_marker').get()!.value).toBe('must remain untouched');
 });
 it('continues without parsing or opening an invalid reporting file',async()=>{
  const f=await fixture();writeFileSync(f.reportingPath,'fictional reporting sentinel, not SQLite');
  const hash=maintenanceFileHash(f.reportingPath);expect(perform(f.plan).to).toBe(5);
  expect(maintenanceFileHash(f.reportingPath)).toBe(hash);
 });
 it('blocks reporting path aliases, hard links and backup/manifest overlaps before any SQLite open',async()=>{
  const f=await fixture();const alias=join(f.folder,'identity-alias.sqlite');linkSync(f.path,alias);
  for(const plan of [{...f.plan,reportingPath:f.path},{...f.plan,reportingPath:alias},
   {...f.plan,backupManifestPath:f.reportingPath},{...f.plan,backupPath:f.reportingPath}]){
   tracked.opens.length=0;expect(()=>perform(plan)).toThrow('differ');expect(tracked.opens).toHaveLength(0);
  }
  expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
 });
 it('rejects a reporting-shaped database even with a misleading version-2 header',async()=>{
  const f=await fixture(),report=track(new DatabaseSync(f.reportingPath));report.exec('PRAGMA user_version=2');report.close();
  // All plan evidence must be identity-shaped; a forged reporting snapshot cannot pass schema validation.
  copyFileSync(f.reportingPath,f.plan.backupPath);copyFileSync(f.reportingPath,f.restoreCheck);copyFileSync(f.reportingPath,f.path);
  const db=track(new DatabaseSync(f.path,{readOnly:true}));
  const manifest=JSON.parse(readFileSync(f.plan.backupManifestPath,'utf8'));manifest.snapshot.schema=identitySchemaFingerprint(db);db.close();
  manifest.backupSha256=maintenanceFileHash(f.plan.backupPath);writeFileSync(f.plan.backupManifestPath,JSON.stringify(manifest));
  const plan={...f.plan,backupSha256:manifest.backupSha256,backupManifestSha256:maintenanceFileHash(f.plan.backupManifestPath)};
  const hash=maintenanceFileHash(f.path);expect(()=>perform(plan)).toThrow('identity storage');expect(maintenanceFileHash(f.path)).toBe(hash);
 });
 it.each([0,1,3,4,6,99])('rejects unexpected source version %i without modifying either file',async version=>{
  const f=await fixture(),db=track(new DatabaseSync(f.path));db.exec('PRAGMA user_version='+version);db.close();
  const hash=maintenanceFileHash(f.path),report=maintenanceFileHash(f.reportingPath);tracked.opens.length=0;
  expect(()=>perform(f.plan)).toThrow('schema');expect(tracked.opens).toHaveLength(0);
  expect(maintenanceFileHash(f.path)).toBe(hash);expect(maintenanceFileHash(f.reportingPath)).toBe(report);
 });
 it('requires approval before file access and rejects stale, altered or unbranded plans',async()=>{
  const f=await fixture(),hash=maintenanceFileHash(f.path);tracked.opens.length=0;
  expect(()=>migrateIdentityOnly(f.plan,maintenanceApproval({}),{probe:unused,now:()=>now})).toThrow('approval');
  expect(()=>migrateIdentityOnly(f.plan,{enabled:true,digest:identityMaintenanceDigest(f.plan),reference:f.plan.approvalReference},{probe:unused,now:()=>now})).toThrow('approval');
  expect(()=>migrateIdentityOnly({...f.plan,identityPath:join(f.folder,'absent.sqlite')},approval(f.plan),{probe:unused,now:()=>now})).toThrow('approval');
  expect(()=>migrateIdentityOnly(f.plan,approval(f.plan),{probe:unused,now:()=>f.plan.expiresAt})).toThrow('approval');
  expect(tracked.opens).toHaveLength(0);expect(maintenanceFileHash(f.path)).toBe(hash);
 });
 it('rejects missing backups, changed backup evidence, failed restore proof and source drift before migration',async()=>{
  const f=await fixture(),original=readFileSync(f.plan.backupManifestPath),before=maintenanceFileHash(f.path);
  expect(()=>perform({...f.plan,backupPath:join(f.folder,'missing.sqlite')})).toThrow();
  writeFileSync(f.plan.backupManifestPath,original.toString()+' ');
  expect(()=>perform(f.plan)).toThrow('evidence changed');writeFileSync(f.plan.backupManifestPath,original);
  const manifest=JSON.parse(original.toString());manifest.restoreVerified=false;writeFileSync(f.plan.backupManifestPath,JSON.stringify(manifest));
  expect(()=>perform({...f.plan,backupManifestSha256:maintenanceFileHash(f.plan.backupManifestPath)})).toThrow('restore evidence');
  writeFileSync(f.plan.backupManifestPath,original);
  const source=track(new DatabaseSync(f.path));source.prepare("UPDATE sales_users SET name='Fictional changed administrator'").run();source.close();
  expect(()=>perform(f.plan)).toThrow('changed since');expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
  expect(maintenanceFileHash(f.path)).not.toBe(before);
 });
 it('fails closed for active or unknown owners and checks ownership again under the exclusive lock',async()=>{
  const f=await fixture(),hash=maintenanceFileHash(f.path);
  for(const probe of [()=>({status:'unknown' as const,processIds:[]}),()=>({status:'in-use' as const,processIds:[42]})])
   expect(()=>perform(f.plan,probe)).toThrow();
  let checks=0;
  expect(()=>perform(f.plan,()=>++checks===1?unused(f.path):{status:'in-use',processIds:[42]})).toThrow();
  expect(checks).toBe(2);expect(maintenanceFileHash(f.path)).toBe(hash);expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
 });
 it('handles a competing SQLite writer and rolls back a failed preservation hook without reporting drift',async()=>{
  const f=await fixture(),reportHash=maintenanceFileHash(f.reportingPath),writer=track(new DatabaseSync(f.path));
  writer.exec('BEGIN IMMEDIATE');
  try{expect(()=>perform(f.plan)).toThrow('locked');}finally{writer.exec('ROLLBACK');}
  writer.close();expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
  expect(()=>openSqliteDatabase(f.path,identityMigrations,{mustExist:true,expectedVersions:[2],exclusive:true,after:()=>{throw Error('Fictional interruption');}})).toThrow('interruption');
  expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);expect(maintenanceFileHash(f.reportingPath)).toBe(reportHash);
  expect(perform(f.plan).to).toBe(5);
 });
 it('never creates missing identity files, including the SQLite existing-only URI path',async()=>{
  const f=await fixture(),missing=join(f.folder,'missing.sqlite');
  expect(()=>perform({...f.plan,identityPath:missing})).toThrow();
  expect(()=>openSqliteDatabase(missing,identityMigrations,{mustExist:true})).toThrow();
  expect(()=>openSalesIdentity(missing,()=>now,undefined,[],{mode:'current'})).toThrow();
  expect(existsSync(missing)).toBe(false);
  expect(()=>readIdentityMaintenancePlan('relative-plan.json')).toThrow();
 });
});

it('executes the actual guarded maintenance CLI against a private fictional backup/restore plan and rejects a disabled invocation',async()=>{
 if(process.platform!=='win32')return;
 const f=await fixture(),plan={...f.plan,createdAt:Date.now()-1000,expiresAt:Date.now()+60000};
 const planPath=join(f.folder,'maintenance-plan.json');writeFileSync(planPath,JSON.stringify(plan));
 expect(readIdentityMaintenancePlan(planPath)).toEqual(plan);
 const reportHash=maintenanceFileHash(f.reportingPath);
 const run=(enabled:boolean)=>spawnSync(process.execPath,['--import','tsx','scripts/migrate-identity.ts','--plan',planPath],{
  cwd:process.cwd(),env:{...process.env,NODE_ENV:'test',SALES_IDENTITY_MAINTENANCE_ENABLED:String(enabled),
   SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST:identityMaintenanceDigest(plan),SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE:plan.approvalReference},
  encoding:'utf8',windowsHide:true,timeout:25000});
 expect(run(false).status).toBe(1);expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
 const first=run(true);expect(first.status).toBe(0);
 expect(JSON.parse(first.stdout)).toMatchObject({status:'upgraded',from:2,to:5,reportingOpened:false});
 expect(run(true).status).toBe(0);expect(maintenanceFileHash(f.reportingPath)).toBe(reportHash);
 expect(inspectDatabaseHeader(f.reportingPath).schemaVersion).toBe(1);
 const result=first.stdout+first.stderr;
 expect(result).not.toMatch(/password_hash|password-admin|password-rep|token_digest|access_token|refresh_token|\.sqlite/i);
});

describe('Header-only preflight and native ownership inspection',()=>{
 it('reports both versions and required steps without opening SQLite or changing bytes, sidecars or permission',async()=>{
  const f=await fixture(),before=readdirSync(f.folder),hash=maintenanceFileHash(f.path),report=maintenanceFileHash(f.reportingPath);
  tracked.opens.length=0;const result=databasePreflight(f.path,f.reportingPath,unused);
  expect(result).toMatchObject({inspectionOnly:true,sqliteConnectionsOpened:0,sidecarsCreated:false,identityCandidateReady:true,
   identityKindVerified:false,executionPermitted:false,identity:{schemaVersion:2,sqliteOpened:false},reporting:{schemaVersion:1}});
  expect(result.identity.requiredMigrations).toHaveLength(3);expect(tracked.opens).toHaveLength(0);
  expect(readdirSync(f.folder)).toEqual(before);expect(maintenanceFileHash(f.path)).toBe(hash);expect(maintenanceFileHash(f.reportingPath)).toBe(report);
 });
 it('flags missing, aliased, busy, unknown and WAL-bearing sources without opening SQLite',async()=>{
  const f=await fixture();tracked.opens.length=0;
  expect(databasePreflight(join(f.folder,'absent.sqlite'),f.reportingPath,unused).identityCandidateReady).toBe(false);
  expect(databasePreflight(f.path,f.path,unused).blockers).toContain('identity-reporting-path-conflict');
  expect(databasePreflight(f.path,f.reportingPath,()=>({status:'unknown',processIds:[]})).blockers).toContain('identity-ownership-unknown');
  expect(databasePreflight(f.path,f.reportingPath,()=>({status:'in-use',processIds:[42]})).blockers).toContain('identity-in-use');
  const source=track(new DatabaseSync(f.path));source.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0; PRAGMA user_version=3');
  const count=tracked.opens.length,result=databasePreflight(f.path,f.reportingPath,unused);
  expect(result.identity.journalFormat).toBe('wal');expect(result.identity.sidecars.length).toBeGreaterThan(0);
  expect(result.identityCandidateReady).toBe(false);expect(tracked.opens).toHaveLength(count);
  expect(()=>perform(f.plan)).toThrow('storage');
 });
 it('runs the preflight CLI on disposable paths with zero database/file creation',async()=>{
  const f=await fixture(),before=readdirSync(f.folder);
  const run=spawnSync(process.execPath,['--import','tsx','scripts/database-preflight.ts','--identity',f.path,'--reporting',f.reportingPath],
   {cwd:process.cwd(),env:{...process.env,NODE_ENV:'test'},encoding:'utf8',windowsHide:true,timeout:25000});
  if(process.platform==='win32'){
   expect(run.status).toBe(0);expect(JSON.parse(run.stdout).executionPermitted).toBe(false);
  }else expect(run.status).toBe(2);
  expect(readdirSync(f.folder)).toEqual(before);expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
 });
 it('identifies only an owned synthetic child holding a file and rejects its ownership',async()=>{
  if(process.platform!=='win32')return;
  const f=await fixture();
  const child=spawn(process.execPath,['--input-type=module','-e',
   "import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1]);process.stdout.write('ready');setInterval(()=>{},1000);",f.path],{stdio:['ignore','pipe','ignore'],windowsHide:true});
  try{
   await once(child.stdout!,'data');
   const result=databaseUsers(f.path);
   expect(result.status).toBe('in-use');expect(result.processIds).toContain(child.pid);
   expect(()=>requireNoOtherDatabaseUsers(f.path)).toThrow();
  }finally{await stop(child);}
  expect(databaseUsers(f.path)).toEqual({status:'unused',processIds:[]});
 });
});

async function stop(child:ChildProcess){
 if(child.exitCode!==null||child.signalCode!==null)return;
 const done=once(child,'exit');child.kill();await done;
}
async function port(){
 const server=createServer();server.listen(0,'127.0.0.1');await once(server,'listening');
 const value=(server.address() as {port:number}).port;
 await new Promise<void>((resolve,reject)=>server.close(error=>error?reject(error):resolve()));return value;
}
async function startGuarded(f:Awaited<ReturnType<typeof fixture>>,extra:Record<string,string>={}){
 const cwd=join(f.folder,'new-checkout');mkdirSync(cwd);
 const api=await port(),web=await port();
 const env={...process.env,NODE_ENV:'development',DIZZLE_API_PORT:String(api),DIZZLE_WEB_PORT:String(web),
  SALES_CRM_ENABLED:'true',SALES_CRM_AUTH_ENABLED:'true',SALES_CRM_PASSWORD_ENABLED:'true',ZOHO_ENABLED:'false',
  SALES_ZOHO_LIVE_IMPORT_ENABLED:'false',SALES_OPERATIONAL_IMPORT_PANEL_ENABLED:'false',SALES_TENANT_AUTHORIZATION_ENABLED:'false',
  SALES_ZOHO_TENANT_ID:'',SALES_ZOHO_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE:'',SALES_TENANT_PROVISIONING_PLAN_DIGEST:'',
  SALES_ZOHO_IMPORT_PLAN_PATH:'',SALES_MANAGEMENT_ENGINE_ENABLED:'false',SALES_HISTORICAL_EVIDENCE_ENABLED:'true',
  SALES_DATABASE_STARTUP_MODE:'guarded',SALES_IDENTITY_DATABASE_PATH:f.path,SALES_REPORTING_DATABASE_PATH:f.reportingPath,SALES_REPORTING_ENABLED:'false',...extra};
 const child=spawn(process.execPath,['--import',pathToFileURL(join(process.cwd(),'node_modules','tsx','dist','loader.mjs')).href,join(process.cwd(),'server','index.ts')],
  {cwd,env,stdio:'ignore',windowsHide:true});
 return {child,cwd,base:'http://127.0.0.1:'+api};
}
async function ready(child:ChildProcess,base:string){
 for(let i=0;i<120;i++){
  if(child.exitCode!==null)throw Error('Disposable guarded runtime stopped.');
  try{if((await fetch(base+'/api/health')).ok)return;}catch{/* Owned fixture child starting. */}
  await new Promise(resolve=>setTimeout(resolve,50));
 }
 throw Error('Disposable guarded runtime startup timed out.');
}

describe('Guarded current-schema runtime cutover',()=>{
 it('requires explicit existing paths/current schemas and leaves automatic demo defaults supported',async()=>{
  const f=await fixture();
  expect(runtimeDatabases({}).mode).toBe('automatic');
  expect(()=>runtimeDatabases({SALES_DATABASE_STARTUP_MODE:'guarded'})).toThrow();
  expect(()=>runtimeDatabases({SALES_IDENTITY_DATABASE_PATH:f.path})).toThrow('guarded');
  expect(()=>runtimeDatabases({SALES_DATABASE_STARTUP_MODE:'guarded',SALES_IDENTITY_DATABASE_PATH:f.path,SALES_REPORTING_ENABLED:'false',ZOHO_ENABLED:'true'})).toThrow('provider');
  const plan=runtimeDatabases({SALES_DATABASE_STARTUP_MODE:'guarded',SALES_IDENTITY_DATABASE_PATH:f.path,SALES_REPORTING_DATABASE_PATH:f.reportingPath});
  expect(()=>validateGuardedRuntime(plan)).toThrow('schema');
  perform(f.plan);expect(()=>validateGuardedRuntime(plan)).toThrow('schema');
  expect(()=>validateGuardedRuntime({...plan,reportingEnabled:false})).not.toThrow();
 });
 it('opens an existing reporting-7 fixture without seeding, refreshing metadata or applying migrations',async()=>{
  const f=await fixture(),r=await createSyntheticReporting({path:join(f.folder,'current-reporting.sqlite')});r.db.close();
  const path=join(f.folder,'current-reporting.sqlite'),hash=maintenanceFileHash(path);
  const reopened=await createSyntheticReporting({path,mode:'existing',now:()=>now});
  expect(reopened.db.prepare('SELECT total_changes() AS n').get()!.n).toBe(0);reopened.db.close();
  expect(maintenanceFileHash(path)).toBe(hash);
  expect(()=>openSalesIdentity(f.path,()=>now,undefined,[],{mode:'current'})).toThrow('schema');
  expect(inspectDatabaseHeader(f.path).schemaVersion).toBe(2);
 });
 it('starts actual API from a new cwd with existing identity-5 and reporting-1 disabled; authenticates preserved admin while blocking every financial endpoint',async()=>{
  const f=await fixture();perform(f.plan);
  const reportHash=maintenanceFileHash(f.reportingPath),identityHash=maintenanceFileHash(f.path),report=track(new DatabaseSync(f.reportingPath));
  report.exec('BEGIN EXCLUSIVE');
  const {child,cwd,base}=await startGuarded(f);
  try{
   await ready(child,base);expect(maintenanceFileHash(f.path)).toBe(identityHash);
   expect(existsSync(join(cwd,'.sales-auth-private'))).toBe(false);expect(existsSync(join(cwd,'.sales-reporting-demo'))).toBe(false);
   const login=await fetch(base+'/api/sales-crm/auth/password/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({email:'isolation-admin@example.test',password:fixturePassword})});
   expect(login.status).toBe(200);const cookie=login.headers.get('set-cookie')!.split(';')[0],headers={Cookie:cookie};
   expect(await (await fetch(base+'/api/sales-crm/auth/session',{headers})).json()).toMatchObject({role:'admin',email:'isolation-admin@example.test'});
   const directory=await fetch(base+'/api/sales-crm/auth/admin',{headers});expect(directory.status).toBe(200);
   expect((await directory.json()).users).toHaveLength(2);
   const workspace=await (await fetch(base+'/api/sales-crm/workspace',{headers})).json();expect(workspace.reportingDisabled).toBe(true);
   for(const path of ['/api/sales-crm/reporting','/api/sales-crm/reporting/invoices/1/pdf','/api/sales-crm/reconciliation',
    '/api/sales-crm/reporting-methods','/api/sales-crm/evidence','/api/sales-crm/operational','/api/sales-crm/operational-import']){
    const result=await fetch(base+path,{headers});expect([404,503]).toContain(result.status);
   }
   expect((await fetch(base+'/api/sales-crm/auth/admin')).status).toBe(401);
   const repLogin=await fetch(base+'/api/sales-crm/auth/password/login',{method:'POST',headers:{Origin:base,'Content-Type':'application/json'},
    body:JSON.stringify({email:'isolation-rep@example.test',password:fixturePassword})});
   const repCookie=repLogin.headers.get('set-cookie')!.split(';')[0];
   expect((await fetch(base+'/api/sales-crm/auth/admin',{headers:{Cookie:repCookie}})).status).toBe(403);
   expect((await fetch(base+'/api/integrations/zoho/status')).status).toBe(404);
  }finally{await stop(child);report.exec('ROLLBACK');}
  expect(maintenanceFileHash(f.reportingPath)).toBe(reportHash);expect(inspectDatabaseHeader(f.reportingPath).schemaVersion).toBe(1);
 });
 it.each(['identity-old','reporting-old'])('fails startup before either database changes for %s',async failure=>{
  const f=await fixture();if(failure==='reporting-old')perform(f.plan);
  const identityHash=maintenanceFileHash(f.path),reportHash=maintenanceFileHash(f.reportingPath);
  const {child,cwd}=await startGuarded(f,failure==='reporting-old'?{SALES_REPORTING_ENABLED:'true'}:{});
  try{
   const [code]=await once(child,'exit');expect(code).not.toBe(0);
   expect(maintenanceFileHash(f.path)).toBe(identityHash);expect(maintenanceFileHash(f.reportingPath)).toBe(reportHash);
   expect(readdirSync(cwd)).toHaveLength(0);
  }finally{await stop(child);}
 });
});
