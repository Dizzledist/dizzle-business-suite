# Decisions and integration questions

Baseline: [PROJECT_SCOPE v2.0](PROJECT_SCOPE.md), November 4, 2026. Recorded November 6, 2026. User instructions for Phase 0 confirm the build ownership and documentation-only boundary below. IDs are stable references for review; new decisions must identify owner, date, evidence and any superseded ID.

## Confirmed business decisions

| ID | Decision | Source / accountable review |
|---|---|---|
| D01 | Zoho owns invoicing, payments, accounting (Books) and inventory (Inventory); existing Authorize.Net stays through Zoho. No QuickBooks or local competing stock ledger | Scope 3-4, 7; owner |
| D02 | Only owner and sales manager create/edit invoices in Zoho; Dizzle mirrors them read-only. Dizzle admin does not inherit Zoho creator rights | Scope 3-5; owner/sales manager |
| D03 | Reps see assigned accounts/leads and associated records only. Owner/admin and sales manager may reassign. Staff may hold multiple roles; sensitive/full access requires explicit grant | Scope 3, 5, 13; owner/admin |
| D04 | Verified full payment releases one eligible warehouse job. Approved-terms unpaid/partial release requires owner/admin or sales manager, actor, timestamp and reason. Later payment updates the same job without changing release history | Scope 6; user Phase 0 instruction; shared |
| D05 | Zero balance, payment-page return, stale sync and local cash reports do not prove full payment. Draft/void/cancelled records cannot release; credits/write-offs/reversals need explicit policy | Scope 6-7; shared |
| D06 | Zoho sends invoice/payment messages. Other outreach needs named approval; approved routine shipment confirmations may send automatically. Track failures and avoid duplicate senders | Scope 3, 9, 11; owner and workflow leads |
| D07 | Sales manager leads sales rep, sales manager and owner dashboards. User leads marketing, image studio and Assets publishing. Shared foundation has one active implementation lead per task | Scope 15, 22; user Phase 0 instruction |
| D08 | Preserve useful legacy history with source identities; do not trust legacy stock as opening balances. Trial with effects disabled; Replit remains sole operational writer until cutover signoff | Scope 19; owner |
| D09 | Current task changes documentation/contracts only, on docs/phase-0-foundation, with draft PR against main. Keep workspace file untracked; no scaffolding, dependencies, infrastructure or live integrations | User Phase 0 instruction |
| D10 | Company assistant oversight must be disclosed; employee memory can be inspected/corrected. Provider credentials remain server-side and access scoped | Scope 10-12; owner/admin |

## Proposed implementation choices: both builders review

No item here is deployed or an assertion about Zoho capabilities.

| ID | Proposal | Review / decision needed |
|---|---|---|
| P01 | Modular React/TypeScript UI, Node/TypeScript API, PostgreSQL, durable worker, private S3-compatible storage, Google Workspace identity; Vercel/Render hosting | Both builders select layout and versions; owner confirms accounts/cost. No dependencies chosen in Phase 0 |
| P02 | Contracts C1-C5 use explicit organization scope, stable internal IDs, composite Zoho keys, fixed-precision amounts and freshness metadata | Both builders review [CONTRACTS](CONTRACTS.md); integration lead validates provider mapping |
| P03 | One release command, uniqueness per canonical invoice, transactional audit/job creation and durable outbox/inbox | Both builders review; choose concrete persistence/queue mechanisms in implementation |
| P04 | Least-privilege permission matrix and operational warehouse projection | Both builders and owner approve proposed rows in [PERMISSIONS](PERMISSIONS.md) |
| P05 | Warehouse/production/client-services coordination by user; separate production work orders and fulfillment cards | User and sales manager confirm assigned task leads. No Packing stage is approved |

## Open integration and operating questions

These are unverified. Resolve with dated evidence in a later authorized discovery task; do not infer provider support from the proposed contract field names.

