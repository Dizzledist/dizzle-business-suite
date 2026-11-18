# Final identity migration, backup and runtime cutover runbook

Prompt #17C · November 17, 2026 · America/Los_Angeles

**Prompt #17D update:** [Independent migration and guarded cutover](SALES_CRM_MIGRATION_ISOLATION.md) supersedes sections 9/11 for future identity maintenance and account-only startup. Use its approved-plan CLI and reporting-disabled guarded runtime. The earlier inline migration/runtime commands below are historical rehearsal evidence, not the current execution path. Backup/restore payloads remain the reviewed native mechanism; real operations still require separate approval. Historical real database/process observations below were not refreshed in #17D.

**Decision: NO-GO for real execution.** This is a reviewed preparation runbook, not authorization. No real backup, restore, upgrade, account change, provisioning, binding, live access or process shutdown was performed.

The migration rehearsal is successful. Actual maintenance is blocked by missing approval, protected backup/encryption/retention evidence, active database clients and a runtime side effect: the existing reporting store is schema 1, while candidate startup opens/upgrades it to 7 and writes demo metadata. Identity-only approval must not silently include those reporting writes.

## 1. Verified baseline and paths

Verified feature/sales-crm-identity-migration-readiness at exact 52643bd77cc4b417f7fb308968ad026cf268b920, clean before this task. New review branch: feature/sales-crm-identity-cutover-runbook. Resulting local commit is recorded in the delivered report.

Known existing password database, expressed relative to the operating account:

%USERPROFILE%\.codex\worktrees\sales-crm-email-password\zoho-readonly-integration\.sales-auth-private\identity.sqlite

The local delivered appendix records the full reviewed path. Do not substitute an empty identity file in another worktree, the deferred Google store, a demo/test store or a newly created file.

Candidate source checkout:

%USERPROFILE%\.codex\worktrees\sales-crm-cutover-runbook\zoho-readonly-integration

Known compatible previous stock source: feature/sales-crm-email-password, a0455ed4fd3384d31a22f4312d6ed0735fcd4ab2, in the existing password worktree. It supports identity schema 2. The currently running custom preview's exact launcher provenance could not be confirmed from process arguments; do not assume it is this stock command.

Proposed backup root, not created:

%USERPROFILE%\Documents\Codex\2026-11-07\files-pasted-by-the-user-dizzle\work\identity-maintenance-private\backups

It needs approved canonical resolution, encryption, owner/effective ACL, retention and exclusion from Git/static roots. No backup path or reference is approved by this proposal.

## 2. Actual database and migration review

Read-only native SQLite checks show identity schema **2**, DELETE journal mode, integrity_check=ok, zero foreign-key violations and one active password-ready administrator. Original file bytes remained unchanged. No actual identity was opened through openSalesIdentity or application startup.

Required target is **5**. Files, in order:

1. 003-zoho-binding.sql: new sales_zoho_bindings table, fixed external organization constraints, composite user FK and unique approved-source index.
2. 004-tenant-authorization.sql: seven new organization/member/owner/audit/binding-event/source-salesperson/workload tables; legacy home/member/mapping projections and 14 history/projection/immutability triggers.
3. 005-import-workload.sql: plan-context table linked to existing hashed workload credentials.

The existing loader skips 001/002 for a version-2 file and applies all pending SQL plus user_version changes in one BEGIN IMMEDIATE transaction, with foreign_keys=ON and a three-second busy timeout. Failure rolls back the pending chain. New home projections are unclassified and do not provision a real company.

All eight legacy tables remain unchanged: users, original mappings, sessions, identity audit, password credentials, password actions, reset requests and rate limits. Existing user IDs, names/emails, home associations, roles/status/team, hashes, session flags/timestamps/digests and existing evidence are preserved by migration SQL. No actual private values are printed or copied into tests.

Repeat loader opens skip completed migrations. Direct replay of 003 fails because it is not IF NOT EXISTS; do not replay SQL manually or lower user_version. No down migrations exist. Old max-version-2 code refuses schema 5.

## 3. Automatic migration and startup inventory

**Opening through openSalesIdentity automatically creates a missing file and applies migrations.** An incorrect working directory can therefore create an empty schema-5 account store without the existing administrator.

| Entry point | Identity behavior / risk |
|---|---|
| npm run dev | scripts/dev.ts starts tsx watch server/index.ts plus Vite; API inherits working directory |
| npm run dev:api | tsx watch server/index.ts; opening/creating identity is automatic when CRM/auth are enabled |
| Direct node/tsx server/index.ts | Same automatic path; no maintenance/approval gate around database opening |
| scripts/bootstrap-password-admin.ts, including --recover | Uses default relative path, opens/migrates before bootstrap/recovery; may issue an account code. Never use as a migration check |
| Private operator importing openSalesIdentity(path) | Explicit path still migrates; validate existing target/backup first |
| openSqliteDatabase(path,migrations) | Low-level RW initializer/transactional migrator; not a read-only inspector |
| new SalesIdentityStore(existingDb,...) | Does not itself apply DDL, but does not make a wrong-schema RW connection safe |
| createApi with injected identity | Does not open identity itself; the caller controls what was opened |
| Browser/test helpers | Explicit synthetic/test guards and memory/temporary stores. DIZZLE_E2E_IDENTITY_DB is not a normal-runtime identity-path override |
| Vite alone | Does not open identity; proxy/browser requests can cause API writes. npm run dev also launches API |
| Build | tsc --noEmit and Vite client build; no API bundle/cutover. Production-mode API startup is explicitly refused |

