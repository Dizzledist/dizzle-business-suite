import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,lstatSync} from 'node:fs';
import {isAbsolute,resolve} from 'node:path';
import {z} from 'zod';
import {openSqliteDatabase} from '../../sqlite';
import {canonicalDatabaseFile,databaseUri,inspectDatabaseHeader,outsideEveryGitRoot,requireStandaloneDatabase,sameDatabaseFile} from '../../database-files';
import {databaseUsers,requireNoOtherDatabaseUsers,type DatabaseUserProbe} from '../../database-ownership';
import {assertIdentitySchema,identityMigrations,identityMigrationNames,legacyIdentityTables} from './schema';

const absolute=z.string().refine(isAbsolute).transform(path=>resolve(path));
const hash=z.string().regex(/^[a-f0-9]{64}$/);
export const identityMaintenancePlanSchema=z.object({
 version:z.literal(1),operation:z.literal('identity-2-to-5'),
 identityPath:absolute,reportingPath:absolute,backupPath:absolute,backupManifestPath:absolute,
 backupSha256:hash,backupManifestSha256:hash,
 approvalReference:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/),
 createdAt:z.number().int().positive(),expiresAt:z.number().int().positive(),
}).strict().refine(p=>p.expiresAt>p.createdAt&&p.expiresAt-p.createdAt<=3600000);
export type IdentityMaintenancePlan=z.infer<typeof identityMaintenancePlanSchema>;
export function identityMaintenanceDigest(input:unknown){
 return createHash('sha256').update(JSON.stringify(identityMaintenancePlanSchema.parse(input))).digest('hex');
}
const approvedPolicies=new WeakSet<object>();
export interface IdentityMaintenanceApproval {readonly enabled:boolean;readonly digest:string|null;readonly reference:string|null}
export function maintenanceApproval(env:Record<string,string|undefined>):IdentityMaintenanceApproval{
 const enabled=env.SALES_IDENTITY_MAINTENANCE_ENABLED==='true';
 const digest=env.SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST||null,reference=env.SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE||null;
 if(enabled&&(!digest||!hash.safeParse(digest).success||!reference||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(reference)))
  throw Error('Complete reviewed identity-maintenance approval is required.');
 const policy=Object.freeze({enabled,digest,reference});approvedPolicies.add(policy);return policy;
}
export function readIdentityMaintenancePlan(path:string){
 if(!outsideEveryGitRoot(path)||lstatSync(path).size>32000)throw Error('Use a small private plan outside Git.');
 canonicalDatabaseFile(path);
 return identityMaintenancePlanSchema.parse(JSON.parse(readFileSync(path,'utf8')));
}
export function maintenanceFileHash(path:string){return createHash('sha256').update(readFileSync(path)).digest('hex');}
export function identityLegacyFingerprint(db:DatabaseSync){
 return createHash('sha256').update(JSON.stringify(legacyIdentityTables.map(table=>
  [table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]))).digest('hex');
}
export function identitySchemaFingerprint(db:DatabaseSync){
 return createHash('sha256').update(JSON.stringify(db.prepare(
  "SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all())).digest('hex');
}
function healthy(db:DatabaseSync,version:number){
 assertIdentitySchema(db,version);
 if(!db.prepare('PRAGMA integrity_check').all().every(row=>row.integrity_check==='ok')||db.prepare('PRAGMA foreign_key_check').all().length)
  throw Error('Identity integrity validation failed.');
}
function immutableIdentity<T>(path:string,expected:number,work:(db:DatabaseSync)=>T){
 canonicalDatabaseFile(path);const info=inspectDatabaseHeader(path);
 if(info.issue||info.schemaVersion!==expected||info.sidecars.length)throw Error('Invalid standalone identity snapshot.');
 const db=new DatabaseSync(databaseUri(path,'immutable'),{readOnly:true});
 try{healthy(db,expected);return work(db);}finally{db.close();}
}
export function migrateIdentityOnly(input:unknown,policy:IdentityMaintenanceApproval,
 dependencies:{probe?:DatabaseUserProbe;now?:()=>number}={}){
 const plan=identityMaintenancePlanSchema.parse(input),now=(dependencies.now??Date.now)();
 if(!approvedPolicies.has(policy)||!policy.enabled||policy.digest!==identityMaintenanceDigest(plan)||policy.reference!==plan.approvalReference||
  now<plan.createdAt||now>=plan.expiresAt)throw Error('Separate current identity-maintenance approval required.');
 const probe=dependencies.probe??databaseUsers;
 // Reporting is compared by filesystem identity only. Its contents/SQLite are never opened.
 const candidates=[plan.reportingPath,plan.backupPath,plan.backupManifestPath];
 if(candidates.some(path=>sameDatabaseFile(plan.identityPath,path))||
  [plan.backupPath,plan.backupManifestPath].some(path=>sameDatabaseFile(path,plan.reportingPath))||sameDatabaseFile(plan.backupPath,plan.backupManifestPath))
  throw Error('Identity, reporting and backup targets must differ.');
 const identityPath=requireStandaloneDatabase(plan.identityPath,[2,5]);
 requireNoOtherDatabaseUsers(identityPath,probe);
 for(const path of [plan.backupPath,plan.backupManifestPath]){
  canonicalDatabaseFile(path);
  if(!outsideEveryGitRoot(path))throw Error('Approved backups must stay outside Git.');
 }
 if(maintenanceFileHash(plan.backupPath)!==plan.backupSha256||maintenanceFileHash(plan.backupManifestPath)!==plan.backupManifestSha256)
  throw Error('Approved backup evidence changed.');
 const manifest=JSON.parse(readFileSync(plan.backupManifestPath,'utf8'));
 if(manifest.status!=='verified'||manifest.restoreVerified!==true||manifest.maintenanceReference!==plan.approvalReference||
  manifest.source!==realpathSync(identityPath)||manifest.backup!==realpathSync(plan.backupPath)||
  manifest.backupSha256!==plan.backupSha256||!hash.safeParse(manifest.snapshot?.legacy).success||!hash.safeParse(manifest.snapshot?.schema).success||
  typeof manifest.restoreCheck!=='string')throw Error('Verified identity backup and restore evidence required.');
 canonicalDatabaseFile(manifest.restoreCheck);
 if(!outsideEveryGitRoot(manifest.restoreCheck)||[identityPath,plan.reportingPath,plan.backupPath,plan.backupManifestPath].some(path=>sameDatabaseFile(path,manifest.restoreCheck)))
  throw Error('A separate private restore-check artifact is required.');
 const expected=manifest.snapshot as {legacy:string;schema:string};
 for(const path of [plan.backupPath,manifest.restoreCheck])immutableIdentity(path,2,db=>{
  if(identityLegacyFingerprint(db)!==expected.legacy||identitySchemaFingerprint(db)!==expected.schema)throw Error('Backup/restore snapshot mismatch.');
 });
 const before=inspectDatabaseHeader(identityPath).schemaVersion!;
 immutableIdentity(identityPath,before,db=>{
  if(identityLegacyFingerprint(db)!==expected.legacy||(before===2&&identitySchemaFingerprint(db)!==expected.schema))
   throw Error('Identity changed since the approved backup.');
 });
 let migratedFrom=before;
 const db=openSqliteDatabase(identityPath,identityMigrations,{
  mustExist:true,expectedVersions:[2,5],exclusive:true,
  before:(current,version)=>{
   requireNoOtherDatabaseUsers(identityPath,probe,true);healthy(current,version);
   if(identityLegacyFingerprint(current)!==expected.legacy||(version===2&&identitySchemaFingerprint(current)!==expected.schema))
    throw Error('Identity changed before the migration lock.');
   migratedFrom=version;
  },
  after:current=>{
   healthy(current,5);
   if(identityLegacyFingerprint(current)!==expected.legacy)throw Error('Administrator/credential/session preservation failed.');
   if(Number(current.prepare("SELECT COUNT(*) AS n FROM sales_memberships WHERE origin='additional'").get()!.n)||
    Number(current.prepare("SELECT COUNT(*) AS n FROM sales_organizations WHERE source_kind='live'").get()!.n)||
    Number(current.prepare('SELECT COUNT(*) AS n FROM sales_binding_events').get()!.n)||
    Number(current.prepare('SELECT COUNT(*) AS n FROM sales_import_workload_context').get()!.n))
    throw Error('Unexpected company or capability activation.');
  },
 });
 db.close();
 return {status:migratedFrom===5?'already-current':'upgraded',from:migratedFrom,to:5,reportingOpened:false,
  migrations:migratedFrom===2?identityMigrationNames.slice(2):[],administratorPreserved:true,backupVerified:true};
}
