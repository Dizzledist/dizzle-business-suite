# Project status

Updated: November 17, 2026 (America/Los_Angeles).

## Independent identity maintenance and guarded cutover · November 17

Prompt #17D completed locally on **feature/sales-crm-migration-isolation**, from c594df6 on feature/sales-crm-identity-cutover-runbook (the older readiness branch remains 52643bd). Codex implemented approved-backup identity-only maintenance through the existing migration framework, header-only preflight, and explicit guarded/current-schema account startup with reporting disabled. **Technical GO for the synthetic procedure; authorization NO-GO for real execution.** [Isolation report and proposed runbook](SALES_CRM_MIGRATION_ISOLATION.md).

TypeScript/build, **546 Vitest across 27 files** (27 new isolation tests; all 16 prior readiness/backup tests) and **82 Chromium across nine modes** passed. Reporting1 stays byte-identical and is never opened by identity maintenance, including locked/sentinel cases. Existing admin/password/session/home membership survive; native ownership, approved-backup/digest/expiry, wrong-path/schema, lock/rollback, repeat and actual runtime/CLI guards are rehearsed only with fictional data. All existing Operational/Verified/tenant/Zoho/warehouse suites pass. Lint unconfigured.

No real database/private configuration inspection, backup/migration/restore, real process inventory/shutdown, account/provisioning/binding action, provider access, push, merge, deployment or Management changes occurred. Separate maintenance/inspection/shutdown/protected-backup/cutover/recovery authority is still required. All five business references remain undocumented/blocked. Reporting1→7 remains a separately reviewed operation; account-only guarded startup does not require it.

Pre-change trace: server/index.ts opens createSyntheticReporting first when CRM is enabled; demo.ts mkdir/openReportingDatabase applies reporting 001–007 and seeds metadata; then openSalesIdentity resolves cwd/.sales-auth-private and applies 001–005. Both use server/sqlite.ts pending-version BEGIN IMMEDIATE. npm dev/dev:api/direct API and bootstrap/recover can reach identity auto-initialization. Vite alone has no SQLite access; test servers use memory/guarded disposable paths. There is no scheduled production worker. The existing identity loader is already independently callable, but it creates missing files and lacks a dedicated approved-backup/ownership operation. Documented before runtime edits; legacy default behavior will stay available.

## Identity backup and runtime cutover runbook · November 17

Codex is the scoped Prompt #17C lead on **feature/sales-crm-identity-cutover-runbook**, from exact 52643bd. Finalize the backup/migration/cutover/recovery runbook and test SQLite backup, process interruption, wrong paths, authentication and recovery using disposable fictional stores only. Runtime and migration SQL stay unchanged. No real backup/migration/restore, administrator/member/binding action, live data access, process termination, push, merge or deployment. Runbook and synthetic verification are complete; five real reference categories remain blocked. [Final backup/cutover runbook](SALES_CRM_IDENTITY_CUTOVER_RUNBOOK.md)

- Reused the current identity loader. Added eight checks beyond Prompt #17B: read-only SQLite/WAL snapshot, logical restore, owned-child interruption, incorrect-path behavior, actual API-entry/cwd authentication, recovery availability, corrupt/destination guards and execution of the exact runbook payloads on fictional data. Runtime, SQL and dependencies unchanged.
- Passed 519 Vitest checks/26 files, 16 identity readiness checks, 74 Chromium in eight modes, TypeScript/build. Nine proposed PowerShell blocks and three Node payloads syntax-checked; backup/migration/restore payloads rehearsed only with fictional temporary stores.
- Actual identity stays schema 2 with one active password administrator; integrity/FK checks passed. Reporting metadata is schema 1, while current API startup opens/upgrades it to 7 and writes demo metadata. Identity-only permission must not cover those writes. No invoice rows read.
- Read-only Windows resource inspection identified PID15416 using both databases (API3384); frontend PID25496 uses5384. Port3001 is held by another process. No existing process was stopped, and PIDs must be refreshed before any operation.
- Current recommendation: NO-GO for real maintenance/cutover until explicit approval, protected verified backup/restore, client/port ownership/shutdown and reporting-aware runtime rollback are resolved. No real backup/restore/upgrade, login/reset/member/binding action, provider access, push, merge or deployment.

## Administrator database migration readiness · November 17

