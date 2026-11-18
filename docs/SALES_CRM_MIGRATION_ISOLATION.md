# Independent identity migration and guarded runtime cutover

Prompt #17D · November 17, 2026 · America/Los_Angeles.

**Technical result: GO for the tested identity-only procedure. Authorization result: NO-GO for real inspection, backup, migration, shutdown or cutover.** Only synthetic files and owned test children were used. No real identity/reporting database, private environment, OAuth grant, administrator session or existing application process was inspected or changed in this task.

## 1. Checkpoint and scope

Starting commit: c594df6ae1c41ca377b1cb211aa4f3ffca8929d3. That checkpoint belongs to feature/sales-crm-identity-cutover-runbook; the older feature/sales-crm-identity-migration-readiness remains at 52643bd. Implementation branch: feature/sales-crm-migration-isolation. The ending commit is recorded in the delivered report; this file travels with that commit.

Historical Prompt #17C observations were identity schema 2 and reporting schema 1. They were **not refreshed** here. Identity target is 5; enabled reporting requires 7. This task authorizes implementation, disposable rehearsal and documentation only. No push, merge, deployment, Management changes, tenant provisioning, binding, import or live report activation.

## 2. Pre-change automatic-path audit

Recorded before implementation:

| Path | Before this change |
|---|---|
| server/index.ts; dev:api; direct API; scripts/dev.ts | CRM flag opens reporting first, then identity when authentication is enabled |
| Reporting initialization | cwd/.sales-reporting-demo/invoices.sqlite; creates directory/file, applies reporting 001–007 through shared loader, writes fixture salesperson metadata and may seed/resume synthetic invoices |
| Identity initialization | cwd/.sales-auth-private/identity.sqlite; creates directory/file and applies identity 001–005 through shared loader |
| Administrator bootstrap/recovery scripts | Default identity opener can create/migrate; then issues a setup/reset code. Never an inspection or maintenance substitute |
| Shared server/sqlite.ts | One transactional migration loop using user_version, BEGIN IMMEDIATE and ordered existing SQL |
| Source-bound financial store openers | Existing reporting loader behind source/capability/import guards; potentially migrate the selected authorized store, not part of identity maintenance |
| Browser/unit helpers | Memory or explicit disposable stores; test guards. Not operational launchers |
| Vite/feature flags | Vite does not open SQLite. Flags in the API decide which initializers run |
| Workers | No scheduled production worker starts. Import service is separately flagged/authorized and executes only on explicit operations |

The reporting 1→7 migration and fixture writes made a normal current-runtime launch unsuitable for identity-only authorization. Changing cwd could also silently create an empty replacement administrator database.

## 3. Separation implemented

The same server/sqlite.ts framework still owns ordered SQL, version checks, transactions and rollback. Its optional settings add existing-file-only opens, expected versions, exclusive migration and pre/post validation hooks. A current-schema mode runs no migration SQL. Defaults retain existing local demo behavior; existing callers do not need to change.

Identity migration URLs are centralized without changing any SQL. The new maintenance module imports identity/schema/common filesystem helpers only. It does not import reporting initializers, Zoho configuration, application startup or provisioning tools.

The maintenance command requires all of:

- Separate enabled operator approval, exact canonical plan digest/reference and an unexpired window of at most one hour.
- Explicit absolute canonical identity/reporting paths; distinct file identities, including hard-link aliases.
- Existing identity version 2 or an already migrated version 5. Versions 0/1/3/4/future, missing/redirected files and reporting-shaped databases fail closed.
- Quiescent rollback-journal source, no WAL/SHM/journal sidecars and verified Windows file ownership. Unknown ownership fails closed.
- Approved private backup plus exact private-manifest hashes, matching source/reference, a verified schema-2 snapshot and a distinct private restore-check artifact outside Git.
- Matching schema/legacy-row fingerprints before the write connection, then again after acquiring BEGIN EXCLUSIVE. Ownership is checked again under that lock; only the command's own PID is allowed then.
- Successful integrity/FK checks and preservation of every row in the eight legacy identity tables after 003,004,005, before commit. No added live organization, additional membership, binding event or import context.

No backup, file creation, reporting open, provider request, code issuance or account reset is performed by this command. The sole writable SQLite connection targets the existing approved identity file using mode=rw, which cannot create a missing target.