| ID | Question | Proposed resolver | Gates |
|---|---|---|---|
| Q01 | Standalone Zoho Invoice or Books invoices? Which organizations, data centers and Invoice/Books/Inventory relationships? Which IDs alias the same invoice? | Foundation lead with owner/sales manager | Canonical mapping, OAuth and invoice import |
| Q02 | Which authoritative statuses, payment applications, credits, refunds and balances establish full payment? How are write-offs, credit-only settlement, overpayment, disputes and reversals treated? | Owner/sales manager with integration lead | Release eligibility; ambiguous cases stay on hold/review |
| Q03 | Which webhook/event IDs, source versions/timestamps, pagination, rate limits and reconciliation mechanisms are supported? What freshness threshold and verification failure policy apply? | Foundation lead; both builders review | Event ordering and freshness implementation; never guess paid |
| Q04 | Which Zoho transaction changes stock and when? Does Dizzle write shipments/tracking back? How do Shopify/ShipStation/invoicing avoid double deduction? | Foundation lead with warehouse/owner | All stock-impacting or shipment writeback |
| Q05 | How do source customer, rep and salesperson IDs map to company/store/buyer, assigned owner and historical attribution? Are multiple rep assignments allowed? | Sales manager with user | Account scope and reporting; primary rep is only a proposal |
| Q06 | Which warehouse transitions/actions are allowed per role, eligibility rules for non-shippable invoices, dispatch cutoff, units and package conventions? | User/warehouse with sales manager | Warehouse mutations; do not invent Packing |
| Q07 | Who owns BOMs, labor capture and QC release? Which lots, WIP and client ownership fields does the actual Zoho plan support? | User/production with owner | Production/stock integration |
| Q08 | Which sender owns shipment notifications? What templates/recipients are approved? Which Slack destination, customer tracking verification and Zoho payment URLs work? | User with sales manager | Live notifications and portal links |
| Q09 | Is WhatsApp group delivery supported for the actual account? History-only or catalog portal reorder requests? | User with owner | Messaging/portal expansion |
| Q10 | Who is active foundation lead, review/merge operator and deployment owner? What grants apply to sensitive data and multi-role conflicts? | Both builders with owner/admin | Shared implementation and merge/deploy process |
| Q11 | What retention/offboarding policy, backup recovery objectives, budget and cutover window apply? | Owner/admin with builders | Production readiness |

Record decisions when they become necessary. Confirmed business rules above remain in force while technical details are unresolved.

## Phase 0 review follow-up: recommendation history

Recorded November 6, 2026 from the user's Phase 0 review follow-up request. **R01-R03 are recommendations pending joint sign-off by the user and sales manager, not adopted decisions.** They clarify proposed C1/C5 behavior and the permission design without superseding confirmed scope requirements. Owner/admin grant controls and Zoho source ownership remain in force.

| ID | Recommendation for joint sign-off | Status / affected documents |
|---|---|---|
| R01 | A sales rep role alone grants access only to assigned accounts. A separately granted role or full-access permission can broaden access only within its authorized scope | Pending user + sales manager; C1/C2, PERMISSIONS, A18-A19/A28 |
| R02 | Hold a manual terms release when current invoice validity or the account mapping cannot be verified. If a warehouse job already exists, preserve it and flag stale verification for review | Pending user + sales manager; C4/C5, PERMISSIONS, A14/A29 |
| R03 | An authorized releaser must record the applicable approved terms and the reason for early release. That record is sufficient when approved terms are already documented. If the terms are missing or disputed, hold the release for explicit approval | Pending user + sales manager; C5, PERMISSIONS, A07/A10/A30 |

Record the joint sign-off date, participants and any amendments here before marking a recommendation accepted. R03 does not establish who resolves disputed terms or the approval UI/schema; those remain to be agreed. It never bypasses actor authority, invoice eligibility, mapping verification or audit requirements.

Unverified Zoho behavior in Q01-Q04 remains open, including authoritative payment/status/credit semantics, freshness and ordering, source identity mappings and stock effects. These recommendations do not verify or resolve those provider questions. Merge operator and Phase 1 lead are **unassigned, for the user and sales manager to assign**. Both PRs stay draft, main stays unchanged and app scaffolding remains on hold while review/sign-off continues.

## Phase 0 joint sign-off: approved November 6, 2026