Codex is the scoped Prompt #17B lead on **feature/sales-crm-identity-migration-readiness**, based on exact 980357f. Review identity migrations 3–5, rehearse on a disposable fictional schema-2 store, test preservation/rollback and document a separately approved maintenance procedure. Existing actual identity storage remains read-only; no real backup/migration/provisioning, membership/binding change, live provider/data access, push, merge or deployment. All five real evidence/approval references stay blocked. Rehearsal and readiness documentation are complete. [Migration findings and operator procedure](SALES_CRM_IDENTITY_MIGRATION_READINESS.md)

- Eight new fictional schema-2 upgrade/recovery checks preserve all legacy rows, administrator/password/session/mapping state and test projection, binding/import controls, versioned repeats, atomic failure, writer locks, backup/restore and unsupported old/future runtimes.
- Passed 511 Vitest checks across 26 files, 74 Chromium checks across eight isolated modes, TypeScript and build. Four proposed PowerShell blocks parse without syntax errors; none was executed against real data. Runtime code, SQL migrations and dependencies are unchanged.
- Actual identity stays schema 2 with one active password-ready home-demo administrator; read-only integrity/FK checks passed and file bytes remain unchanged. Target is schema 5. No actual backup/migration, membership/binding/provider/import action, push, merge or deployment.
- Next: separately review exact existing target, compatible runtime cutover, writer shutdown, encrypted private backup/ACL/restore and genuine maintenance approval/reference before any real upgrade. Raw replay of migration 3 and old max-version-2 runtime on schema 5 are unsupported. Rollback requires verified backup plus matching runtime.

## Operational live-import readiness · November 17

Codex is the scoped Prompt #16 lead on **feature/sales-crm-operational-import**, based on verified `3fc0fce`. Extend the existing Management engine/queue with the existing encrypted connection, explicit disabled import approvals/budgets/storage, readonly synthetic dry run, reconciliation and administrator preflight. No real provisioning/account/binding activation, provider requests/import, private token copy, schedule, push, merge or deployment. Shared identity/Marketing and sales/accounting review future live use. Implementation and synthetic verification are complete. [Operational import report and approval packet](SALES_CRM_OPERATIONAL_IMPORT.md)

- Reused the existing connection, Management engine and durable reporting queue. Added exact-digest/expiry/cumulative-budget import authority, approved private source storage, resumable history chunks, readonly synthetic preview, exception metadata review, reference comparison and optional Settings preflight. Both new flags default off; all ordinary live financial capabilities stay disabled.
- Passed 503 Vitest checks across 25 files, 74 Chromium checks across eight modes, TypeScript and build. Lint unconfigured. Migrations identity 005/reporting 007 were applied/reapplied only to disposable synthetic stores. Original Verified rows/lines/evidence and password/session upgrade behavior remain tested.
- No live provider/data access, actual account/member/binding migration, private grant copy/change, scheduler, import/reporting activation, push, merge or deployment. Management remains clean at pinned f8da43c. Main remains 928a45c. Three unpublished checkpoint commits passed scoped secret/artifact review; publication still requires separate approval.
- Next: complete and separately approve the real company/operator/additional membership, binding revision, storage ACL/retention, independent coverage/cost/mapping evidence and exact first-validation plan. Proposed first stage is 40 Inventory GET attempts/10 invoice details/2 refreshes, not approved. No full import is authorized.

## Management-compatible operational invoice engine · November 16

Codex is the scoped Prompt #15 implementation lead on **feature/sales-crm-management-engine**, based on verified `85ff112`. Reuse pinned Management `f8da43c` sync/calculation semantics, the existing CRM reader/durable queue, Prompt #14 source authorization and the Operational/Verified selector. Scope is synthetic source responses, current operational snapshots, scoped cost estimates, parity tests and readiness documentation. No real tenant/binding/account changes, live API/database reads, Samples/OCR activation, import, scheduler, push, merge or deployment. Shared identity/Marketing and sales/accounting owners review future live consumers. Implementation and synthetic verification are complete. [Management engine report](SALES_CRM_MANAGEMENT_ENGINE.md)