No supported normal-runtime environment variable overrides the identity path. Do not invent SALES_IDENTITY_DATABASE_PATH or use NODE_ENV=test to open the real account: test mode uses an in-memory identity and hides the real administrator.

Default normal identity resolution is process.cwd()/.sales-auth-private/identity.sqlite. Normal reporting also resolves from cwd: .sales-reporting-demo/invoices.sqlite.

**Additional observed blocker:** the reporting file in the necessary existing working directory is schema **1**. Current startup opens reporting first, applies reporting migrations through 7, upserts demo salesperson metadata and may seed/resume synthetic reporting. Even an already-version-7 reporting file is not guaranteed write-free on startup. No invoice rows were read in this review.

Do not run candidate startup under identity-only permission. A separately reviewed reporting backup/initialization/rollback scope, or a separately reviewed startup/path-isolation change, is required before runtime cutover. No application startup code was changed here.

## 4. Current clients and maintenance inventory

Windows Restart Manager resource inspection reported process **15416** holding both actual database files. It listens on loopback **3384**. A frontend process **25496** listens on **5384**. Both recorded parent ID 22896, but that historical parent was not found during the later ancestry query. Parent IDs/arguments are not proof of a current restart supervisor.

A separate process **29636** occupies loopback **3001**. It was not identified by the database-resource query as a user of these two files. Its ownership and purpose must be reviewed before any port reassignment; do not stop it automatically.

These are observations, not a future shutdown PID list. Re-query PID/start time/ownership before maintenance because processes can exit or IDs be reused. No existing process was terminated. Only newly spawned synthetic test children/servers were ended within their own tests.

Review all possible clients before the window:

- API instances across worktrees; direct node/tsx runs and watchers.
- npm/dev launchers, parent shells, process supervisors and automatic restart jobs.
- Background workers, private operator/bootstrap/recovery tools, SQLite viewers and backup/restore tools.
- Tests accidentally pointed at private paths; normal guarded tests must stay memory/disposable.
- Vite/proxies and browser tabs capable of submitting login/reset/directory requests.
- Other company applications with overlapping ports, cookie names or explicitly shared file paths.

No live sync scheduler is installed by this branch. External services/tasks/scripts still need operator inventory; a source-code search cannot prove that none exist.

