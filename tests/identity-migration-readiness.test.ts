import {afterEach,describe,expect,it,vi} from 'vitest';
import {DatabaseSync} from 'node:sqlite';
import {copyFileSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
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