- Ported Management eligibility/status/current-total validation and reused management-profit.ts. Adapted the existing durable queue for source-bound operational current/history, SKU fallback, bounded authenticated manual sync, retries/checkpoints, pause/lease fencing and scoped read views. The existing reporting selector and shared line component display optional current-cost estimates.
- Passed 458 Vitest checks across 22 files, 62 Chromium checks across seven isolated modes, TypeScript and build. Independent pinned-source comparison covers 28 invoice scenarios across three phases, 48 parity checks and the preserved 414 Operational / 300 Verified fixture. Lint is unconfigured.
- Reporting migration 006 was applied/reapplied only on disposable synthetic stores; no identity migration or actual administrator/Zoho credential change. No live reads/imports, binding activation, scheduler, Samples/OCR, push, main merge or deployment.
- Next: separately approve actual tenant/member/mapping/private staging and a narrow live adapter/worker/request budget under Prompt #16. Consider a separately authorized private read-only Management export. Shared main authentication/schema/routing conflicts still require review before deployment.

## Secure tenant authorization · November 13

Codex is the scoped implementation lead for Prompt #14 on **feature/sales-crm-live-tenant-authorization**, starting at verified `35f01d2`. The Prompt #13 audit permits an isolated synthetic foundation; main's 12 merge conflicts and shared identity/schema compatibility remain blockers for shared deployment, not a reason to replace CRM passwords. Scope: existing identity/binding extension, controlled membership plans, scoped synthetic financial authorization, administrator review and tests. No actual tenant/account migration, live reads, imports, bindings, push, main merge or deployment is authorized. Implementation and local synthetic verification are complete. [Tenant authorization guide](SALES_CRM_TENANT_AUTHORIZATION.md)

- Reused password sessions, employee IDs, binding and reporting services. Added reviewed additional memberships, append-only binding/audit history, stable salesperson ownership, source-bound SQL scopes and an opt-in Settings review panel. Binding approval still returns liveAccess=false; every live financial capability is hard-disabled.
- TypeScript and build passed; 366 Vitest tests across 19 files and 50 Chromium checks across six modes passed. Existing employee/directory, invoice/PDF/evidence, Management parity, mocked Zoho and warehouse regressions remain passing. Lint is unconfigured.
- Only temporary synthetic identity/reporting stores were migrated (identity 004; reporting 005). Real-shaped provisioning requires a separate exact-plan-digest approval. No real tenant/member/account changes, live API calls, import, push, main merge or deployment occurred.
- Next: owner approves canonical company tenant/member evidence; shared identity reviewers review private migration/operator execution and main compatibility. Prompt #15 must separately authorize live staging, mapping evidence, scoped worker and an exact bounded read/import budget. Both live reporting methods remain off.

## GitHub publication authorization · November 12

The user authorized normal pushes of the newest completed feature branches. This supersedes the earlier no-push restriction for publication only; main, deployment, live-data and tenant boundaries remain unchanged. Codex is the scoped lead for GitHub publication and remote verification. Historical evidence, revenue reconciliation/verification and the deferred Google branch remain separate. Existing code passed 314 Vitest, 38 Chromium, TypeScript and build; this publication checkpoint changes documentation only. Three unfinished older Zoho-validation drafts remain local and untouched. See the latest handoff for the exact publication refs and checks.

## Historical evidence and operational reporting · November 12

Codex is the active scoped implementation lead for Prompt #12 on **feature/sales-crm-historical-evidence**, in a separate worktree based on documentation commit `9658353` (runtime ancestor `844e779`). Modules: source-clock interpretation, synthetic document evidence, administrator reporting modes and prospective capture preparation. Dependencies reuse the existing identity, reporting store, reconciliation and PDF services. Shared API and accounting distinctions require review. No additional Zoho reads, real emails, live bindings, imports, push or deployment are authorized. Implementation and local verification are complete. [Historical evidence guide](SALES_CRM_HISTORICAL_EVIDENCE.md)

- Added protected synthetic evidence with independent send/amount reviews and DST-aware source clocks. Reviews do not promote sales. Added an opt-in administrator reporting selector with separate Verified and Operational totals; default flag remains off.
- TypeScript, build, 314 Vitest checks and 38 Chromium checks passed. October reference remains Verified 3 / USD 300 and Operational 4 / USD 414. Original password authentication, reporting/PDF, reconciliation and warehouse regression checks passed.
- **M5 remains blocked for live financial reporting.** No additional live requests, real emails, migration of private stores, bindings, imports, pushes or deployment occurred. Next: independently corroborate one known original send/revision and source timezone under a separately approved scope.

## Controlled Zoho verification · November 12