Source: explicit user report of joint approval by **Cheddr and Dizzle Sales Manager**, followed by the supplied role assignments. Reviewed revision: `609f2cae3059c98873274afd60c76885f261dbb7` on `docs/phase-0-foundation`, [PR #1](https://github.com/Dizzledist/dizzle-business-suite/pull/1). Before recording, GitHub PR head and fetched branch both matched that exact revision; the intervening diff was empty. This record supersedes the pending status and unassigned merge/Phase 1 roles in the historical review entry above; it does not amend the reviewed policy or scenario behavior.

| Approved item | Scope of joint approval |
|---|---|
| R01 | A sales rep role alone grants access only to assigned accounts. A separately granted role or full-access permission can broaden access only within its authorized scope |
| R02 | Hold a manual terms release when current invoice validity or the account mapping cannot be verified. If a warehouse job already exists, preserve it and flag stale verification for review |
| R03 | An authorized releaser must record the applicable approved terms and the reason for early release. That record is sufficient when approved terms are already documented. If the terms are missing or disputed, hold the release for explicit approval |
| A26-A30 | Approved as acceptance specifications at the reviewed revision: partial payment updates the existing job; distinct release request keys preserve the job/original audit; disabled/revoked/cross-organization requests are denied; stale verification preserves existing work with a review flag; missing/disputed terms hold for explicit approval |

| Assignment | Designated participant |
|---|---|
| Merge operator | Cheddr (Marketing / Admin) |
| Phase 1 lead | Cheddr (Marketing / Admin) |
| Approving participants | Cheddr and Dizzle Sales Manager |

Approval is limited to R01-R03 and A26-A30 as reviewed. It is not evidence of executed tests, implemented capabilities, approval of all other proposed technical choices, or verification of Zoho behavior. Q01-Q04 and other unresolved questions remain open; terms-dispute approval authority/evidence format and deployment ownership are not assigned by this sign-off. Both PRs remain draft, main unchanged; merge is a separate step for Cheddr, and app scaffolding remains a separate task on hold.

## Local Phase 1 implementation choices, November 6, 2026

Source: user's explicit request to build the local invoice-to-warehouse demo after PR #1 merged. This authorizes the scoped local scaffold and supersedes the prior scaffolding hold for this task; it does not authorize production infrastructure, live integration or external sends. Active lead: Cheddr (Marketing / Admin). R01-R03 business behavior is unchanged.

| ID | Local implementation choice | Limits / review |
|---|---|---|
| L01 | One npm project: React/TypeScript + Vite, Node built-in HTTP API via tsx, Zod input schemas; Node 24 baseline | Directory layout and local API mapping are now concrete for both builders to review; production hosting remains undecided |
| L02 | In-memory fixtures, synchronous single-process release/job/audit mutations keyed by canonical invoice, immutable original release audit | No durable transactions, worker recovery, database, migrations or production uniqueness guarantee |
| L03 | Server-defined local test identity selected by header, loopback-only listeners, no-store API and restrictive host/origin handling | Demonstrates role/action/organization/assignment checks; deliberately not real authentication. No external deployment |
| L04 | Synthetic source snapshots use USD cents, versions 1/2, five-minute freshness and explicit verification controls | Fixture assumptions only; Q01-Q04 remain open. Provider ordering/payment/credit semantics must be validated independently |
| L05 | HTTP integration tests + Playwright Chromium user flows; PR Actions run typecheck/tests/build/browser checks | No deployment permissions or live credentials; approved acceptance specs have only the scoped coverage documented in LOCAL_DEMO |

See [LOCAL_DEMO](LOCAL_DEMO.md) for reproducible behavior and [CONTRACTS](CONTRACTS.md) for consumer boundaries. Owner/admin and sales manager release permissions remain distinct from fixture simulation grants; price lists, COAs and marketing are outside this branch.

## Prompt #7 reporting decisions, November 7, 2026

The user's Prompt #7 and calendar addendum authorize the local durable synthetic reporting slice. They make the first verified successful Zoho email instant the recognition date, the original subtotal the sales amount, and the captured salesperson the historical credit. Monday-based weeks, the configured business timezone, Month to Date default, and inclusive custom calendar days apply across the dashboard and invoice report. These rules supersede the earlier placeholder-only reporting stage. The provider proof, settlement exceptions and production security gates remain open.

The local SQLite store and 366-day custom limit are implementation choices. The preview uses America/Los_Angeles unless a reporting timezone is supplied. The proposed production path uses PostgreSQL and genuine server-verified identity. The user reserved live sync and invoice-history reads for separate approval. [Reporting guide](SALES_CRM_REPORTING.md)

## Prompt #8 identity decisions, November 7, 2026

Prompt #8 authorizes durable local users, verified-session and role boundaries, administrator-attested Zoho mappings, and a protected review UI. It keeps the prior fixture selector in explicit local mode. Browser-accessible reporting remains synthetic. This supersedes the placeholder-only identity design for local verification. Google Workspace OIDC with a maintained client is a recommendation pending provider approval. Employee onboarding, production rollout, and live customer data remain separate decisions. [Authentication guide](SALES_CRM_AUTHENTICATION.md)

## Corrective authentication decision, November 8, 2026

The user approved company email and password for the current employee pilot, superseding the initial Google sign-in direction. The implementation starts from the prior identity foundation at 680e432. Google commit ac9d842 stays isolated and disabled. Credential verification belongs to the existing user and session boundary. Approved administrators manage enrollment, access and reset codes, and the trusted local operator establishes or recovers the first administrator. Automatic email delivery and live financial data require separate approval. [Password sign-in guide](SALES_CRM_EMAIL_PASSWORD.md)

## Prompt #9 invoice detail decisions, November 8, 2026

The user approved October 1, 2026 as the initial reporting baseline with later historical backfill supported. It extends the Prompt #7 reporting rules while retaining the verified first-email date, original subtotal and captured sales credit. The user also approved structured synthetic line snapshots and a protected synthetic PDF viewer. Live binding, live reads, actual PDF retrieval, cost and profit calculations remain separate approval and evidence gates. [Invoice details guide](SALES_CRM_INVOICE_DETAILS.md)

## Revised Prompt #10 Management reuse, November 8, 2026

The user approved a source audit and compatible reuse of Dizzle Management calculations in an isolated Business Suite worktree. The first successful email instant and original invoice subtotal remain the Sales CRM recognition rules. Management's invoice date and final total are preserved as a separate test reference. Its cost precedence and weighted margin are approved for synthetic implementation and comparison. Live cost sources, product profit allocation and samples integration remain separate decisions. [Management parity report](SALES_CRM_MANAGEMENT_PARITY.md)

## Prompt #11 reconciliation preparation, November 12, 2026

Source: the user's Master Prompt #11. Codex is the active scoped implementation lead. The user explicitly requires a separate worktree based on `a81ddae`, superseding the generic AGENTS instruction to branch from current main for this task. The user also explicitly prohibits push, merge, rebase, cherry-pick, deployment and unapproved live reads, superseding the generic push/PR step.

The approved accounting rules remain first successful email, original subtotal, October 1 Los Angeles cutoff and immutable original credit. Preserve Management's invoice-date/current-total definition for comparison. Implement independent send and original-amount verification and synthetic administrator reconciliation. Prepare constrained live tenant binding without binding demo identities or changing the existing administrator.

Main's Google/Marketing identity policy does not supersede Sales email/password for this task. Real tenant migration, original invoice evidence, bounded live test execution, broader discovery and profit activation remain separate review gates. [Implementation report](SALES_CRM_REVENUE_RECONCILIATION.md)

## Prompt #12A bounded operational approval, November 12, 2026

Source: the user's explicit selection and two subsequent approvals. The user retained a seven-Inventory-GET limit, then approved replacing the original organization-list call with a single exact-number lookup. After review of the three numeric IDs, the user separately approved six detail/history GETs. No further discovery, retry, pagination, PDF/payment read, write, import or activation was authorized. The generic push/PR rule remains superseded by the user's no-push boundary.

The diagnostic completed within that budget. First-success and original-value requirements remain unchanged. No unverified record becomes an official sale, and operational approval grants no live CRM tenant access. [Verification checkpoint](ZOHO_CONTROLLED_VERIFICATION.md)

## Prompt #12 historical evidence and optional operational basis, November 12, 2026

Source: the user's Prompt #12. Create the separate feature/sales-crm-historical-evidence worktree from documentation commit 9658353, retaining runtime ancestor 844e779; this supersedes the generic main-branch start for this task. The user prohibits additional live Zoho requests, actual email ingestion, live tenant activation/import, changes to Management, push, merge and deployment. These prohibitions supersede the generic push/PR instruction.

Official recognition remains first independently verified successful email, verified original subtotal and frozen original quantities/salesperson credit, with the October 1, 2026 reporting boundary. The user approves a separately labeled, optional administrator-only **Operational Sales: Dizzle Management Method** using current invoice date/final total and reviewed Management eligibility/status rules. This authorizes synthetic comparison and an opt-in dashboard selector; it does not supersede official recognition or commission policy and does not authorize live Operational Sales.

Register and review synthetic evidence separately for send dates and original amounts. Preserve raw source time independently of the CRM calendar, reject DST ambiguity, and do not promote an uploaded document into financial recognition. Future archive, timezone, capture and tenant/import work requires the documented explicit approval gates. [Historical evidence guide](SALES_CRM_HISTORICAL_EVIDENCE.md)

## GitHub publication authorization, November 12, 2026

Source: the user's explicit request to push all newest unpublished updates. This authorizes normal, non-forced pushes of the completed Sales CRM feature branches, superseding the earlier no-push restriction for publication only. It does not authorize merge, deployment, live requests/imports, account/tenant changes or modifications to Dizzle Management.

The three publication refs are feature/sales-crm-historical-evidence, feature/sales-crm-revenue-reconciliation and the separate deferred feature/sales-crm-google-oidc. Earlier approved CRM milestones already exist in the published Management-parity ancestry. Preserve the three unfinished untracked Zoho-validation drafts; do not mix them into the completed branches. A write-capable GitHub login and final remote-tip verification are required for publication.


## Prompt #14 secure tenant authorization, November 13, 2026

Source: the user's Prompt #14. Codex is the scoped lead. A new worktree/branch feature/sales-crm-live-tenant-authorization starts at verified historical checkpoint 35f01d28d0a8c2a27165dc7c0db2df09cc542e1a, preserving runtime c3bb401. This supersedes the generic main-based start and generic push/PR instruction for this task. The prior November 12 publication permission does not authorize publication of Prompt #14. Main 928a45c is comparison-only; no automatic merge/rebase. Shared-auth conflicts remain deployment blockers, not permission to replace CRM passwords.

The user authorizes synthetic organization/membership, binding, mapping and financial-scope preparation using existing stores and sessions. Real tenant provisioning, employee migration/additional memberships, live binding, API calls, customer/invoice import, Marketing authentication changes and live reporting remain separately gated. Real-shaped provisioning requires an independently approved plan digest and separate private approval reference; no real plan was applied.

The internal CRM organization and external Zoho organization 821729823 are distinct. Preserve demo-o1, existing stable administrator ID/password/home membership, frozen original snapshots/credit, October 1, 2026 cutoff and America/Los_Angeles. An explicit additional-membership plan may associate an existing employee with a separately approved real tenant; neither email-only linking nor silent reassignment is allowed.

The user's future customer-profile rule qualifies the earlier assigned-account visibility policy only for a later reviewed shared-customer implementation: organization-shared customer profile access must not grant other reps' financial totals or commissions. This does not change today's account/warehouse rules or implement Customers/Leads. Financial scope remains company-wide administrator, authorized manager team and personal representative credit. Operational Sales keeps invoice-date/current-total eligibility; Verified Sales retains independently verified original send/subtotal/credit. Both live modes remain disabled.

The v2 binding event ledger becomes authoritative after identity migration 004; legacy binding rows are historical checkpoints. Do not run old and new checkouts against the same upgraded identity file. A real upgrade needs stopped writers, private backup/rehearsal and explicit approval. [Design and remaining gates](SALES_CRM_TENANT_AUTHORIZATION.md)


## Prompt #15 Management engine integration, November 17, 2026

Source: the user's actual Prompt #15, received November 16. It supersedes the earlier proposed Prompt #15 live-staging recommendation in the Prompt #14 handoff. This milestone reuses/adapts pinned Management source with synthetic data only; a separately controlled live import is now proposed for Prompt #16.

Codex is the scoped implementation lead on feature/sales-crm-management-engine from exact 85ff112af9db0886ac1fc1cfb0c05248745a61c6, in a new separate worktree. Main 928a45c is comparison-only; Management local/remote f8da43c is read-only. This explicitly supersedes the generic main-based start and push/PR instruction for this task. No push, merge, rebase or deployment is authorized.

Operational Sales uses invoice date/current final total, emailed/non-void eligibility and the actual broad Management status classifier. Emailed drafts/cancellations remain Open after eligibility, missing status stays Unknown, and partial balance is independent. Costs use the current currency-scoped catalog and existing adapted calculation, with missing costs unknown and verified zero valid. Profit estimates are not historical accounting profit or commissions.

Operational current rows/history are separate from recognized/evidence records; source exclusion never deletes frozen history. Reuse the existing durable queue with guarded hooks, independent physical read budgets, source-bound stores, pause/execution fences and current employee/team/binding checks. Only injected test-mode source responses can run this milestone; normal startup has no operational source context.

All live financial capabilities stay false. Do not provision a real tenant/member, activate binding, change the existing administrator/grant/credentials, read live APIs/Management production SQL, enable a scheduler, Samples or Azure OCR, or start real import. [Implementation and Prompt #16 prerequisites](SALES_CRM_MANAGEMENT_ENGINE.md)


## November 17, 2026 · Prompt #16: disabled operational import wiring

**Source:** explicit user Prompt #16 pasted attachment, "LIVE ZOHO OPERATIONAL SALES SYNCHRONIZATION READINESS".

**Decision / scope:** implement and mock-test the existing Management engine's live reader boundary, real-shaped import authorization, private reporting storage, bounded durable history, zero-write preview, administrator preflight and independent calculation comparison on a new worktree from exact 3fc0fce. This supersedes the prior proposed next-step hold only for implementation and synthetic verification. Actual tenant/member/binding changes, provider calls/data import, credential replacement/copy, scheduler, live financial views, main integration, publication and deployment remain unapproved.

**Implementation choices:** one existing engine/queue/connector; a distinct exact-plan-digest import authority rather than turning on public live financial permissions; persisted cumulative budgets, at most 24-hour plan and one-hour worker; canonical outside-Git storage using existing reporting schema; full page traversal when ordering is not independently proved; incomplete coverage until independently attested population/evidence; metadata-only administrator exception review.

**Accounting:** Operational Sales uses valid invoice date/current final total and emailed/nonvoid eligibility. Current approved source-owner mappings are operational observations, not original historical credit. Preserve all Verified recognition/line/evidence/credit. Reject impossible calendar dates at the live boundary and document this improvement over reference lexical validation.

**Security / approval:** both new flags default off. No actual secret values changed, real auth DB upgraded or live request made. Private reporting SQLite is plaintext; owner-only ACL/retention/backup review is required before activation. Exact real tenant/operator/storage/coverage inputs remain unresolved; no synthetic value stands in for a real approval. Publication assessment of three unpublished checkpoint commits is favorable for later normal feature-branch review, not authorization to push or merge. See [implementation and exact approval packet](SALES_CRM_OPERATIONAL_IMPORT.md).


## November 17, 2026 · Prompt #17B identity migration readiness

**Source:** user's explicit Prompt #17B, "EXISTING ADMINISTRATOR DATABASE MIGRATION READINESS", plus the user's Prompt #17A clarification that all five real references are undocumented and must remain blocked.

**Scope / lead:** Codex reviews migrations 3–5, rehearses a version-2 upgrade/recovery on fictional disposable data, and prepares an exact separately approved maintenance/backup/runtime procedure on feature/sales-crm-identity-migration-readiness from 980357f. Runtime/SQL/dependencies unchanged. No real backup/upgrade, account/password/session/member change, real company/binding, provider/financial reads, import/reporting, push, merge or deployment.

**Findings:** actual password store remains schema 2; target is 5. Loader applies pending migrations transactionally. Additive new projections preserve legacy rows and home identity; DDL migration does not invalidate/refresh sessions. Later additional-membership provisioning does invalidate affected sessions and remains separate. Raw migration 3 replay is not idempotent; versioned repeat opens are. Old max-version-2 runtime cannot open schema 5, and no down migrations exist.

**Approval boundary:** actual maintenance needs its own genuine reference, exact existing identity target, reviewed current-runtime cutover, writer shutdown, encrypted private verified backup/restore, ACL/retention and stop criteria. This neither invents nor satisfies the five company/email/binding/financial-storage/import references. No relocation/bootstrap of the existing administrator is authorized. [Readiness and proposed commands](SALES_CRM_IDENTITY_MIGRATION_READINESS.md).


## November 17, 2026 · Prompt #17C final identity execution runbook

**Source:** user's Prompt #17C, "FINAL IDENTITY DATABASE MIGRATION, BACKUP AND RUNTIME CUTOVER REVIEW". This task authorizes review and disposable rehearsals only.

**Scope / lead:** Codex on feature/sales-crm-identity-cutover-runbook from 52643bd. Runtime/SQL/dependencies unchanged. Review startup paths, process ownership, SQLite-consistent backup, exact maintenance/migration/cutover/recovery commands and go/no-go conditions. No actual backup/restore/upgrade, account/session/member/binding action, live access, existing process shutdown, push, merge or deployment.

**Backup decision:** supersede the prior main-file-copy default with the installed native SQLite backup API and private logical/schema/integrity/restore validation, unique destinations and a verified manifest. A backup's own hash identifies the artifact; source-main-file byte equality is not required for a WAL-consistent snapshot. Real encryption/ACL/retention and explicit maintenance authorization remain prerequisites, not claims made by this report.

**Cutover findings:** openSalesIdentity still auto-creates/migrates and defaults to cwd. Actual identity is 2; actual colocated reporting metadata is 1. Current startup opens reporting first, migrates it to 7 and writes demo metadata. A current-runtime start is not identity-only. Resource inspection found a live client of both files, and proposed stock port3001 is occupied. No clients were stopped.

**Boundary / recommendation:** NO-GO for real maintenance/cutover until protected backup, owner/stop/port controls and a reporting-aware launch/recovery scope are approved. Use existing framework, preserve account/home/password/session records, and keep all five company/email/binding/financial-storage/import references blocked. [Final runbook and proposed commands](SALES_CRM_IDENTITY_CUTOVER_RUNBOOK.md).


## November 17, 2026 · Prompt #17D migration isolation

**Source / lead:** user's explicit Prompt #17D, Codex implementation on feature/sales-crm-migration-isolation from exact c594df6ae1c41ca377b1cb211aa4f3ffca8929d3. This supersedes only the technical coupling/no-safe-runtime finding from #17C, not its real-execution NO-GO or approval requirements.

**Decision:** retain existing automatic local demo migrations; extend the common transactional SQLite framework with an approved identity-only operation and current-schema guarded runtime. Preflight reads headers/metadata, not SQLite, so cannot generate database sidecars. Require separate exact private plan/verified backup/restore evidence and query-only Windows ownership checks before exclusive identity 003–005. Reject unknown ownership, aliases/wrong types/missing/unexpected versions or source drift. Do not introduce another migration engine or modify existing SQL.

**Cutover:** explicit existing identity path avoids accidental empty bootstrap from a new cwd. Reporting-disabled guarded startup needs identity5 only and never opens reporting1; reporting-enabled requires separately prepared7 with no seed/metadata refresh and refuses source-bound stores. Backend blocks financial routes and UI reports unavailability while authentication/account/directory work. Guarded configuration refuses provider/tenant/import activation.

**Result / limits:** 546 Vitest, 82 Chromium, TypeScript/build passed on fictional stores. Technical GO for the limited tested procedure; real inspection/backup/migration/shutdown/cutover remain NO-GO pending genuine maintenance/process/protected-backup/recovery approval. Real data/private configuration/processes not inspected; no business references invented, company provisioned, binding activated, live reads/import/reporting, Management change, push, merge or deployment. [Implementation and runbook](SALES_CRM_MIGRATION_ISOLATION.md).


## November 18, 2026 · Continuous Sales CRM execution and company handoff

**Source:** user's master execution prompt and explicit checkpoint-A approval, followed by private reset/login confirmation. No approval for B–E is inferred. Codex implements on feature/sales-crm-live-operational from452c395 while preserving the running migration-isolation checkout.

**Decision:** reuse TenantAuthorization provisioning/binding and existing password/CSRF through a narrow optional Settings adapter instead of an operator token bypass or another identity system. Controlled current-schema startup keeps old reporting unopened and providers/import/finance disabled. Private genuine verification/approval records are separate from client choices. Provisioning keeps stable identity/home/password, adds the approved membership and requires re-login before binding. No SQL changes.

**Boundary:** A has real private migration/backup/login evidence, and genuine company-email profile verification exists. Those events do not authorize real B activation, financial storage/import or live capabilities. [Design and gates](SALES_CRM_CONTROLLED_COMPANY_SETUP.md).


## November 18, 2026 · Enforce the approved first-chunk boundary

**Source:** master execution checkpoint C requires one maximum execution chunk, separately from its40/10/2 request/detail/refresh budgets. Actual B approval/re-login/binding completed; C is pending.

**Decision:** reuse existing import events for a transactional cumulative chunk-start count, not just the prior per-invocation limit. A failed/interrupted chunk consumes C. Add a narrow private-envelope startup check around the existing plan/policy; keep all finance flags off and remove alternate provider management exposure on this controlled backend. Existing automatic/guarded/default import behavior and SQL are preserved. Pending approval-request IDs identify reviewable proposals and confer no authority. Separate explicit financial-storage protection/backup acceptance remains necessary. [Procedure](SALES_CRM_CONTROLLED_FIRST_IMPORT.md).

## November19,2026 · working demo over further live preparation

**Source:** user's Prompt1 of2 explicitly requests an immediately usable local Sales CRM with persistent clearly labeled synthetic data, preserving current implementation and deferring live activation. Work continues from actual latest4b60208; no reset to older checkpoints and no unrelated merges.

**Decision:** extend the existing development SQLite/reporting layer and session routes with the missing MVP contact/lead/note/follow-up records; reuse one task model, existing date/line/PDF UI and Management eligibility/status/cost/profit helpers. Demo is fixed to the authorized home demo organization, separate from company live bindings and protected reporting1. It needs no new auth, connector, financial engine or migration tool. The original live/storage approval workflow stays pending and is not a prerequisite for labeled sample usability.


## November 19, 2026 · continuous local live activation

Source: user's Prompt 2 of 2 and subsequent scoped replies. Reuse the usable CRM and existing read-only connector/importer. The user expressly declined BitLocker and accepted Alex-only unencrypted local financial folders with the offline-access limitation explained; this supersedes the earlier encrypted-only storage choice for this local development workflow. The exact initial import was separately approved and verified privately. Those replies do not approve expanded history, Contacts reads, financial display, employee mapping, Verified Sales or commissions. Add only a discriminated D approval around the existing resumable history route; preserve C ceilings and default app behavior. No push, merge, deployment or Management changes.


## November 19, 2026 · stored live display requires exact bounded E

Source: user's continuous Prompt 2 and genuine approved C/D replies. Historical continuation completed and was locally compared to pinned Management functions; this grants neither display nor Contacts access. Reuse existing UI/backend/domain/store and exact member/binding authorizer. Prepare an optional five-capability, role-scoped E gate with mandatory <=24-hour lifetime, separate frozen-cohort Contacts budgets and accepted local annotation/cache storage. Default remains off; no persistent/non-expiring authority, automatic import, new identity mapping or financial-engine rewrite. Automatic approval review rejected a proposed nullable/non-expiring preparation; it was not applied. The bounded default-denied alternative is retained. Actual E remains pending until its exact review is approved.
