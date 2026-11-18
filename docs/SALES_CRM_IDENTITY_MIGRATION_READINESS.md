# Existing administrator database migration readiness

Prompt #17B · November 17, 2026 · America/Los_Angeles

**Readiness only. No real database upgrade or backup was performed.** The existing administrator remains in demo-o1; real organization provisioning, memberships, binding, invoice access, imports and reporting remain inactive.

## Checkpoint and outcome

Verified starting branch feature/sales-crm-operational-import at 980357f18212e30447e84c33017dfef0263b48ef, clean with required ancestors. Work is isolated on feature/sales-crm-identity-migration-readiness. The resulting local commit is recorded in the delivered report after creation.

Runtime code, migration SQL, dependencies, OAuth configuration and actual identity storage are unchanged. Only a fictional migration rehearsal test and readiness/status/decision/handoff documentation are added. Existing worktrees and the clean Management reference f8da43c294545cd3f04bcc063fc9c84ad64223c3 are preserved. Git metadata fetch left main at 928a45c488389dd89e5142aa81f6527096ae73d6; no merge, rebase, push or deployment.

**Current actual identity schema: 2. Required target: 5.** Read-only checks passed SQLite integrity_check and foreign_key_check (zero violations). The existing file is canonical, not a symlink, uses DELETE journal mode and contains one active password-ready administrator. Its original bytes remain unchanged. These are current local checks, not execution approval or proof of safe operation while another process writes.

The proposed dizzle-distribution organization has not been created. All five independent evidence/approval references from Prompt #17A remain undocumented and blocked.

## Migration compatibility

The ordered loader in auth/store.ts passes migrations 001, 002, 003, 004, 005 to server/sqlite.ts. An existing user_version=2 skips 001/002 and applies 003→004→005. The entire pending chain and PRAGMA user_version updates run in one BEGIN IMMEDIATE transaction, with foreign_keys=ON and a 3-second busy timeout. Errors close the connection and roll back the pending transaction. A version greater than the known migration count is refused.

| Version | Exact additions | Existing identity effects |
|---|---|---|
| 3 · 003-zoho-binding.sql | sales_zoho_bindings with tenant/source/approval/revision fields, fixed Zoho organization 821729823 checks, composite user FK and partial unique index for an approved source association | New table/index only; creates no approved binding and changes no existing users/passwords/sessions |
| 4 · 004-tenant-authorization.sql | sales_organizations, sales_memberships, sales_salesperson_owners, sales_tenant_audit, sales_binding_events, sales_source_salespeople, sales_financial_workloads; constraints and 14 projection/immutability/history triggers | Projects legacy home organizations as unclassified, users as home memberships and existing stable mappings as owners; copies any existing legacy binding as a checkpoint. Does not move/rewrite the legacy identity, credentials or session rows |
| 5 · 005-import-workload.sql | sales_import_workload_context keyed by existing workload token_digest, FK with ON DELETE CASCADE, plan digest and live source-kind check | New context table only; creates no workload, capability, grant, import or live tenant |

Version 4 is additive but includes data projection into new tables; it is not merely empty DDL. It must be reviewed as a real schema/data migration. New home memberships describe the existing organization association; they are not approved additional real-company memberships.

All eight legacy tables are preserved: sales_users, sales_user_zoho_mappings, sales_sessions, sales_identity_audit, sales_password_credentials, sales_password_actions, sales_password_reset_requests and sales_password_rate_limits.

Administrator/user UUIDs, home organization, roles/status/team, Argon2 hashes, login identifiers, password actions/reset requests/rate limits, original mapping evidence, session digests/authentication flags/expiry/activity and existing identity audit rows are not rewritten by the migration SQL.

### Repeat application and failure behavior