Codex completed the separately approved Prompt #12A diagnostic from `844e779`. The [sanitized verification checkpoint](ZOHO_CONTROLLED_VERIFICATION.md) records the operational boundary.

- Exactly seven approved Inventory GET attempts succeeded, with no retries, pagination, writes or import. The revised user-approved plan used one exact-number lookup and six detail/history reads. Two Accounts refreshes succeeded.
- Historical send dates remain pending and original amounts remain unavailable in the tested evidence. The selected cohort did not establish the requested October/resend/financial-edit cases. Private records and financial values remain outside Git.
- Existing password authentication and the administrator were preserved. No live tenant binding or dashboard activation occurred. **M5 remains blocked for live financial reporting.** The diagnostic budget is exhausted.

## Sales CRM revenue reconciliation · November 12

Codex is the active implementation lead for the user's Prompt #11 on **feature/sales-crm-revenue-reconciliation**, based exactly on `a81ddae` in a separate worktree. The [implementation and compatibility report](SALES_CRM_REVENUE_RECONCILIATION.md) records the seven-request proposal and review gates.

- Added administrator-only synthetic reconciliation, independent send/amount evidence, immutable original normalized snapshots and an inactive tenant-binding foundation. Existing password authentication, Zoho grant, administrator account and Management fixtures were preserved.
- TypeScript, build, 263 Vitest tests and 28 Chromium checks passed. Management remains 4 / USD 414 and CRM 3 / USD 300 for the October reference.
- Fetched main at `928a45c`. Parity is 8 commits ahead and 17 behind. Marketing/Google identity adoption requires separate compatibility review. No main changes were merged.
- **M5 remains blocked for live financial reporting.** No live reads, mapping activation, full import, push or deployment occurred. The next step is owner selection and separate approval of three existing invoice IDs and the exact seven-read budget.

## Sales CRM Management parity · November 8

The revised Prompt #10 was implemented on **feature/sales-crm-management-parity**, based on invoice details commit `42006fb`. The [source audit and parity report](SALES_CRM_MANAGEMENT_PARITY.md) pins Dizzle Management to `f8da43c`.

- Reused the invoice line name fallback in the CRM and extracted Management cost matching and weighted profit formulas for synthetic comparison. The fixture tests preserve the differences in invoice dates, eligibility and final totals versus original subtotals.
- TypeScript, the build, 224 Vitest tests and 27 Chromium checks passed. The audit used local source and simulated provider and database responses.
- **M5 remains blocked for live reporting.** First-send evidence, original invoice revisions, tenant binding and cost catalog approval remain open. Samples integration is deferred.

## Sales CRM invoice details · November 8

Prompt #9 adds invoice detail and product reporting on **feature/sales-crm-invoice-details**, based on password commit `a0455ed`. The [invoice details guide](SALES_CRM_INVOICE_DETAILS.md) documents the October baseline, structured snapshots, protected synthetic PDF, Management source access limit and next bounded test.

- The report surfaces incomplete historical coverage and keeps Month to Date as its default. Current line snapshots and original sales attribution are stored separately.
- Employee password sessions and existing invoice scope gate the PDF and product routes. CRM tenant `demo-o1` has no binding to external Zoho organization `821729823`.
- **M5 remains blocked for live reporting.** First-success history, original invoice revisions and the approved live tenant binding still require verification. Profit and samples remain deferred. No production milestone credit was added.

## Sales CRM email and password sign-in · November 8

The corrective prompt authorizes company email and password sign-in on **feature/sales-crm-email-password**, based on authentication commit 680e432. Google OIDC is deferred on its separate branch at ac9d842. See the [local password guide](SALES_CRM_EMAIL_PASSWORD.md).

- The existing CRM identity database and session boundary now support Argon2id credentials, administrator-approved enrollment, single-use setup and reset codes, password changes, and session revocation. The employee directory shows pending reset requests and credential status.
- TypeScript, the build, 202 Vitest tests, and Chromium counts of 4 disabled, 9 fixture CRM, 7 session-only, and 5 password checks passed. The npm production dependency audit reported zero vulnerabilities. The production bundle excludes fixture identity and synthetic accounts.
- **M1 remains in progress.** The local pilot requires first-administrator setup and real employee acceptance. Reset and setup codes support manual handoff; automated email delivery is pending. Browser reporting remains synthetic and the original Zoho operator service stays read-only.

## Sales CRM authentication foundation · November 7