Version 4 projects existing home associations into unclassified organizations/home memberships; it does not move users to the proposed real company. Repeating maintenance before runtime resumes returns already-current, without duplicated projections. If later login/account activity changes old rows, the old approval/backup no longer matches: stop for new review.

## 4. Read-only preflight

**Future commands only; do not run against real files without separate inspection permission.** In the reviewed checkout:

~~~powershell
npm run db:preflight -- --identity "$identityFile" --reporting "$reportingFile"
if ($LASTEXITCODE -ne 0) { throw 'Resolve the reported technical blockers before maintenance.' }
~~~

Both arguments must be explicit absolute existing paths. There is no default path, dotenv loading or application startup. Exit 0 means identity is a technical candidate, 2 means detected blockers, 1 means invalid invocation.

The inspector reads only the main SQLite file's 100-byte header plus filesystem metadata and sidecar existence. It opens **zero SQLite connections**, never creates a database or SQLite journal/sidecar, and queries Windows Restart Manager only for the explicit resources. The PowerShell 7 helper compiles its query-only interop in memory; it has no shutdown/restart operation. PowerShell/runtime loading may use ordinary OS caches; file reads can update OS access metadata. No database-content/mtime mutation is intended or observed in fixtures.

Output includes paths, header versions, required identity migrations, journal format, sidecar presence, resource-user PIDs and blockers. It always reports executionPermitted=false and identityKindVerified=false: a header does not establish database kind or approval. WAL/active writers may make the main-file version stale. Reporting schema 1 or a reporting owner is recorded but does not block identity-only work unless paths alias. Do not treat a missing reporting file as proof of a correct configuration.

Supported execution ownership verification is Windows with PowerShell 7 (pwsh.exe). Missing/unavailable native inspection is blocked; it does not silently assume unused. The inspector never prints employee rows, hashes, passwords, OAuth secrets or sessions. Keep its path/PID output private.

## 5. Exact identity-only command

~~~powershell
npm run db:migrate:identity -- --plan "$planFile"
if ($LASTEXITCODE -ne 0) { throw 'Identity maintenance stopped; keep clients stopped and investigate.' }
~~~

This is the replacement for the earlier Prompt #17C inline migration payload. The historical payload remains solely for reproducible synthetic tests. Do not use administrator bootstrap/recovery, npm run dev, schema-version edits or the old inline migration to bypass these guards.

The private plan is strict JSON:

~~~json
{
  "version": 1,
  "operation": "identity-2-to-5",
  "identityPath": "<approved existing absolute path>",
  "reportingPath": "<confirmed distinct absolute path>",
  "backupPath": "<approved existing private snapshot>",
  "backupManifestPath": "<approved existing private manifest>",
  "backupSha256": "<64 lowercase hex characters, privately recorded>",
  "backupManifestSha256": "<64 lowercase hex characters, privately recorded>",
  "approvalReference": "<genuine separately documented maintenance reference>",
  "createdAt": 0,
  "expiresAt": 0
}
~~~

The placeholders/zero times deliberately cannot execute. Use actual UTC epoch milliseconds at approved preparation; expiry must follow creation by at most 3,600,000 ms. Reference syntax is 1–64 letters/digits/underscore/dot/hyphen, starting with a letter/digit. A well-formed label or environment flag does not establish human approval.

Operator variables, **unset/false by default**, are SALES_IDENTITY_MAINTENANCE_ENABLED, SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST and SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE. Only the approved process receives these values. The plan and backup evidence must be regular canonical files outside every Git root. The CLI emits a sanitized result (versions/migration names/preservation flags), never legacy fingerprints or account/token material.

## 6. Backup, integrity and rollback proof