- Repeat opens through the versioned loader skip completed versions and produce no duplicate projections.
- Direct replay of migrations 4 and 5 is tested to preserve the populated legacy projections.
- Migration 3 uses CREATE TABLE/INDEX without IF NOT EXISTS. Raw replay correctly fails with already exists. **Do not concatenate/replay all SQL files manually or reset user_version.**
- Injected failure in migration 4, after migration 3 has run, rolls the pending chain and user_version back to 2 with no partial new tables.
- A concurrent writer prevents migration after the configured lock wait; the synthetic database stays version 2 with legacy records unchanged.
- There are no down migrations. A committed upgrade is reversed by restoring a validated pre-upgrade backup, not by dropping tables or lowering user_version.
- The old schema-2 application's loader rejects schema 5 as unsupported. A coordinated current-runtime cutover is required. Downgrading the code while retaining the upgraded file is not a rollback.

Compatibility conclusion: the migration path is supported by the synthetic rehearsal and the actual read-only integrity checks, **conditional on** approved maintenance, exclusive access, protected verified backup/restore, exact target/schema verification and a reviewed compatible-runtime launch. No blanket production-readiness or live acceptance claim is made.

## Synthetic rehearsal

New test: tests/identity-migration-readiness.test.ts. It creates disposable schema-2 files from the actual 001/002 SQL and uses existing password/identity/provisioning/binding/import functions.

The seed contains four fictional users: an active administrator, representative, manager and pending employee; fictional credentials and stable salesperson mappings; active password, expired and non-password session examples; a pending setup action, reset request, rate-limit entry and audit history. No actual password hash, session, operator identifier, OAuth grant or private database is copied into a fixture.

The test computes opaque fingerprints of all legacy rows before/after the migration and checks equality without printing their contents. Fictional session/password checks occur only after preservation comparison.

| Rehearsal | Result |
|---|---|
| Upgrade 2→5 | All legacy row fingerprints identical; administrator active/same ID/home/role; password login succeeds with the fictional original password; no live organization or binding created |
| Repeat opens and replay | Three loader opens skip applied SQL; direct 4/5 replay does not duplicate organizations, home memberships or stable owners; raw 3 replay refused as documented |
| Session semantics | Existing active password session remains usable at fixed test time; expired session remains invalid; non-password flag remains 0; idle timeout still applies without rewriting session rows |
| New controls after upgrade | Fictional additional membership, explicit provisioning digest, binding approve/revoke, stable salesperson mapping uniqueness, import workload context/digest/revocation/FKs work; every ordinary live financial capability remains denied |
| Later SQL failure | Whole pending chain rolls back; legacy fingerprint and version 2 remain; a clean retry succeeds |
| Concurrent writer | Lock rejection leaves version 2 and original rows intact |
| Closed-file backup and restore | Byte-identical disposable backup passes integrity/FK checks; upgraded copy quarantined; restored version-2 backup works with matching old runtime and fictional password |
| Unknown future version | Refused without rewriting or silently downgrading the file |

The fictional post-upgrade provisioning scenario uses synthetic-only references in its temporary database. Those values are not real evidence, are not included in private activation configuration and cannot supply the five blocked real references.

### Sessions: migration versus later actions

DDL upgrade preserves session rows and does not refresh or extend them. Existing expired/revoked/disabled sessions remain invalid under existing authentication rules. Actual inspection in Prompt #17A found no current valid administrator session; migration does not create one.

A later genuine sign-in changes ordinary login/session activity. Applying additional-membership provisioning deliberately invalidates affected sessions and requires re-login. These are separate authenticated actions, not hidden migration effects. They require their own approval under the user's preservation constraints. No actual session was touched here.

## Real migration approval requirements

A separate explicit maintenance approval must identify:

1. The exact existing private password identity file, canonical path, observed schema 2 and authorized operating account. Do not select a different worktree's empty session/Google store.
2. Tested runtime commit and exact 001–005 migration files/loader; no unreviewed code or dependency upgrade.
3. A named maintenance window, affected CRM processes/watchers/services, exclusion of sign-ins/password changes/member edits and a compatible runtime cutover/rollback plan.
4. Exact private backup directory/filename, encryption/key custody, Windows owner/effective ACL, retention, verified integrity/FKs and a rehearsed restore.
5. A freshly checked source/backup digest pair kept private; no intervening write after backup.
6. Permission only to migrate identity 2→5 and validate preservation, with stop/recovery criteria. It grants no organization classification/additional membership, binding, provider, financial storage/import or dashboard authority.
7. A genuine documented maintenance approval reference. None exists or was invented in this task.