Prompt #8 authorizes the session, identity, and permissions foundation on **feature/sales-crm-authentication**, based on reporting commit 03e0fed with read-only Zoho commit 8769fec in its history. See the [authentication guide](SALES_CRM_AUTHENTICATION.md).

- Session-only CRM mode uses verified-principal bindings, durable user/session records, rep and team scope, a read-only administrator directory, and audited internal role and mapping operations. The existing demo and Zoho operator flows remain separate.
- The approved baseline passed TypeScript, build, 171 Vitest tests and 13 Chromium checks. This branch passed TypeScript, build, 188 Vitest tests and Chromium counts of 4 disabled, 9 fixture CRM and 7 session-only checks on isolated ports. The production bundle excludes fixture identity code.
- **M1 is in progress.** Company sign-in awaits provider approval, adapter and staging validation. M5 still requires accepted identity, first-email evidence and production reconciliation. Browser reporting uses synthetic data.

## Sales CRM reporting preview · November 7

Prompt #7 and its calendar addendum authorize durable synthetic invoice reporting on **feature/sales-crm-reporting**, based on approved OAuth commit 8769fec. The preceding bounded live verification confirmed the organization and refresh grant. This reporting phase uses synthetic data and mocked Zoho reads. See the [reporting guide](SALES_CRM_REPORTING.md).

- Tested SQLite persistence, exact per-currency amounts, first-email evidence states, historical credit, bounded initial sync, incremental replay, retry recovery, and scoped reporting APIs.
- Dashboard and invoice reports share 14 date choices, default Month to Date, and retain their range across drill-down. The operator endpoint reports the existing OAuth status alongside synthetic sync counts when locally configured.
- TypeScript, build, and 171 Vitest tests passed. Chromium passed 4 tests with Sales CRM disabled and 9 enabled on isolated loopback ports, including the original warehouse workflows in both modes. Lint is unconfigured.
- **M5 remains blocked.** First-success history and original invoice revisions need approved verification. Live browser data requires trusted authentication and production authorization. The local preview earns no production milestone credit.

## Zoho Inventory read-only OAuth · November 7

Prompt #5 adds a mock-verified local OAuth backend on **feature/zoho-readonly-integration**, based on clean reporting commit `9c336ea`. See the [local setup and security guide](ZOHO_READONLY_OAUTH.md).

- Fixed four read scopes, the organization boundary, server-side state and PKCE, encrypted refresh-grant storage, and a GET-only Inventory allowlist. Admin management uses the existing fixture role plus a separate local operator key. Live credentials and authorization are pending explicit approval.
- Default app routes, CRM UI and invoice-to-warehouse behavior are preserved. The default server does not contact Zoho. A bounded sample is available as a separately initiated local admin command.
- Baseline passed 76 Vitest tests, typecheck, build, and Chromium counts of four disabled and eight enabled. The branch passed 106 Vitest tests, typecheck, build, and the same Chromium counts. Lint is unconfigured. No live OAuth or data reads ran.
- Next steps are to rotate the exposed client secret, confirm the Console region and callback, and approve the limited connection and sample. M5 remains blocked on historical first-email evidence.

## Zoho Inventory sales reporting · November 7

Master Prompt #4 authorizes read-only preparation on **feature/sales-crm-zoho-reporting**, based on clean CRM foundation commit `ebfe961`. **M5 is blocked on verified first-email evidence.** The [Zoho reporting guide](SALES_CRM_ZOHO_REPORTING.md) records the evidence gap, scope, tested checklist, and sandbox plan.

- Added a server-side invoice reader with mocked transport, normalized source snapshots, and bounded reconciliation. No live credentials, sync job, storage migration, or reporting data endpoint is wired. Current source salesperson remains distinct from historical credit.
- CRM cards link to the invoice reporting status and keep values unavailable. Existing fulfillment, role meanings, API contracts and feature-flag enforcement are preserved.
- Pre-change typecheck, build, 46 Vitest tests and Chromium passes of four disabled and seven enabled tests succeeded. Branch checks passed with 76 Vitest tests, four disabled and eight enabled Chromium tests, plus typecheck and build. Both browser modes included the original workflow tests. Lint is unconfigured.
- Next gate is restricted sandbox verification of supported send paths and historical coverage. Owners must approve reporting timezone, original revision attribution and settlement before connecting authorized persistent data.

## Sales CRM foundation · November 7