Restart Manager was used only to register/query resource users and end its inspection session; no shutdown/restart API was defined or called. Its results are a point-in-time aid, not protection against a watcher reopening a file. [Microsoft resource-query API](https://learn.microsoft.com/windows/win32/api/restartmanager/nf-restartmanager-rmgetlist)

## 5. Exact proposed shutdown order and access verification

**Not executed.** Future maintenance requires owner approval of the actual stop/restart set.

1. Put the CRM into a closed maintenance window. Close/block the 5384 UI and any other clients; prevent sign-ins, reset/setup, directory/member changes and other mutations.
2. Identify and disable restart supervisors/watchers first: the owning launch terminal/npm/tsx watch/service/task, not every Node process on the machine. Record verified executable/checkout and start time privately.
3. Stop any worker/operator/test client that can open this exact file. Stop the verified owning API instance(s), then associated Vite/proxy processes. Close SQLite viewers/shells.
4. Re-run resource-user inspection for identity, reporting and any existing -wal/-shm/-journal resources. Require no users, and resolve any query failure before proceeding.
5. Check approved ports and confirm no unrelated application was stopped. Plan the release of 3001 only after identifying its owner; it is not automatically in the identity shutdown set.
6. Probe an exclusive read handle on the identity file before starting the maintenance reader. A sharing violation is a stop condition, not permission to force access.
7. Keep restart disabled, browsers blocked and the window quiescent through backup, private restore verification, migration and postchecks. Recheck source fingerprints immediately before migration. A port being free alone does not prove the database has no clients.

Future private-terminal inventory/probe examples, after real stop authorization:

```powershell
# Inspection only; choose/approve owned processes separately.
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in @(3384,5384,3001,5173) } |
  Select-Object LocalAddress,LocalPort,OwningProcess

# After approved shutdown and fresh zero-resource-user verification:
$probe = [IO.File]::Open($identityFile, [IO.FileMode]::Open,
  [IO.FileAccess]::Read, [IO.FileShare]::None)
$probe.Dispose()
```

Do not infer that terminating a child stops its watcher. Do not use broad Stop-Process -Name node. No process-stop command was executed in this review.

## 6. Backup method and security

Use the installed Node 24.12.0 node:sqlite backup() API, backed by SQLite's backup mechanism, with a read-only source connection. It captures a consistent SQLite snapshot, including committed data in WAL. The maintenance window must still freeze other clients so the approved before/after state cannot drift. [Node backup API](https://nodejs.org/download/release/v24.12.0/docs/api/sqlite.html#sqlitebackupsourceDb-path-options), [SQLite backup mechanism](https://www.sqlite.org/backup.html)

Do not copy only the main file while it is open or has pending WAL state. WAL can contain committed changes not yet present in the main file. Do not delete sidecars or force a checkpoint to make an unsafe copy look clean. Unexpected journal/recovery state requires review. [SQLite WAL documentation](https://www.sqlite.org/wal.html)

backup() overwrites an existing destination. The proposed commands reserve unique new files with exclusive creation before invoking it; existing backup files must never be selected. The verified backup's own SHA-256 identifies that artifact. Do not require its physical bytes to equal the source main file, especially for WAL; compare schema and committed logical row fingerprints instead.

Backup naming: identity-schema2-<UTC timestamp with milliseconds>-<random suffix>.sqlite, paired with a private manifest and a separate protected restore-check copy. Generate names at approved execution, not now.

No application-level backup encryption is provided. An approved encrypted volume/container, recovery-key custody and verified NTFS ACL are prerequisites. Owner/effective access must include only the operating account and explicitly reviewed recovery/service principals. POSIX mode 0600 alone does not establish a Windows ACL. Check inheritance, group grants and child-file access. Keep backups, manifest and restore-check copy outside Git and all application/static/browser roots, separate from Zoho secrets.

Retention/rollback window and deletion authority are not documented. Agree them before real backup. Retain failed/partial artifacts as unverified in the protected location until an approved disposition; do not automatically delete credentials/history. A digest does not prove encryption, authorization or recoverability.

## 7. Approved-input template and exact paths

All following command blocks are **proposed**, not executed. Their approval controls default false/unset. A typed label is not authority; record the later explicit user maintenance approval and exact scope. The five company/email/binding/financial-storage/import references remain separate and blocked.

```powershell
$ErrorActionPreference='Stop'
$identityFile=Join-Path $env:USERPROFILE '.codex\worktrees\sales-crm-email-password\zoho-readonly-integration\.sales-auth-private\identity.sqlite'
$candidateCheckout=Join-Path $env:USERPROFILE '.codex\worktrees\sales-crm-cutover-runbook\zoho-readonly-integration'
$oldCheckout=Join-Path $env:USERPROFILE '.codex\worktrees\sales-crm-email-password\zoho-readonly-integration'
$backupRoot=Join-Path $env:USERPROFILE 'Documents\Codex\2026-11-07\files-pasted-by-the-user-dizzle\work\identity-maintenance-private\backups'
$reviewedCommit=$null # Exact approved candidate commit from the delivered report.
$maintenanceReference=$null
$maintenanceApproved=$false
$allClientsStoppedAndRestartDisabled=$false
$encryptedBackupAclAndRetentionVerified=$false
if (!$maintenanceApproved -or !$maintenanceReference -or
    !$allClientsStoppedAndRestartDisabled -or !$encryptedBackupAclAndRetentionVerified) {
  throw 'Separate approved maintenance/shutdown/protected backup is required.'
}
if (!$reviewedCommit -or !(Test-Path -LiteralPath $identityFile -PathType Leaf) -or
    !(Test-Path -LiteralPath $backupRoot -PathType Container)) {
  throw 'Reviewed commit, existing identity and approved backup root are required.'
}
$identityFile=(Resolve-Path -LiteralPath $identityFile).Path
$backupRoot=(Resolve-Path -LiteralPath $backupRoot).Path
$candidateCheckout=(Resolve-Path -LiteralPath $candidateCheckout).Path
if ((git -C $candidateCheckout rev-parse HEAD).Trim() -ne $reviewedCommit) {
  throw 'Candidate commit changed.'
}
# Verify original path spelling/ancestors are canonical with no reparse redirection.
# Identity stays in its existing ignored private directory; do not relocate it.
$cursor=Get-Item -LiteralPath $backupRoot -Force
while ($cursor) {
  if (($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 -or
      (Test-Path -LiteralPath (Join-Path $cursor.FullName '.git'))) {
    throw 'Backup root must be canonical and outside every Git repository.'
  }
  $next=Split-Path $cursor.FullName -Parent
  if (!$next -or $next -eq $cursor.FullName) { break }
  $cursor=Get-Item -LiteralPath $next -Force
}
$stamp=[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
$suffix=[guid]::NewGuid().ToString('N').Substring(0,8)
$backupFile=Join-Path $backupRoot ("identity-schema2-$stamp-$suffix.sqlite")
$restoreCheckFile=Join-Path $backupRoot ("identity-restore-check-$stamp-$suffix.sqlite")
$manifestFile=Join-Path $backupRoot ("identity-schema2-$stamp-$suffix.manifest.json")
```

The backup directory is proposed, not created/approved. Confirm its encrypted storage and ACL before creating files. Record source runtime/migration file hashes and the exact approved path/commit/window privately. Confirm actual source schema 2, password-store structure, administrator count 1 and current approved user population; unexpected state stops the operation.

## 8. SQLite-consistent backup and private restore verification

These payloads are reviewable operator commands using existing/native APIs, not a second migration framework. Source opens read-only; no application startup or OAuth config is imported. A final verified manifest is written only after backup and private restore-check validation. An interrupted operation without that manifest must never be accepted.

First export the reviewed process-local paths; they contain no credential/token values:

```powershell
$env:DIZZLE_IDENTITY_FILE=$identityFile
$env:DIZZLE_BACKUP_FILE=$backupFile
$env:DIZZLE_RESTORE_CHECK_FILE=$restoreCheckFile
$env:DIZZLE_BACKUP_MANIFEST=$manifestFile
$env:DIZZLE_MAINTENANCE_REFERENCE=$maintenanceReference
Push-Location -LiteralPath $candidateCheckout
try {
  $backupCode=@'
import {DatabaseSync,backup} from "node:sqlite";
import {closeSync,existsSync,lstatSync,openSync,readFileSync,realpathSync,writeFileSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {createHash} from "node:crypto";
const p=process.env.DIZZLE_IDENTITY_FILE,d=process.env.DIZZLE_BACKUP_FILE;
const r=process.env.DIZZLE_RESTORE_CHECK_FILE,m=process.env.DIZZLE_BACKUP_MANIFEST;
const reference=process.env.DIZZLE_MAINTENANCE_REFERENCE;
if(!p||!d||!r||!m||!reference)throw Error("Approved private inputs required.");
if(realpathSync(p)!==resolve(p)||!lstatSync(p).isFile()||lstatSync(p).isSymbolicLink())
 throw Error("Reviewed existing regular identity file required.");
if(new Set([p,d,r,m]).size!==4||[d,r,m].some(x=>dirname(x)!==dirname(d)||existsSync(x)))
 throw Error("Unique new protected destinations required.");
const tables=["sales_users","sales_user_zoho_mappings","sales_sessions","sales_identity_audit",
 "sales_password_credentials","sales_password_actions","sales_password_reset_requests","sales_password_rate_limits"];
const digest=value=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const sha=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
function inspect(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  if(Number(db.prepare("PRAGMA user_version").get().user_version)!==2||
     !db.prepare("PRAGMA integrity_check").all().every(x=>x.integrity_check==="ok")||
     db.prepare("PRAGMA foreign_key_check").all().length)throw Error("Snapshot integrity/schema failed.");
  const rows=tables.map(t=>[t,db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]);
  const admins=Number(db.prepare("SELECT COUNT(*) AS n FROM sales_users u WHERE role='admin' AND status='active' AND EXISTS(SELECT 1 FROM sales_password_credentials c WHERE c.user_id=u.id AND c.password_hash IS NOT NULL)").get().n);
  if(admins!==1)throw Error("Unexpected administrator state.");
  return {legacy:digest(rows),schema:digest(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all())};
 }finally{db.close();}
}
const before=inspect(p);
closeSync(openSync(d,"wx",0o600));
const source=new DatabaseSync(p,{readOnly:true});
try{await backup(source,d,{rate:100});}finally{source.close();}
const saved=inspect(d);
if(JSON.stringify(saved)!==JSON.stringify(before)||JSON.stringify(inspect(p))!==JSON.stringify(before))
 throw Error("Source drift or snapshot mismatch; no verified manifest.");
closeSync(openSync(r,"wx",0o600));
const savedSource=new DatabaseSync(d,{readOnly:true});
try{await backup(savedSource,r,{rate:100});}finally{savedSource.close();}
if(JSON.stringify(inspect(r))!==JSON.stringify(saved))throw Error("Private restore verification failed.");
writeFileSync(m,JSON.stringify({status:"verified",source:p,backup:d,restoreCheck:r,
 schemaVersion:2,snapshot:saved,backupSha256:sha(d),restoreVerified:true,
 maintenanceReference:reference,createdAt:new Date().toISOString()},null,2)+"\n",{flag:"wx",mode:0o600});
console.log("SQLite snapshot and private restore check verified; no source migration.");
'@
  $backupCode | node --input-type=module -
  if ($LASTEXITCODE -ne 0) { throw 'Backup not verified. Keep maintenance active.' }
} finally { Pop-Location }
```

Inspect the resulting backup/manifest/restore-copy ACL and record validation privately. No full rows, hash values, employee IDs or session material belong in terminal logs/chat. The private restore check contains real data in a future approved run, so it must never be placed in automated tests or shared fixture folders.

## 9. Identity-only migration and postchecks

Only after recoverable backup, source drift/handle checks, exact migration review and explicit user authorization. All source clients remain stopped. The payload calls the existing loader with the exact file, not a default path, and creates no server/reporting/connector.

```powershell
Push-Location -LiteralPath $candidateCheckout
try {
  $migrateCode=@'
import {DatabaseSync} from "node:sqlite";
import {readFileSync,realpathSync} from "node:fs";
import {createHash} from "node:crypto";
import {openSalesIdentity} from "./server/sales-crm/auth/store.ts";
const p=process.env.DIZZLE_IDENTITY_FILE,m=process.env.DIZZLE_BACKUP_MANIFEST;
if(!p||!m||!process.env.DIZZLE_MAINTENANCE_REFERENCE)throw Error("Approved maintenance required.");
const manifest=JSON.parse(readFileSync(m,"utf8"));
const sha=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
if(manifest.status!=="verified"||!manifest.restoreVerified||manifest.source!==realpathSync(p)||
 manifest.maintenanceReference!==process.env.DIZZLE_MAINTENANCE_REFERENCE||
 sha(manifest.backup)!==manifest.backupSha256)throw Error("Verified matching backup required.");
const tables=["sales_users","sales_user_zoho_mappings","sales_sessions","sales_identity_audit",
 "sales_password_credentials","sales_password_actions","sales_password_reset_requests","sales_password_rate_limits"];
function fingerprint(db){
 return createHash("sha256").update(JSON.stringify(tables.map(t=>[t,db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]))).digest("hex");
}
function schemaHash(db){
 return createHash("sha256").update(JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all())).digest("hex");
}
function validate(file,version){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  if(Number(db.prepare("PRAGMA user_version").get().user_version)!==version||
   !db.prepare("PRAGMA integrity_check").all().every(x=>x.integrity_check==="ok")||
   db.prepare("PRAGMA foreign_key_check").all().length||fingerprint(db)!==manifest.snapshot.legacy||
   (version===2&&schemaHash(db)!==manifest.snapshot.schema))
    throw Error("Identity schema/integrity/preservation failed.");
  if(version===5){
   if(Number(db.prepare("SELECT COUNT(*) AS n FROM sales_memberships WHERE origin='additional'").get().n)!==0)
    throw Error("Unexpected additional membership.");
   for(const table of ["sales_binding_events","sales_import_workload_context"])
    if(Number(db.prepare("SELECT COUNT(*) AS n FROM "+table).get().n)!==0)throw Error("Unexpected activation.");
   if(Number(db.prepare("SELECT COUNT(*) AS n FROM sales_organizations WHERE source_kind='live'").get().n)!==0)
    throw Error("Unexpected real organization classification.");
  }
 }finally{db.close();}
}
validate(manifest.backup,2);validate(p,2);
const identity=openSalesIdentity(p);identity.close();
validate(p,5);
console.log("Identity schema 5 validated; legacy identity preserved; no activation.");
'@
  $migrateCode | node --import tsx --input-type=module -
  if ($LASTEXITCODE -ne 0) { throw 'Migration/postcheck failed. Keep clients stopped.' }
} finally { Pop-Location }
```

The manifest's canonical schema fingerprint and exact 001–005 SQL/source commit must also match the reviewed maintenance record before execution. Postchecks compare all old rows, so unexpected ID/email/role/status/credential/session changes fail. Confirm home memberships project correctly and no additional real organization/member/binding/worker exists. Do not proceed if any check fails.

These commands do not test the actual password. Later user-controlled browser sign-in is a separate approved cutover check; it creates normal login/session/audit/rate-limit writes. Do not request or print the password.

## 10. Administrator, session and recovery expectations

Required before/after: active administrator count 1; the same stable ID and home demo-o1; same account status/role/team/email and credential record/hash; no duplicate account or default password. Private row fingerprints establish continuity without exposing values.

DDL preserves session rows, authentication flags and expiry/activity values. Only still-valid sessions on the same browser host remain usable. Time continues during maintenance: 30-minute idle and eight-hour absolute expiry still apply. No expiry is extended. A clean reauthentication may be expected after the window; it is not evidence that the password changed.

Cookie remains __Host-dizzle_sales_session, Secure, HttpOnly, SameSite=Lax, Path=/, with no Domain. It is host-scoped, not port-isolated. Keep the exact loopback hostname consistent; localhost and 127.0.0.1 are different cookie/origin contexts. Do not weaken cookie protection or CSRF checks to work around a path/host mistake. Existing Chromium tests cover the tested loopback setup.

Unchanged auth routes include password/status, password/login, password/forgot, password/redeem, auth/session and logout/account-password controls under /api/sales-crm/auth. A health 200 or configured=true alone does not prove the correct database contains the administrator.

Existing sole-password-administrator recovery is present in recoverSolePasswordAdministrator and the --recover CLI. Synthetic tests verify it still identifies the same sole account and rejects another email. **No real reset code was generated.** Recovery is not routine migration validation: issuing/redeeming codes can write audit/actions and replace a password/invalidate sessions. First diagnose path/schema/origin/runtime. Only a separately verified and authorized recovery may use that existing private workflow; never bootstrap a second admin.

## 11. Runtime cutover plan and exact candidate commands

**Currently blocked.** Required before candidate start:

- Identity is verified schema 5 at the same file and no unapproved legacy changes.
- Reporting schema-1→7 initialization/metadata/fixture writes and paired rollback are separately reviewed/approved, or a separately approved startup-isolation/path solution is implemented/tested. No such runtime change was made here.
- One approved loopback port pair is reserved. Proposed stock pair is API 3001/web 5173, compatible with the known old stock runtime and unchanged registered Zoho callback. Current previews use 3384/5384; 3001 is occupied by another process and must not be taken without identifying/releasing its owner.
- Original-source working directory, candidate entry, compatible old runtime, current dependencies and exact commits are frozen. Old runtime stays stopped while schema 5 is active.
- Report-store backup/recovery and cookie/origin coexistence with other applications are understood. Identity-only rollback is insufficient after an additional reporting upgrade.
- Browser login verification with existing password is explicitly authorized; no employee invites, mapping/provisioning or resets.

The exact candidate launch uses the old working directory **only to resolve the existing data paths**, with the new code loaded by absolute filename. No junction/symlink, copied identity file or unsupported path variable is used.

Proposed API command in its own private terminal, after all gates:

```powershell
$runtimeCutoverApproved=$false
$reportingStartupAndRollbackApproved=$false
$portsReservedForThisCrm=$false
if (!$runtimeCutoverApproved -or !$reportingStartupAndRollbackApproved -or !$portsReservedForThisCrm) {
  throw 'Runtime/reporting/port cutover is not approved.'
}
# Values come from the exact reviewed maintenance plan in section 7.
$identityWorkingDir=Split-Path (Split-Path $identityFile -Parent) -Parent
if ([IO.Path]::GetFullPath((Join-Path $identityWorkingDir '.sales-auth-private\identity.sqlite')) -ne $identityFile) {
  throw 'Runtime would resolve a different identity file.'
}
$env:NODE_ENV='development'
$env:SALES_CRM_ENABLED='true'
$env:SALES_CRM_AUTH_ENABLED='true'
$env:SALES_CRM_PASSWORD_ENABLED='true'
$env:SALES_REPORTING_TIME_ZONE='America/Los_Angeles'
$env:INITIAL_SALES_RECOGNITION_DATE='2026-10-01'
$env:DIZZLE_API_PORT='3001'
$env:DIZZLE_WEB_PORT='5173'
$env:ZOHO_ENABLED='false'
$env:SALES_TENANT_AUTHORIZATION_ENABLED='false'
$env:SALES_ZOHO_TENANT_ID=''
$env:SALES_ZOHO_APPROVAL_REFERENCE=''
$env:SALES_ZOHO_CONNECTION_REFERENCE=''
$env:SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE=''
$env:SALES_TENANT_PROVISIONING_PLAN_DIGEST=''
$env:SALES_OPERATIONAL_IMPORT_PANEL_ENABLED='false'
$env:SALES_ZOHO_LIVE_IMPORT_ENABLED='false'
$env:SALES_ZOHO_IMPORT_PLAN_PATH=''
$env:SALES_ZOHO_IMPORT_APPROVED_DIGEST=''
$env:SALES_ZOHO_IMPORT_APPROVAL_REFERENCE=''
$env:SALES_MANAGEMENT_ENGINE_ENABLED='false'
$env:SALES_HISTORICAL_EVIDENCE_ENABLED='false'
$loader=[Uri]::new((Join-Path $candidateCheckout 'node_modules\tsx\dist\loader.mjs')).AbsoluteUri
Set-Location -LiteralPath $identityWorkingDir
& node --import $loader (Join-Path $candidateCheckout 'server\index.ts')
```

This is an initial authentication-validation configuration: optional panels are kept off. Existing credentials/grant files are not loaded, copied or changed. ZOHO_ENABLED=false prevents this candidate from making provider calls. This does not revoke the saved connection or alter its registered callback. Later connection/panel configuration remains separate.

In a second terminal, use the candidate checkout and the same development/CRM/auth flags and port pair:

```powershell
# Same approved runtime/port gates and flags as the API terminal.
if (!$runtimeCutoverApproved -or !$reportingStartupAndRollbackApproved -or !$portsReservedForThisCrm) {
  throw 'Cutover not approved.'
}
Set-Location -LiteralPath $candidateCheckout
$env:NODE_ENV='development'
$env:SALES_CRM_ENABLED='true'
$env:SALES_CRM_AUTH_ENABLED='true'
$env:SALES_CRM_PASSWORD_ENABLED='true'
$env:DIZZLE_WEB_PORT='5173'
$env:DIZZLE_API_PORT='3001'
npm run dev:web
```

Do not run npm run dev from the candidate checkout: its default cwd would resolve a different identity file. Do not start from the old cwd using a relative server/index.ts: that would load the old code, which rejects schema 5. NODE_ENV=test would use memory and hide the real account; production mode is unsupported.

Verify /api/health and password/status, privately confirm exact loaded file/schema/administrator continuity, then let the user sign in at http://127.0.0.1:5173/sales. Check Account Settings and directory without editing. Verify backend denial for non-administrators using synthetic regression evidence; do not create real test employees.

The separate main/shared-Google app uses __Host-dizzle_session; the Sales cookie name differs. This does not establish compatible schema, role grants, routing, shared deployment or permission to share files. One service owns each port. Different ports alone do not isolate Sales cookies. Other company applications must retain their own approved storage/processes/routes. No main merge or combined deployment is authorized.

## 12. Recovery and rollback matrix

All recovery is proposed; no real restore was performed.

| Failure | Required response |
|---|---|
| Migration SQL/lock failure | Keep clients stopped. Loader should roll back pending transaction; inspect version/integrity/private fingerprint. No blind retries or version reset |
| Process/power interruption | Preserve all main/journal/WAL/SHM artifacts. Reopen for recovery only under approved maintenance; verify integrity/version/fingerprint before retry or restore |
| Corruption/integrity/FK failure | Stop; never migrate/repair over the only original. Preserve protected artifacts and use validated backup/recovery review |
| Unexpected admin/credential/role/membership change | Treat as failed preservation. No new admin/reset/row patch; quarantine and recover approved source |
| Password login failure | Check exact DB, host/origin, schema, cookie and runtime first. Do not assume forgotten password or reset to conceal migration failure |
| Session failure | Unchanged expired/idle sessions need approved re-login. Unexpected valid-session incompatibility is a cutover failure; do not extend/replay tokens |
| Wrong path / empty new store | Stop candidate. Do not seed it or move the admin. Preserve accidental empty artifact and point to original only after review |
| Startup/port failure | Stop candidate only, preserve source. Check owner/port/dependencies/source cwd. No broad Node termination |
| Incorrect/incomplete schema | Check rollback/version transaction; do not set user_version manually. Restore if committed/unrecoverable |
| Unexpected application/reporting writes | Stop all affected clients. Preserve changed files/sidecars and assess drift. Recovery scope must cover every changed store |

Before any restore: all database clients/restart mechanisms stopped; original/failed file, backup and sidecars identified; restore authorization and expected data-loss window reviewed. Re-query resource users and exclusive access.

Validate backup SHA against its private manifest, schema 2, logical fingerprint/integrity/FKs and restore-check evidence. Quarantine the failed database **with all relevant sidecars** under unique protected paths in the exact reviewed identity directory. Verify resolved source/destination parents before moves; no recursive deletion or overwrite.

Restore by reserving a new target file and using SQLite backup() from the verified snapshot, then validate schema 2 and the original private fingerprint. Use the same reviewed owner/effective ACL. A logical restore need not have the identical physical file hash as another SQLite backup; validate contents/schema, then record the restored artifact's own hash privately.

Never delete WAL/journal files as a shortcut. If an artifact is hot or ambiguous, stop for SQLite-aware recovery rather than operating on only the main file.

Return to the reviewed schema-2-compatible stock runtime a0455ed with the same original cwd and original reporting schema 1. A stock rollback uses loopback 3001/5173, so its port ownership must be reserved before maintenance; do not assume the current custom-preview launcher or an occupied port is recoverable by guessing commands.

If candidate startup has separately upgraded reporting to 7, the old runtime needs the separately approved consistent reporting restore too. Without a paired recovery plan, do not start the candidate. Keep the current runtime stopped after restoring identity 2, otherwise opening it may automatically upgrade again.

**An older backup can discard subsequent password changes, sessions, memberships, audit events and other writes.** Keep maintenance quiescent; if any post-backup use occurred, review the loss/reconciliation explicitly. New cookies created during a failed candidate run may no longer be valid after restore; use approved reauthentication, never a token replay.

## 13. Concrete recovery command templates

After explicit recovery authorization, all client shutdown and successful manifest/backup validation, inspect every move target. Example quarantine guard (not executed):

```powershell
$recoveryApproved=$false
if (!$recoveryApproved) { throw 'Separate recovery authorization required.' }
$identityDirectory=(Resolve-Path -LiteralPath (Split-Path $identityFile -Parent)).Path
$quarantineStamp=[DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
foreach ($source in @($identityFile,($identityFile+'-wal'),($identityFile+'-shm'),($identityFile+'-journal'))) {
  if (!(Test-Path -LiteralPath $source -PathType Leaf)) { continue }
  $source=(Resolve-Path -LiteralPath $source).Path
  $destination=Join-Path $identityDirectory ((Split-Path $source -Leaf)+'.failed-'+$quarantineStamp)
  if ((Split-Path $source -Parent) -ne $identityDirectory -or
      [IO.Path]::GetFullPath((Split-Path $destination -Parent)) -ne $identityDirectory -or
      (Test-Path -LiteralPath $destination)) { throw 'Recovery paths changed.' }
  Move-Item -LiteralPath $source -Destination $destination
}
```

Then use the reviewed manifest and a separate recovery gate. This restores only to the now-absent original target; it never overwrites an existing database or deletes sidecars:

```powershell
if (!$recoveryApproved) { throw 'Recovery not approved.' }
$env:DIZZLE_RECOVERY_APPROVED='true'
Push-Location -LiteralPath $candidateCheckout
try {
  $restoreCode=@'
import {DatabaseSync,backup} from "node:sqlite";
import {closeSync,existsSync,openSync,readFileSync} from "node:fs";
import {createHash} from "node:crypto";
const p=process.env.DIZZLE_IDENTITY_FILE,m=process.env.DIZZLE_BACKUP_MANIFEST;
if(process.env.DIZZLE_RECOVERY_APPROVED!=="true"||!p||!m)throw Error("Recovery authorization required.");
const manifest=JSON.parse(readFileSync(m,"utf8"));
const sha=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
if(manifest.status!=="verified"||!manifest.restoreVerified||manifest.source!==p||
 manifest.maintenanceReference!==process.env.DIZZLE_MAINTENANCE_REFERENCE||
 sha(manifest.backup)!==manifest.backupSha256||[p,p+"-wal",p+"-shm",p+"-journal"].some(existsSync))
 throw Error("Verified backup and quarantined absent target required.");
const tables=["sales_users","sales_user_zoho_mappings","sales_sessions","sales_identity_audit",
 "sales_password_credentials","sales_password_actions","sales_password_reset_requests","sales_password_rate_limits"];
function check(file){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  const legacy=createHash("sha256").update(JSON.stringify(tables.map(t=>
   [t,db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]))).digest("hex");
  if(Number(db.prepare("PRAGMA user_version").get().user_version)!==2||
   !db.prepare("PRAGMA integrity_check").all().every(x=>x.integrity_check==="ok")||
   db.prepare("PRAGMA foreign_key_check").all().length||legacy!==manifest.snapshot.legacy)
    throw Error("Restore validation failed.");
 }finally{db.close();}
}
check(manifest.backup);
closeSync(openSync(p,"wx",0o600));
const source=new DatabaseSync(manifest.backup,{readOnly:true});
try{await backup(source,p,{rate:100});}finally{source.close();}
check(p);
console.log("Identity schema 2 restored and verified; keep incompatible clients stopped.");
'@
  $restoreCode | node --input-type=module -
  if ($LASTEXITCODE -ne 0) { throw 'Recovery failed. Remain in maintenance.' }
} finally {
  Pop-Location
  Remove-Item Env:DIZZLE_RECOVERY_APPROVED -ErrorAction SilentlyContinue
}
```

Stock old-runtime restart only after identity/reporting compatibility and port checks:

```powershell
if (!$recoveryApproved -or !$portsReservedForThisCrm) { throw 'Recovery/ports not approved.' }
if ((git -C $oldCheckout rev-parse HEAD).Trim() -ne 'a0455ed4fd3384d31a22f4312d6ed0735fcd4ab2') {
  throw 'Previous compatible runtime changed.'
}
# Confirm restored identity schema 2 and reporting schema 1 before launching.
Set-Location -LiteralPath $oldCheckout
$env:NODE_ENV='development'
$env:SALES_CRM_ENABLED='true'
$env:SALES_CRM_AUTH_ENABLED='true'
$env:SALES_CRM_PASSWORD_ENABLED='true'
$env:ZOHO_ENABLED='false'
& node --import tsx server/index.ts
# In a second private terminal at this same old checkout, with matching flags:
# npm run dev:web
```

No backup/restore/maintenance command block in this document was run against the actual store.

## 14. Synthetic verification and actually executed work

Reused eight original upgrade tests plus eight additional tests:

- Native SQLite backup from a read-only source captures committed WAL content; schema/integrity/FKs and logical row fingerprints match.
- SQLite-backed restore to a separate disposable file preserves the fictional administrator's original password/session continuity.
- Abruptly stopping an owned fictional child inside an uncommitted migration transaction recovers schema 2 and allows a clean retry.
- Wrong missing path is refused by read-only preflight; the normal initializer demonstrably creates an empty schema-5 store, establishing the need for the guard.
- The actual current server/index.ts is launched only against fictional temporary schema-5 identity and synthetic reporting. Correct cwd resolves the seeded administrator; password login/cookie/session work and live routes remain off.
- Existing sole-administrator recovery remains available on the fictional upgraded store; no real reset code issued.
- Corrupt snapshot rejection and create-new destination guard preserve an existing candidate file.
- The exact backup, migration and restore Node payloads printed in this runbook are executed end-to-end on a fictional schema-2 fixture, including duplicate destination refusal. They are never run against real data.

Existing tests cover repeat migration, lock/failure rollback, credential/admin preservation, projected memberships, bindings/mappings/import controls and old/future-runtime incompatibility. No actual administrator data is used.

Final checks: 519 Vitest tests across 26 files; 16 identity readiness tests; 74 Chromium checks in eight modes; TypeScript/build passed. Lint is unconfigured. Node's existing experimental SQLite warning remains.

Actually executed: Git/source inspection and metadata fetch; direct read-only identity integrity/FK/admin-count and reporting-schema inspection; process/port/resource queries with no shutdown calls; disposable fictional backup/restore/migration/authentication tests; typecheck/build/browser checks; documentation syntax/security/diff review.

Not executed: real backup/private restore rehearsal, actual upgrade/restore, app startup against actual identity, actual login/reset/session changes, real reporting initialization, process shutdown, real company/member/binding actions, Zoho/Accounts/Management database access, invoice reads/import, credential changes, push/merge/deployment.

## 15. Outstanding approvals and risks

A real maintenance authorization must name the exact existing target and candidate/old commits, maintenance window/stop/restart set, protected backup root/ACL/encryption/key custody/retention, consistent backup/private restore validation, drift/integrity/preservation checks, rollback/data-loss rules and normal authentication-validation writes.

Runtime cutover additionally needs explicit disposition of the observed reporting schema-1→7 startup and its rollback, and reservation/ownership of the proposed stock port pair. No arbitrary process kill, data relocation, automatic empty bootstrap, unsupported path env variable or normal startup may substitute for these decisions.

All five later evidence/approval categories remain undocumented: administrator company-email verification, company provisioning, Zoho binding, private financial storage and live import. No labels, real provisioning/import digest or execution permissions were invented. Maintenance approval is distinct and does not activate any of them.

Current unresolved conditions are concrete: active file user 15416, existing frontend 5384/API3384, occupied 3001, unknown current custom-launcher provenance, unapproved backup protection/retention and paired reporting cutover. Resource observations must be refreshed before any action.

Existing main/shared identity/Marketing schema/routing integration is still separately unresolved. Management reference and all prior features/private credentials remain unchanged. No source/runtime/SQL/dependency change was needed for this review.

## 16. Final go/no-go and next step

**GO:** reviewed synthetic backup/migration/recovery design and fictional current-entry authentication rehearsal.

**NO-GO:** any real backup, restore, migration, shutdown or runtime cutover during Prompt #17C.

Before the user approves a real identity upgrade, finalize protected backup evidence, verified stop/port ownership and a coherent runtime/reporting recovery plan. If reporting writes must remain outside scope, separately review a controlled startup/path-isolation change first. Keep the current data and all five references blocked until explicit approval.

Stop after this runbook. No live financial access or organization activation follows from it.