This maintenance approval is separate from the five blocked company/email/binding/storage/import references. Those five do not have to be fabricated to rehearse or review a schema upgrade, and a maintenance approval does not satisfy any of them.

## Maintenance and shutdown conditions

- Stop all writers before backup: the actual API, npm/tsx watch children, development launch helpers, background/operator tools and any service capable of reopening the identity file. Disable automatic restart for the maintenance window.
- Prevent browser/API logins, password resets/setup, directory edits and provisioning during the window. Keep the application unavailable until post-migration validation and runtime cutover review.
- Identify exact process/service ownership and stop only those CRM processes. Do not kill every Node process or another application's previews.
- Confirm no active handles/writers; the exclusive source read during the proposed offline backup must succeed. A failed lock/access check is a stop condition, not a reason to force past it.
- Recheck journal mode and sidecars. Current observed mode is DELETE. If -wal, -shm or -journal files are present, or mode changes, stop for a separately reviewed SQLite-consistent checkpoint/backup plan. Do not delete sidecars or copy an active WAL database blindly.
- Do not start the old schema-2 runtime on an upgraded file. Do not let a newer runtime automatically re-upgrade a restored backup during recovery.
- Do not run normal app startup as a migration shortcut. Startup also initializes reporting and defaults identity storage from its working directory. A new worktree can create an empty .sales-auth-private/identity.sqlite, producing apparent account loss. The migration command below passes the existing file explicitly and starts no API, OAuth connection or reporting service.

## Private backup, integrity and Windows access

No actual backup has been created in this task.

The future backup contains real identity/password/session material and must never enter Git, fixtures, logs, browser roots, ordinary shared folders or this public report. Use a separately approved encrypted private backup root outside every Git ancestor and static-content directory.

Set the new backup directory owner/effective discretionary access to the intended operating account and only explicitly approved SYSTEM/administrator/recovery/backup principals. Disable inherited grants where required. Inspect both directory and child files and group access; do not assume a private-looking path or owner name restricts everyone else. Do not export a recovery key or raw database to chat.

Disk encryption of the proposed storage was not established in Prompt #17A. Until the backup's encryption/key custody/access/retention are verified, actual maintenance remains blocked. Elevated Windows administrators retain machine-level recovery powers; do not promise protection from a privileged host administrator.

Use a unique create-new backup filename. With all writers stopped and no sidecars, hold an exclusive read handle to the source while copying; never overwrite another backup. Verify source/backup SHA-256 privately, then open the backup read-only and require user_version=2, integrity_check=ok, zero foreign_key_check rows and expected administrator/credential/session metadata. Record private fingerprints of the eight legacy tables, not printed rows.

A file hash alone detects differences; it does not establish backup validity, encryption or provenance. Store the manifest next to the protected backup, bind it to the separately approved maintenance reference and validate a protected isolated restore with the matching code before the real upgrade. Do not use real identity data in automated tests.

## Exact operator command template — not executed

The following commands are for a later explicitly approved maintenance operation. They are not authorization. Approval references and backup destinations are deliberately blank. Unmodified commands stop before any backup/migration. Replace values only with an independently reviewed maintenance plan. Run in a private local PowerShell terminal; do not paste private output into chat.

### A. Resolve reviewed inputs and guards