The existing [Prompt #17C backup/restore runbook](SALES_CRM_IDENTITY_CUTOVER_RUNBOOK.md#8-sqlite-consistent-backup-and-private-restore-verification) remains the native SQLite backup procedure. It captures committed WAL contents through the installed Node 24 backup API, reserves unique private destinations, verifies schema/integrity/FKs and private legacy/schema fingerprints, makes a distinct restore-check copy and writes a verified manifest only on success.

Existing 16 readiness/runbook tests remain passing: committed WAL included; backup/restore retain original credential/session rows; abrupt owned-child termination rolls back; later migration failure rolls back the entire chain/version; corrupted/existing backup destinations fail; exact documented backup/migration/restore payloads execute only on fictional files; schema-2-compatible old runtime authenticates the restored fixture.

New tests additionally prove no identity write before approved backup evidence, ownership/lock rejection, repeat safety, post-validation rollback and unchanged reporting bytes/schema on both success and failure. Backups and restore-check copies are opened immutable/read-only only after standalone validation and approved hashes. The source must use rollback format with no sidecars; the command never deletes sidecars, checkpoints WAL or flips journal mode. If WAL remains, stop for separately reviewed quiescence/checkpoint handling and refreshed backup evidence.

Native backup integrity is not encryption or authorization. Before real backup: verify encrypted volume/container, key custody, canonical private destination outside Git/static/browser/Zoho-secret roots, NTFS owner/effective ACL, inheritance and child-file grants, retention and recovery authority. POSIX mode 0600 does not establish Windows ACL protection. Hashes/fingerprints stay private, including hashes of credential-containing files.

No down migrations exist. Approved rollback requires quiescence, verification of the approved schema-2 snapshot/manifest/private restore evidence, unique protected quarantine of the failed identity and relevant sidecars, then native backup restore into the absent original path. Do not overwrite or delete a database, reset user_version, create a replacement administrator or replay tokens. Use the exact guarded quarantine and restore commands in [runbook section 13](SALES_CRM_IDENTITY_CUTOVER_RUNBOOK.md#13-concrete-recovery-command-templates), with separate recovery approval.

The previous compatible source is a0455ed4fd3384d31a22f4312d6ed0735fcd4ab2 in the existing password checkout. Resume it with the original working directory and identity-2/reporting-1 only after approved recovery/path/port checks. The current guarded runtime rejects restored schema 2. Account/login writes after backup can be lost on restore; the approved rollback window must address those writes explicitly.

## 7. Windows process checklist — prepared, not executed

Historical PID/port observations in Prompt #17C are stale evidence, not stop targets. No real process inventory was refreshed here.

Potential holders include the original password-worktree API/custom preview, other checkout API children, tsx/dev watchers that restart them, administrator CLI, SQLite tools and editors with DB plugins. Vite alone does not own SQLite, but its parent launcher can restart the API. A separate OAuth backend must not be stopped merely because it occupies an attractive port.

Under separate inspection approval, inspect only the reviewed ports/resource paths:

~~~powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.Name -in @('node.exe','pwsh.exe','powershell.exe') } |
  Select-Object ProcessId,ParentProcessId,ExecutablePath,CommandLine
Get-NetTCPConnection -State Listen |
  Where-Object { $_.LocalPort -in @($approvedApiPort,$approvedWebPort) } |
  Select-Object LocalAddress,LocalPort,OwningProcess
pwsh.exe -NoProfile -NonInteractive -File .\server\windows-database-users.ps1 -DatabasePath "$identityFile"
~~~

Command lines may contain private data; inspect locally and do not paste raw inventory into reports. Review each PID's worktree, parent/restart supervisor, resource ownership and port. No kill-by-name, stale PID, recursive wildcard stop or arbitrary port eviction.

After explicit named shutdown approval: close reviewed UI/tools, stop approved parent watchers first, gracefully stop approved API children using their own terminal, then stop the approved frontend if needed. If forced termination becomes necessary, obtain authority for the exact current PID after rechecking start time/command. Do not guess.

Repeat the explicit resource query; require unused. Under approved maintenance, also test a short FileShare.None open without writing:

~~~powershell
$probe=[IO.File]::Open($identityFile,[IO.FileMode]::Open,[IO.FileAccess]::Read,[IO.FileShare]::None)
try { } finally { $probe.Dispose() }
~~~

This is corroboration, not proof against future reopen. Freeze automatic restarts for the entire window; the maintenance command additionally verifies ownership and an exclusive SQLite transaction. Any unknown owner, unconfirmed path, new writer or absent backup stops the operation.

## 8. Eventual approved maintenance procedure

Every step below is proposed; none was executed on real data.

1. Obtain genuine scoped maintenance/inspection/shutdown/backup/migration/cutover/recovery authority. Freeze exact candidate and old commits, original paths, approved process/port set, window and protected backup details. Do not use this prompt as authority.
2. Review source hashes/migration SQL and Git state. Assign a recovery operator; retain a known schema-2-compatible source/runtime. No code pull/install/update during the window.
3. Under inspection permission run header-only preflight; verify path provenance/identity kind separately. Confirm the expected existing administrator/population privately. Unexpected schema/state stops.
4. Shut down only the approved current holders/watchers; corroborate no resource user and FileShare.None access. Prevent automatic restart. Do not touch reporting clients merely to migrate identity unless they also hold identity.
5. Create and validate the approved SQLite-consistent identity backup, manifest and distinct private restore-check using Prompt #17C sections 7–8. Apply/verify approved ACL/encryption/retention on every artifact. All remain private; no real fixture copies.
6. Prepare a new frozen private plan and have its exact digest/reference approved. The following template is for that future approved window, using already verified canonical inputs from the prior steps:

~~~powershell
$planFile=Join-Path $backupRoot ("identity-maintenance-"+[guid]::NewGuid().ToString('N')+".json")
$created=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$plan=[ordered]@{
 version=1; operation='identity-2-to-5'
 identityPath=$identityFile; reportingPath=$reportingFile
 backupPath=$backupFile; backupManifestPath=$manifestFile
 backupSha256=(Get-FileHash -LiteralPath $backupFile -Algorithm SHA256).Hash.ToLowerInvariant()
 backupManifestSha256=(Get-FileHash -LiteralPath $manifestFile -Algorithm SHA256).Hash.ToLowerInvariant()
 approvalReference=$maintenanceReference
 createdAt=$created; expiresAt=$created+1800000
}
# Create-new in the already approved protected directory; never overwrite a plan.
$planBytes=[Text.UTF8Encoding]::new($false).GetBytes(($plan | ConvertTo-Json))
$planStream=[IO.File]::Open($planFile,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
try { $planStream.Write($planBytes,0,$planBytes.Length) } finally { $planStream.Dispose() }
# Check inherited/effective ACL and encrypting-volume protection before proceeding.
$env:DIZZLE_MAINTENANCE_PLAN_FILE=$planFile
$digestCode=@'
import {identityMaintenanceDigest,readIdentityMaintenancePlan} from "./server/sales-crm/auth/maintenance.ts";
process.stdout.write(identityMaintenanceDigest(readIdentityMaintenancePlan(process.env.DIZZLE_MAINTENANCE_PLAN_FILE)));
'@
# Run in the exact reviewed candidate checkout; capture privately, do not print.
$preparedDigest=$digestCode | node --import tsx --input-type=module -
if ($LASTEXITCODE -ne 0) { throw 'Plan validation failed.' }
~~~

7. Stop again if the plan/backup/source/window/owners changed. Approval must bind the exact prepared digest. Only after that independent explicit approval, pass the approved values privately:

~~~powershell
$env:SALES_IDENTITY_MAINTENANCE_ENABLED='true'
$env:SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST=$approvedPlanDigest
$env:SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE=$maintenanceReference
try {
 npm run db:migrate:identity -- --plan "$planFile"
 if ($LASTEXITCODE -ne 0) { throw 'Migration failed. Remain in maintenance.' }
} finally {
 Remove-Item Env:SALES_IDENTITY_MAINTENANCE_ENABLED -ErrorAction SilentlyContinue
 Remove-Item Env:SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST -ErrorAction SilentlyContinue
 Remove-Item Env:SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE -ErrorAction SilentlyContinue
 Remove-Item Env:DIZZLE_MAINTENANCE_PLAN_FILE -ErrorAction SilentlyContinue
}
~~~

8. Under approved post-inspection verify schema 5, integrity/FKs, unchanged legacy/admin/password/session rows, projected home membership, zero unintended additional memberships/live organizations/binding/workload activation. Compare reporting's approved before/after evidence only if separately authorized; the command does not open it.
9. Reporting remains schema 1. No attempt to enable it accompanies this operation. Any migration/backup/import/financial use of reporting is a separate review. Use only the guarded reporting-disabled startup below.
10. Validate the approved administrator's own browser login, account settings and directory after separate permission for normal session/last-login/rate-limit writes. No password reset, code issuance, employee creation or membership change is required. Expired sessions remain expired; cookie/origin compatibility is unchanged.
11. If any check fails, keep candidate/watchers stopped. Follow separately approved rollback. Record private artifacts/status; do not improvise an empty database or automatic downgrade.

All variables in these templates are operator inputs, not configured references. Initialize from the actual approved maintenance record; missing values mean stop. No real reference is supplied by this document.

## 9. Guarded account-only runtime cutover

Opt-in flags isolate runtime from maintenance:

| Variable | Meaning |
|---|---|
| SALES_DATABASE_STARTUP_MODE | automatic default preserves prior demo behavior; guarded refuses automatic DDL |
| SALES_IDENTITY_DATABASE_PATH | Required canonical absolute existing identity in guarded mode; no fallback/create |
| SALES_REPORTING_DATABASE_PATH | Explicit absolute reporting target when enabled; documented distinct target when disabled |
| SALES_REPORTING_ENABLED | true default; false skips reporting initialization completely |
| Existing authentication flags | CRM/auth/password must be enabled for guarded CRM startup |

Guarded startup validates enabled headers before any database initializer. Identity must already be 5 and identity-shaped; if reporting is enabled it must independently be 7 and reporting-shaped. Current-schema reporting skips salesperson refresh/seed/sync and refuses source-bound financial stores. It does not pretend reporting 1 is compatible.

For the authorized account-only cutover, reporting is false. Reporting's path is not opened, validated through SQLite or migrated; identity current-mode runs no DDL or account mutation at startup. The API labels financial availability false and returns 503 for authenticated reporting/invoice/PDF/products, methods/evidence/reconciliation/Operational/import requests. UI shows unavailability instead of synthetic/zero financial totals and makes no financial fetches. Account Settings and administrator directory remain available; backend role/session/CSRF enforcement is unchanged.

Guarded mode rejects enabled Zoho, tenant authorization/provisioning and live import configuration. Financial capabilities remain empty; no binding can be approved implicitly. No real financial/reporting activation is enabled by a successful identity migration.

Proposed API startup after explicit cutover approval, in the frozen candidate checkout:

~~~powershell
$env:NODE_ENV='development'
$env:SALES_CRM_ENABLED='true'
$env:SALES_CRM_AUTH_ENABLED='true'
$env:SALES_CRM_PASSWORD_ENABLED='true'
$env:SALES_DATABASE_STARTUP_MODE='guarded'
$env:SALES_IDENTITY_DATABASE_PATH=$identityFile
$env:SALES_REPORTING_DATABASE_PATH=$reportingFile
$env:SALES_REPORTING_ENABLED='false'
$env:ZOHO_ENABLED='false'
$env:SALES_ZOHO_LIVE_IMPORT_ENABLED='false'
$env:SALES_OPERATIONAL_IMPORT_PANEL_ENABLED='false'
$env:SALES_TENANT_AUTHORIZATION_ENABLED='false'
$env:SALES_MANAGEMENT_ENGINE_ENABLED='false'
$env:SALES_HISTORICAL_EVIDENCE_ENABLED='false'
$env:SALES_ZOHO_TENANT_ID=''
$env:SALES_ZOHO_APPROVAL_REFERENCE=''
$env:SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE=''
$env:SALES_TENANT_PROVISIONING_PLAN_DIGEST=''
$env:SALES_ZOHO_IMPORT_PLAN_PATH=''
$env:SALES_ZOHO_IMPORT_APPROVED_DIGEST=''
$env:SALES_ZOHO_IMPORT_APPROVAL_REFERENCE=''
$env:DIZZLE_API_PORT=[string]$approvedApiPort
$env:DIZZLE_WEB_PORT=[string]$approvedWebPort
npm run dev:api
~~~

Launch Vite in a separate approved shell with the same CRM/auth/password frontend flags and exact approved API/web ports, using npm run dev:web. Verify the intended checkout/guarded API is serving it. Do not load the OAuth private environment into this account-only shell. Do not change the saved grant/credentials. Choose ports only after approved ownership review; do not evict an unrelated server.

Existing local session cookies use __Host-dizzle_sales_session, Secure/HttpOnly/SameSite=Lax, host scope, 8-hour absolute/30-minute idle lifetime. Different ports do not isolate host cookies; review coexistence and approved sign-in/sign-out effects. Never log cookie contents or reuse an exposed token.

Legacy automatic mode deliberately still creates/migrates demo stores. This avoids breaking existing demos/tests; it is **not** the real maintenance/cutover path. Administrator bootstrap/recovery also remain outside this procedure. This local fixture API still refuses NODE_ENV=production; no production deployment workflow was added.

## 10. Synthetic verification results

TypeScript and build pass. Full Vitest: **546 passed, 27 files**, including the 27 new migration-isolation checks and all 16 prior backup/readiness checks. Chromium: **82 passed across nine modes** (guarded8, disabled4, fixture9, session7, password8, historical10, tenant12, Management12, import12). The three original invoice-to-warehouse checks run in every browser mode. No separate lint configuration exists.

New proof includes:

- Full identity 2→5 and repeat5 with no reporting SQLite open. Constructor instrumentation accounts for all three immutable probes and the single shared-loader identity connection. Reporting stays byte-identical/version1.
- Reporting exclusively locked or even non-SQLite sentinel: identity maintenance succeeds independently.
- Aliased/hard-linked/wrong-type/missing paths, unexpected versions, disabled/forged/stale approvals, changed/missing backup/restore evidence, source drift, active/unknown owners and late ownership changes reject.
- Competing writer and failing post-hook roll back the entire pending chain. Reporting untouched.
- Native Windows resource query identifies only an owned fictional child; preflight CLI creates no DB/sidecars and opens zero SQLite connections.
- Actual maintenance CLI uses native ownership checks and a fictional private backup/restore manifest, succeeds and safely repeats.
- Actual guarded API from new cwd uses preserved fictional admin/password/session, keeps reporting1 locked and untouched, creates no default replacement directory, denies unauthenticated/rep administration, keeps provider unavailable.
- Old identity or enabled old reporting makes actual startup exit before either file changes. Existing reporting7 current-mode opens with zero SQL changes/no seed refresh.
- Mobile browser login/refresh, Account Settings, directory, backend denial, reporting-unavailability/no-fetch and sign-out/re-login work. Existing Operational/Verified/tenant/Zoho/warehouse controls continue passing.

Initial failures were a native interop FILETIME name ambiguity and a browser selector matching both header and directory email; corrected before the passing runs. Test logs contain fictional data only. Node's experimental SQLite/terminal-color notices are expected. Real-client portability, encrypted storage and authorized real cutover are not certified by synthetic tests.

## 11. Approvals and remaining blockers

Real execution remains NO-GO until a genuine maintenance record covers:

1. Exact existing identity/reporting paths and path/owner inspection; approved candidate/old full commits and identity SQL.
2. Named maintenance window, current process/restart/port ownership, exact shutdown/start set and recovery operator.
3. Encrypted private backup/manifest/restore destinations, effective ACL/key custody, retention and disposal authority.
4. Consistent backup, private restore evidence, frozen matching source and unexpired exact plan digest/reference.
5. Identity-only 2→5 authorization, preservation/stop criteria, account-only guarded startup and permitted normal administrator login/session writes.
6. Rollback authorization/compatible runtime/ports and treatment of any post-backup writes. Reporting stays disabled; upgrading it requires another review.

All five independent business references remain undocumented/blocked: administrator company-email verification, company provisioning (including explicit additional administrator membership), Zoho binding, private financial storage and live import approval. Maintenance authority does not substitute for them.

No actual data was re-inspected, so earlier counts/versions/owner PIDs must not be represented as current verification. No claim of real backup encryption, completed migration, active real-company membership, working live invoice import or live reporting is made.

## 12. Updated recommendation and next authorized action

The reporting-coupling blocker is technically resolved for **identity-only migration plus reporting-disabled authentication**. Separate reporting 1→7 migration is unnecessary for that limited cutover and remains prohibited without review. The existing administrator can be preserved without default bootstrap or data relocation.

**GO: review this implementation and the synthetic evidence. NO-GO: real inspection/backup/migration/shutdown/cutover or company/live activation.** Next step is obtaining the genuine scoped maintenance approval and protected-backup/process evidence; this report does not ask to invent labels or execute anything automatically. Stop here.