Master Prompt #3 authorizes the local navigation and dashboard shell. The dedicated branch is **feature/sales-crm-foundation**, based on the clean main checkout at `d4afc223`. Status is **in progress, ready for shared review**. See the [local CRM guide](SALES_CRM_FOUNDATION.md) and [handoff](HANDOFF.md#session-2026-11-07--codex-sales-crm-foundation).

- Added a disabled-by-default development flag, a scoped read-only shell endpoint, and nine responsive Sales CRM routes. The workspace shows placeholders and unconfigured source states. Access reuses the existing fixture identity and read checks, with a CRM-only sales-role and organization allowlist.
- The existing invoice-to-warehouse routes, contracts, workflow and permission definitions were preserved. The pinned baseline has in-memory fixtures and no database or live provider adapters. This task adds no migration or provider configuration.
- Baseline passed typecheck, build, 31 HTTP tests and three Chromium tests. Branch passed typecheck, build, 46 HTTP tests, four Chromium tests with the flag unset and seven with the flag enabled. Each Chromium pass included the three original workflow tests. No separate lint task exists.
- Next review is the shell access matrix and disabled behavior. Durable customer accounts and shared record permissions are the next scoped implementation task after the business access policy is approved.

## Verified starting state and current task

Repository: Dizzledist/dizzle-business-suite, origin `https://github.com/Dizzledist/dizzle-business-suite.git`. Phase 0 PR #1 merged as `19662f7cd731a64828801d52e825d5406be98633`. Fetched origin/main was that commit and ancestry was verified before creating **feat/phase-1-local-workflow**. Starting tracked tree was clean; `dizzle-business-suite.code-workspace` remains untracked/excluded.

Current task: user's explicit Phase 1 local workflow request. Active foundation/build lead is Cheddr (Marketing / Admin), with this Codex session implementing the scoped task. The request supersedes the earlier scaffolding hold for this local prototype only. Main stays unchanged during review; PR #2 remains a separate draft.