```powershell
$ErrorActionPreference = 'Stop'
$identityFile = $null       # Exact existing private password identity file.
$backupRoot = $null         # Approved, already secured/encrypted directory.
$reviewedCheckout = $null   # The tested current-runtime checkout, not the old schema-2 code.
$reviewedCommit = $null     # Exact approved local tested commit.
$maintenanceReference = $null
$maintenanceApproved = $false
$writersStoppedAndRestartDisabled = $false
$backupAclAndEncryptionVerified = $false

if (!$maintenanceApproved -or !$maintenanceReference -or
    !$writersStoppedAndRestartDisabled -or !$backupAclAndEncryptionVerified) {
  throw 'Separate approved maintenance, shutdown and protected backup are required.'
}
foreach ($value in @($identityFile, $backupRoot, $reviewedCheckout, $reviewedCommit)) {
  if (!$value -or $value.StartsWith('<')) { throw 'An exact reviewed input is missing.' }
}
if (!(Test-Path -LiteralPath $identityFile -PathType Leaf) -or
    !(Test-Path -LiteralPath $backupRoot -PathType Container)) {
  throw 'The reviewed existing identity file and approved backup root must exist.'
}
$identityFile = (Resolve-Path -LiteralPath $identityFile).Path
$backupRoot = (Resolve-Path -LiteralPath $backupRoot).Path
$reviewedCheckout = (Resolve-Path -LiteralPath $reviewedCheckout).Path
foreach ($item in @($identityFile, $backupRoot)) {
  $cursor = Get-Item -LiteralPath $item -Force
  while ($cursor) {
    if (($cursor.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
      throw 'Reparse redirection requires separate review.'
    }
    if ($item -eq $backupRoot -and $cursor.PSIsContainer -and
        (Test-Path -LiteralPath (Join-Path $cursor.FullName '.git'))) {
      throw 'Private backups must remain outside Git repositories.'
    }
    $next = Split-Path -Path $cursor.FullName -Parent
    if (!$next -or $next -eq $cursor.FullName) { break }
    $cursor = Get-Item -LiteralPath $next -Force
  }
}
# Keep the reviewed existing identity target in its ignored private directory.
# Only the backup root must be outside every Git repository.
```

The existing identity file remains in its original managed worktree's ignored private directory. Review that exact existing target as part of the maintenance approval; do not relocate, duplicate or bootstrap the administrator database. The backup root must be outside Git. Existing ignored identity storage does not require a new tenant/storage exception.

### B. Consistent closed-file backup

After the exact existing target and all maintenance/backup guards have been reviewed and approved:

```powershell
if ((git -C $reviewedCheckout rev-parse HEAD).Trim() -ne $reviewedCommit) {
  throw 'Reviewed runtime commit changed.'
}
foreach ($suffix in @('-wal', '-shm', '-journal')) {
  if (Test-Path -LiteralPath ($identityFile + $suffix)) {
    throw 'SQLite sidecar present; stop for a consistent-backup review.'
  }
}
$stamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ')
$backupFile = Join-Path $backupRoot ('identity-v2-' + $stamp + '.sqlite')
$sourceStream = $null
$backupStream = $null
try {
  $sourceStream = [IO.File]::Open($identityFile, [IO.FileMode]::Open,
    [IO.FileAccess]::Read, [IO.FileShare]::None)
  $backupStream = [IO.File]::Open($backupFile, [IO.FileMode]::CreateNew,
    [IO.FileAccess]::Write, [IO.FileShare]::None)
  $sourceStream.CopyTo($backupStream)
  $backupStream.Flush($true)
} finally {
  if ($backupStream) { $backupStream.Dispose() }
  if ($sourceStream) { $sourceStream.Dispose() }
}
if ((Get-FileHash -LiteralPath $identityFile -Algorithm SHA256).Hash -ne
    (Get-FileHash -LiteralPath $backupFile -Algorithm SHA256).Hash) {
  throw 'Backup/source digest mismatch.'
}
# Do not print the private digests or database contents.
```

Verify backup ACL/effective access, protected restore and integrity before proceeding. Never reuse a partial backup after failure.

### C. Explicit identity-only migration with preservation checks

The following invokes only the existing identity loader. It starts no API/server, connector, scheduler, reporting database or provisioning workflow. It requires the approved existing target and its verified backup and compares all eight legacy-table fingerprints privately.

```powershell
$env:DIZZLE_APPROVED_IDENTITY_FILE = $identityFile
$env:DIZZLE_APPROVED_IDENTITY_BACKUP = $backupFile
$env:DIZZLE_IDENTITY_MAINTENANCE_REFERENCE = $maintenanceReference
Push-Location -LiteralPath $reviewedCheckout
try {
  $code = @'
import {DatabaseSync} from "node:sqlite";
import {readFileSync,lstatSync,realpathSync} from "node:fs";
import {createHash} from "node:crypto";
import {openSalesIdentity} from "./server/sales-crm/auth/store.ts";
const path=process.env.DIZZLE_APPROVED_IDENTITY_FILE;
const backup=process.env.DIZZLE_APPROVED_IDENTITY_BACKUP;
if(!path||!backup||!process.env.DIZZLE_IDENTITY_MAINTENANCE_REFERENCE)
  throw Error("Approved maintenance inputs required.");
for(const file of [path,backup])
  if(!lstatSync(file).isFile()||lstatSync(file).isSymbolicLink()||realpathSync(file)!==file)
    throw Error("Reviewed canonical regular files required.");
const sha=file=>createHash("sha256").update(readFileSync(file)).digest("hex");
if(sha(path)!==sha(backup))throw Error("Source differs from approved backup.");
const tables=["sales_users","sales_user_zoho_mappings","sales_sessions","sales_identity_audit",
 "sales_password_credentials","sales_password_actions","sales_password_reset_requests","sales_password_rate_limits"];
const fingerprint=db=>createHash("sha256").update(JSON.stringify(tables.map(table=>
 [table,db.prepare("SELECT * FROM "+table+" ORDER BY rowid").all()]))).digest("hex");
function validate(db,version){
 if(Number(db.prepare("PRAGMA user_version").get().user_version)!==version)
  throw Error("Unexpected identity schema.");
 if(!db.prepare("PRAGMA integrity_check").all().every(r=>r.integrity_check==="ok")||
    db.prepare("PRAGMA foreign_key_check").all().length)
  throw Error("Identity integrity check failed.");
 const admins=Number(db.prepare("SELECT COUNT(*) AS count FROM sales_users u WHERE u.role=\'admin\' AND u.status=\'active\' AND EXISTS(SELECT 1 FROM sales_password_credentials c WHERE c.user_id=u.id AND c.password_hash IS NOT NULL)").get().count);
 if(admins!==1)throw Error("Unexpected active administrator state.");
}
let original;
for(const file of [backup,path]){
 const db=new DatabaseSync(file,{readOnly:true});
 try{
  validate(db,2);
  const digest=fingerprint(db);
  if(original&&original!==digest)throw Error("Backup legacy state mismatch.");
  original=digest;
 }finally{db.close();}
}
const identity=openSalesIdentity(path);
identity.close();
const upgraded=new DatabaseSync(path,{readOnly:true});
try{
 validate(upgraded,5);
 if(fingerprint(upgraded)!==original)throw Error("Legacy identity preservation failed.");
 const live=Number(upgraded.prepare(
  "SELECT COUNT(*) AS count FROM sales_organizations WHERE source_kind='live'").get().count);
 const bindings=Number(upgraded.prepare("SELECT COUNT(*) AS count FROM sales_binding_events").get().count);
 const workers=Number(upgraded.prepare("SELECT COUNT(*) AS count FROM sales_import_workload_context").get().count);
 if(live||bindings||workers)throw Error("Unexpected activation state; stop for review.");
 console.log("Identity schema 5 validated; legacy state preserved; no activation.");
}finally{upgraded.close();}
'@
  $code | node --import tsx --input-type=module -
  if ($LASTEXITCODE -ne 0) { throw 'Migration/validation failed; keep maintenance active.' }
} finally {
  Pop-Location
  Remove-Item Env:DIZZLE_APPROVED_IDENTITY_FILE -ErrorAction SilentlyContinue
  Remove-Item Env:DIZZLE_APPROVED_IDENTITY_BACKUP -ErrorAction SilentlyContinue
  Remove-Item Env:DIZZLE_IDENTITY_MAINTENANCE_REFERENCE -ErrorAction SilentlyContinue
}
```