Published in [draft PR #3](https://github.com/Dizzledist/dizzle-business-suite/pull/3) against main. Implementation commit: `3439260`; publication notes follow on the same branch. Local checks pass; GitHub Actions results are tracked on the PR independently from local evidence.

## Implemented local slice

- React/TypeScript/Vite shell with server-defined sales manager, rep, warehouse, owner/admin and negative test identities.
- Loopback Node API with organization/assignment scope and active read/release grants enforced on every request. Warehouse receives released operational jobs only, without invoice balances/release reasons.
- Synthetic invoice/payment adapter, verified-full-payment release, documented approved terms/reason release, single canonical job, preserved original audit, replay/older-event handling, and holds/review flags for stale/unverified/mapping uncertainty.
- Invoice list/detail, source balance/payment/freshness, linked job/release audit, demo event/reset controls and scoped warehouse board. All state is in memory.
- PR CI for typecheck, HTTP tests, client build and Chromium browser tests; [run guide and API/coverage details](LOCAL_DEMO.md).

Approved R01-R03 and A26-A30 are the business baseline. [DECISIONS](DECISIONS.md) records local implementation choices; they do not verify Zoho. [CONTRACTS](CONTRACTS.md) records the local API mapping for shared review. No marketing/Assets scope from PR #2 was imported.

## Validation and acceptance evidence

`npm run check` passed locally on Node 24: typecheck, **31 HTTP integration tests**, build and **3 Chromium browser tests**. The added automatic-payment regression starts with a fresh unpaid invoice, proves the warehouse is empty, receives full payment without a terms release, and verifies one warehouse job with unchanged ID/original audit after replay. Desktop and mobile screenshots were visually inspected in the initial implementation. No separate lint configuration exists.

Implemented acceptance evidence: A02-A10; denial-response/no-job portion of A11 (safe denial audit remains unimplemented); in-process concurrency portion of A12; A13-A14; draft/credit/mapping safeguards from A15-A17; invoice/job scope portion of A18/A28; active-job behavior of A26-A27; A29; missing/disputed terms hold from A30. See the precise limits in [LOCAL_DEMO](LOCAL_DEMO.md). These are fixture tests, not live provider acceptance or completed production Phase 1.

## Gaps and next steps

No Google Workspace authentication, durable persistence/queue/audit, multi-process transactions, protected files/search/AI, reassignment UI, source aliases/import, invoice amendments/reversals, shipment quantities/tracking, notifications, migration, live Zoho or staging/production environment. Jobs use only Orders; no new warehouse stage was approved. Archive-specific A27 behavior and durable crash recovery are deferred. Terms-dispute resolution has no authority/UI contract yet; these invoices stay held.

Q01-Q04 remain open: actual Zoho origin/organization/data-center mapping, payment/credit semantics, event ordering/freshness and stock effects. Demo five-minute freshness and ordered source snapshots are labeled fixture assumptions.

| Builder | Next safe task |
|---|---|
| Cheddr / Phase 1 lead and merge operator | Review this local slice with sales manager; select a separate real identity/persistence foundation task with isolated tests and one shared implementation lead. Keep live connectors/infrastructure separately authorized |
| Dizzle Sales Manager | Validate sales account/invoice/terms examples, rep isolation and audit behavior in the demo; define account/store ownership cases before dashboard work |
| Both builders | Review the local C1-C5 mapping and remaining permission/terms-dispute decisions. Reconcile the separate Assets proposal in PR #2 independently |

Department dashboards, marketing studio/Assets, live integration, infrastructure, deployment and operational cutover remain future tasks. Replit remains operational; this demo does not replace any production writer.


## Continuous live Sales CRM execution · November 18, 2026

Codex is the scoped lead on feature/sales-crm-live-operational from452c395. The master execution prompt authorizes the remaining local integration work with separate mandatory A–E approval gates; it supersedes the earlier preparation-only boundary only within those gates. A was explicitly approved and executed: identity5, one preserved administrator/home, reporting1 unchanged, private verified backup, account-only3384/5384; the user confirmed login/account/directory. User-requested password recovery was completed privately. No credentials, references, session material or real data belong in source.

Current scoped code task: expose the existing canonical organization provisioning/binding methods through the existing password-administrator/CSRF flow and a controlled current-schema account runtime. No real B action until explicit B approval; no provider/import/financial enablement. Preserve the running migration-isolation checkout. Proposed live company remains unprovisioned, binding unapproved, import/reporting disabled. Company email has genuine connected-profile verification; permission events remain separate.

Synthetic tests precede runtime changes. No push, merge, deployment, Management changes or unapproved live requests.


Company handoff preparation is now verified: 555 Vitest/28 files, 86 Chromium/ten modes, TypeScript/default build/local-feature bundle passed. Twenty changed files passed source/secret/artifact review; protected auth/Zoho/migration SQL untouched. The signed-in Settings handoff is ready for the exact B review. No real B activation or local preview replacement has occurred; current preview remains the approved A runtime.


## November 18, 2026 · B complete; controlled first import prepared

Codex continues feature/sales-crm-live-operational. Genuine B approval was executed: the same administrator retains home demo-o1/password, has one additional Dizzle Distribution membership, re-signed in and selected the company; binding revision1 targets821729823. Original reporting1/encrypted grant unchanged. Actual provider/import count remains zero.

Scoped C preparation reuses the existing import engine and adds a strict private approval gate to controlled startup plus a transactionally persistent one-chunk audit budget. Financial views and all10 live capabilities remain disabled; alternate provider management routes are absent on this backend. No SQL changes or new engine. [Review and operator contract](SALES_CRM_CONTROLLED_FIRST_IMPORT.md). Pending request references are not approvals. C must separately decide storage protection/backup and actual bounded reads; D/E remain blocked.

## November19,2026 · usable Sales CRM demo delivered

Codex is the lead on feature/sales-crm-usability from latest local4b60208; existing worktrees/branches preserved. Dashboard/date filters/goal, Customers/search/details/notes, Leads/assignment/pipeline/conversion, shared follow-ups/tasks/activity and sample invoice details/PDF/costs now work through the existing app. Persistent development SQLite, normal password auth and Management calculations are reused. [Usage and boundary](SALES_CRM_USABILITY.md).

Verification:572 Vitest/30 files plus final seven-case recheck;98 Chromium/12 modes;TypeScript/build;actual Alex sign-in and browser walkthrough. One real administrator, home/company membership/reporting1/encrypted grant preserved. User separately requested a password reset, completed it privately and signed in; consumed code file removed. No actual Zoho calls/imports, production mutation, Management change, push, merge or deploy. Live/commission/email activation remains intentionally off; no blocker remains for demo workflows.


## November 19, 2026 · live activation continuation

Codex leads feature/sales-crm-live-activation from verified ab2c034. The user-approved bounded initial read, local consistency comparison, private backup and administrator/credential preservation were verified. Actual business observations and approval events are private, outside Git. The working preview's exited API child was restored with its original demo/account configuration. Scoped code adds only the separate D envelope/evidence gate and existing history-batch UI. Expanded history and live financial display remain unapproved; no new financial engine, migration, connector, real account or deployment. [Contract](SALES_CRM_LIVE_ACTIVATION.md).

Continuation verification: 575 Vitest/30 files (two workers), TypeScript/build and 16 Chromium checks passed. The unchanged migration subprocess timeout passed in isolation and the bounded-concurrency full run. Source/private-value/link audit found no issues. Actual working demo/sign-in was preserved; history and live-display decisions are still pending.


## November 19, 2026 · history complete; bounded display review prepared

Codex continues feature/sales-crm-live-activation. Actual separately approved D completed within its physical budgets, produced protected staged snapshots and a verified consistent backup, with no duplicate or local parity findings. Provider traversal completion does not establish independent source coverage. Main demo/account/credentials/old services and original reporting/grant remain preserved; temporary import services stopped. Counts/business evidence are in private operator outputs, not fixtures/source.

Prepared optional E source/role/capability/expiry gates, shared CRM UI/API reuse and bounded existing-contact profile enrichment, all default off. No actual live CRM table initialization, Contacts request or display activation occurred. Seven new fictional tests plus the existing suite passed: 584 Vitest/31 files, TypeScript/default build and 23 Chromium checks across live-shaped, usability and C/D modes; final targeted checks and source review follow the last minor UI/logout refinements. No lint script exists. User approval is still required for exact real display/local writes/Contacts reads; no push/merge/deployment or Management change.


Final E-preparation verification: 585 Vitest checks across 31 files, TypeScript, default and enabled Sales CRM builds, and 24 Chromium checks (eight live-shaped including expiry, eight usability, four C and four D) passed. Persistent GET ceilings and cached reads were verified across service reopening; actual entry uses fictional files with outbound fetch denied. One test fixture was corrected to supply two fictional customers; the full suite then passed. The expiry browser test uses a deterministic clock to account for development-mode duplicate requests. Thirty-three changed files/102 relative links passed private-value/artifact/whitespace review. No actual E grant or customer read occurred; the exact operator review remains pending. Both real importer services are stopped, main API3385/frontend5385 are retained, and original identity/reporting/grant remain preserved.


## 2026-11-20 · approved live workspace verified

The exact E display/local CRM/customer-profile plan was explicitly approved and executed from application checkpoint5a2ee61. The same administrator privately signed in and selected the real company. Known-customer detail reads completed without errors within the persistent approved limits; no invoice import, provider write, account/membership/mapping change or capability expansion occurred. The source window remains frozen at its approved cutoff. Actual invoice/date/status/line detail/search/salesperson filters, customer history, local note and follow-up persistence/completion, Account settings, employee directory and switching to the preserved demo and back were verified in the browser. The retained validation note is clearly labeled; its reminder was completed, with no outreach.

Original account profiles/password credentials/memberships/binding/encrypted grant/reporting database and existing financial snapshot/history/checkpoint tables were fingerprint-verified unchanged. One approved consistent private backup passed integrity/foreign-key/fingerprint checks; prior backups retained. Financial results/screenshots and evidence are protected locally and not committed. Only the owned main API was replaced; frontend/older preview/OAuth services were preserved and temporary importers stay stopped.

Actual unauthenticated/fixture-header access, source override and cross-source sample access were denied; old financial/provider routes remain unavailable. Role/self-team/expiry/CSRF/revocation checks passed with fictional identities; no additional real employee login was fabricated. The original feature validation remains585 Vitest/31 files,24 Chromium, TypeScript and default/enabled builds; no application code changed during execution. No lint script is configured. No push, merge, deployment or Management modification.

The bounded E expiry and all default-denied capabilities remain unchanged, with no automatic renewal/import. Coverage is independently unverified; costs/profit and employee mappings require authorized evidence before broader use. The existing administrator can use the approved live customer/notes/follow-up workspace. Detailed aggregate results, exact expiry, screenshots and genuine approvals remain in the protected operator deliverables. Stop here; future imports, mappings, costs or broader capabilities are separate work.