These are reviewable command templates, not a new approved maintenance executable. The application's migration/backup/restore behaviors were rehearsed on synthetic data. The real command sequence, exact target, ACL/encryption and runtime cutover must be separately finalized/approved before use. Do not run these blocks during Prompt #17B.

## Post-migration validation and cutover

Keep maintenance active until all checks pass:

- Exact file/path/source hash and schema 5, integrity_check=ok and zero FK violations.
- Private fingerprints of all eight original tables match the verified pre-migration snapshot.
- The same existing administrator ID/home role/status/password credential remains; no password code, default user or session is issued by validation.
- Existing home association is projected to a home/unclassified membership; original mappings/owners preserved; no dizzle-distribution live classification/additional membership/binding/workload exists.
- New tables/constraints/triggers are present in the correct version; loader repeat open creates no duplicates.
- Live import, both financial dashboards, invoice/PDF views, commissions, scheduler/backfill and provider access remain off.
- Existing actual expired sessions are not extended. A separate approved browser login may then verify usability; never request a password/token through chat.
- Review current-runtime launch with the same explicit identity source and isolated reporting initialization before reopening service. Do not restart an old max-version-2 backend or a new empty-directory bootstrap. No runtime path change was implemented here.

The example checks are bounded to the inspected actual schema-2 state with no live company/binding/import rows. Any unexpected preexisting activated data changes the maintenance plan and must be separately reviewed; do not delete it to make the checks pass.

## Recovery and rollback

If migration fails before commit, the loader rolls back the whole pending chain; verify schema 2/integrity/fingerprint and keep the app stopped until the failure is understood. Do not keep retrying locks or override constraints. If post-commit validation fails, preserve the failed schema-5 file for diagnosis and restore the verified pre-upgrade backup under the approved recovery procedure.

1. Stop/recheck every writer and automatic restart; block API/browser use.
2. Revalidate the backup's private hash, schema 2, integrity/FKs, ACL/encryption and approved target.
3. Quarantine the failed target under a unique reviewed filename in its exact identity directory. Verify both resolved absolute paths remain within that reviewed directory before any move; never move recursively or overwrite another quarantine.
4. Restore the closed verified backup with create-new semantics to the original exact target, using the same reviewed owner/effective ACL. Do not move real identity material into fixtures or Git.
5. Recheck the restored hash matches backup; confirm schema 2 and integrity/FKs. Restore the matching reviewed schema-2 runtime and data-path configuration.
6. Keep the newer runtime stopped so it cannot immediately re-upgrade the restored file. Review lost post-backup changes/session policy before allowing access. No automatic credential reset or account replacement is part of rollback.

Example file operations after the recovery conditions/authorization above, with paths freshly validated and no sidecars:

```powershell
$identityDirectory = (Resolve-Path -LiteralPath (Split-Path $identityFile -Parent)).Path
$quarantine = Join-Path $identityDirectory ('identity-failed-' + [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssZ') + '.sqlite')
if ([IO.Path]::GetFullPath((Split-Path $identityFile -Parent)) -ne $identityDirectory -or
    [IO.Path]::GetFullPath((Split-Path $quarantine -Parent)) -ne $identityDirectory -or
    (Test-Path -LiteralPath $quarantine)) {
  throw 'Recovery paths changed or quarantine already exists.'
}
Move-Item -LiteralPath $identityFile -Destination $quarantine
$inStream = $null
$outStream = $null
try {
  $inStream = [IO.File]::OpenRead($backupFile)
  $outStream = [IO.File]::Open($identityFile, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
  $inStream.CopyTo($outStream)
  $outStream.Flush($true)
} finally {
  if ($outStream) { $outStream.Dispose() }
  if ($inStream) { $inStream.Dispose() }
}
if ((Get-FileHash -LiteralPath $identityFile -Algorithm SHA256).Hash -ne
    (Get-FileHash -LiteralPath $backupFile -Algorithm SHA256).Hash) {
  throw 'Restored file verification failed; remain in maintenance.'
}
```

No real backup, quarantine, restore, directory ACL change or actual move was executed here. Rehearsal used only closed fictional files.

## Stop conditions

Stop before backup/migration if approval, exact target/runtime, exclusive access, verified encryption/ACL/backup/restore, maintenance window or compatible runtime cutover is missing. Also stop for schema other than exactly 2, a Google/session store instead of the password database, a path conflict/reparse redirection, sidecars/WAL state, hash drift, an unsupported/newer version, corruption/FK errors, unreviewed SQL/dependencies or changed administrator state.

Stop after migration for any failed preservation/integrity/activation check. Keep services unavailable and follow approved recovery; never bootstrap a new administrator, edit password/session rows, force a binding, delete evidence, lower user_version or improvise a destructive SQL rollback.

## Organization approval sequence after migration readiness

All steps remain unapproved; this prompt authorizes none of their real execution:

1. Independently verify the administrator's company email/company identity. Record actual evidence source, verifier, time and scope in a controlled private record and assign a new documented reference only after verification. No reference is invented here.
2. Separately approve identity maintenance/backup/runtime cutover described above. This creates schema/home projections only.
3. Confirm dizzle-distribution remains conflict-free; obtain genuine sign-in with existing unchanged credentials. Prepare the canonical company plan with the real existing user ID and documented email evidence.
4. Explicitly approve the real company provisioning and the existing administrator's additional admin membership in that exact plan. Keep home demo-o1 and the same account/password. Future employees require their own approved additional memberships and stable salesperson mappings.
5. Generate/approve the exact provisioning digest using planProvisioning/applyProvisioning within its 15-minute window, matching server reference/digest. A changed/expired plan requires a fresh review. Its deliberate session invalidation/re-login is separately acknowledged.
6. After company/membership validation, separately approve the Zoho 821729823/existing-zoho-readonly binding, freshly checking expected revision 0/resulting 1 only if unchanged. Binding still grants no live import or reporting.
7. Separately approve private financial storage, owner/effective ACL, encryption/key custody, backup/restore/retention and its documented reference. An identity backup approval does not approve invoice storage.
8. Build a complete import plan with the actual binding revision, operator ID kept private, frozen current Los Angeles end date, storage evidence and separate import reference. Use canonical importPlanSchema/importPlanDigest; proposed first limits remain 40 Inventory GETs/10 detail IDs/2 Accounts refreshes, one page/chunk/execution, zero transport retries, no rescan, unknown population null/null.
9. Obtain a separate final bounded execution approval before enabling any import capability. No scheduled/full backfill, live dashboard/Verified recognition, commissions, publication or deployment is implied.

The five blocked real references remain: independent company-email evidence, company provisioning, Zoho binding, private financial storage and live import authorization. No canonical real provisioning/import digest can be generated from null references and absent approved source state.

## Verification and remaining blockers

- Eight new synthetic migration/recovery checks passed.
- Full Vitest: 511 passed across 26 files.
- TypeScript and build passed.
- Chromium: disabled4 + fixture9 + session7 + password8 + historical10 + tenant12 + Management12 + import12 = 74 passed across eight isolated modes.
- Lint not run; no lint script/configuration exists.
- Existing authentication, tenant isolation, Operational/Verified distinction, protected PDFs/evidence, import denials and warehouse regression checks pass.
- Actual identity integrity/FK inspection was read-only; original bytes unchanged. No real administrator/customer/credential data entered tests.
- No actual schema migration/backup, tenant/member/binding action, Inventory/Accounts/Management database request, financial activation, push, merge or deployment.

Remaining blockers: separate real maintenance approval/reference, encrypted private backup/ACL/restore evidence, exact existing target, writer shutdown/window, compatible current-runtime launch/rollback, and the five original undocumented evidence/approval references. Main's shared identity/schema/session/routing deployment conflicts remain separate.

**Next authorized action:** review this report and finalize the real maintenance/backup/runtime plan. Any actual schema upgrade requires a separate explicit authorization. Stop here; the real organization stays inactive.
