# Roles and permissions

November 6, 2026. Review with [contracts C1-C5](CONTRACTS.md) and [decisions](DECISIONS.md). This is a design matrix, not configured access. Both builders must review; owner/admin approves sensitive grants. Build leads are separate from runtime roles.

Legend: **Yes** = confirmed authority within organization; **Assigned** = currently assigned accounts/leads only and their associated records; **Grant** = explicit action/resource grant required; **Proposed** = intended role capability awaiting workflow/access approval; **No** = denied by default. Every allowed operation still requires active identity and resource scope. Roles may coexist, but department switching never grants them. Broader rights for multi-role staff must come from an actual authorized membership/grant; a rep role alone always remains assignment-scoped.

## Role-by-action matrix

| Action | Owner | Dizzle admin (not owner) | Sales manager | Sales rep | Warehouse | Marketing | Production / operations / finance |
|---|---|---|---|---|---|---|---|
| Create/edit invoice directly in Zoho | Yes, separate Zoho rights | No | Yes, separate Zoho rights | No | No | No | No |
| Create/edit invoice in Dizzle | No | No | No | No | No | No | No |
| Read CRM accounts/leads and related invoices/balances | Yes | Yes | Yes | Assigned | Proposed operational subset | Grant | Grant |
| Reassign accounts/leads | Yes | Yes | Yes | No | No | No | No |
| Push eligible unpaid/partial invoice to warehouse with approved-terms reason | Yes | Yes | Yes | No | No | No | No |
| Manually mark mirrored Zoho invoice paid/change balance | No | No | No | No | No | No | No |
| Read released jobs/items/tracking | Yes | Yes | Yes | Assigned | Proposed released queue | Grant | Grant |
| Read unreleased invoice in warehouse queue | No | No | No | No | No | No | No |
| Pick/scan, allocate packages, record shipment/corrections | Proposed | Proposed | Proposed | No | Proposed | No | Grant after workflow review |
| Adjust inventory or perform stock-impacting transaction in Dizzle | No | No | No | No | No | No | No |
| Manage Dizzle roles, sensitive/full-access grants | Yes | Yes | No | No | No | No | No |
| Read company financial/executive analytics | Yes | Grant for sensitive details | Grant for sensitive details | Assigned sales only | No | Grant | Grant |
| Inspect company assistant history | Yes; disclosure required | Yes; disclosure required | Grant | Own scoped assistant | Own scoped assistant | Own scoped assistant | Own scoped assistant |
| Report cash/check collection | Proposed | Proposed | Proposed | Proposed, assigned | No | No | Grant |
| Verify custody, deposit or reconciliation | Proposed | Proposed | Proposed | No | No | No | Grant; workflow pending |
| Generate/edit marketing images | Grant | Grant | Grant | No | No | Proposed | No |
| Approve/version/publish Assets to authorized reps | Grant | Grant | Proposed sales scope | No | No | Proposed | No |
| Search/download approved Assets | Yes within asset policy | Yes within asset policy | Yes within asset policy | Assigned/authorized asset audience | Grant | Proposed | Grant |
| Approve/send external outreach or WhatsApp | Named approval + grant | Named approval + grant | Named approval + grant | Named approval + grant, assigned | No | Named approval + grant | Grant + named approval |

An unreleased invoice remains visible in authorized sales/finance views; it is excluded from the warehouse queue for every role. Proposed operational warehouse access exposes necessary customer/address/items/source references, not general financial or unrelated CRM browsing. Confirm exact projection and transition authority before implementation (Q06).

Explicit full access can broaden data visibility where deliberately granted; it does not confer Zoho invoice creator rights, bypass release safeguards, change source balances, or authorize unapproved external actions. No role can forge verified payment. Sensitive payroll/bank/mailbox content requires explicit policy/grants; an executive dashboard or sales manager role alone is insufficient.

## Service permissions (proposed technical principals)

| Principal | Allowed boundary | Forbidden boundary |
|---|---|---|
| Zoho sync worker | Read approved organizations, mirror authorized records, assess payment using verified mappings, invoke verified-payment release | Create/edit invoices, invent payment, stock writeback before reviewed contract |
| Release service | Revalidate actor/evidence, idempotently create/update one job and audit | Treat caller-supplied role or balance as authority |
| Notification worker | Approved shipment templates/recipients and in-app/Slack transitions under configured sender policy | Invoice/payment reminders, unapproved outreach, historical replay sends |
| AI tools | Retrieve caller-scoped facts, explain and prepare drafts | Grant access, determine payment from prose, bypass named approval |

Service identities do not inherit interactive admin access. Secrets/scopes and actual provider capabilities remain unconfigured.

## Enforcement and revocation

- Deny unknown actions and unresolved resource scope. Apply permissions at API, database query/service, file download, search, analytics, export and AI retrieval boundaries.
- Revalidate assignment after reassignment and at asynchronous execution. Cached results or old links cannot preserve prior access.
- Job commands check actor, invoice eligibility, reason and source freshness; a UI button is not enforcement. Audit successful terms releases and safe denial metadata.
- Reps cannot access other reps' records by guessing IDs or retrieving an associated invoice, package, file, report or AI summary. Assignment is independent from invoice salesperson and historical authorship.
- External approval binds actual recipients and content to a named approver; modified drafts require renewed approval. Approval is additional to data and send permissions, not a replacement.
- Routine shipment confirmation automation needs approved templates, sender policy and verified customer scope. Zoho continues to own invoice/payment communications.
- Offboarding disables access/revokes tokens according to a policy still to be agreed; do not delete historical authorship as a shortcut.

## Phase 0 review policies: jointly approved November 6, 2026

Cheddr and Dizzle Sales Manager jointly approved R01-R03 as reviewed at commit 609f2ca; see [DECISIONS](DECISIONS.md) for the dated sign-off record. These are approved policy requirements; runtime permissions are not configured. Other proposed technical details remain subject to review; confirmed release-role and Zoho ownership restrictions remain unchanged.

- **R01:** A sales rep role alone grants access only to assigned accounts. A separately granted role or full-access permission can broaden access only within its authorized scope. No role selection or historic assignment grants access; inactive identities, revoked permissions and organization boundaries still deny unauthorized requests.
- **R02:** Hold a manual terms release when current invoice validity or the account mapping cannot be verified. If a warehouse job already exists, preserve it and flag stale verification for review. Neither full access nor a terms-release role establishes payment or overrides uncertain invoice eligibility.
- **R03:** An authorized releaser must record the applicable approved terms and the reason for early release. That record is sufficient when approved terms are already documented. Missing or disputed terms hold the release for explicit approval. Approval authority and evidence format remain open; any later approval must be recorded and the release safeguards rechecked.

See [ACCEPTANCE](ACCEPTANCE.md) A26-A30 for review-follow-up cases. Removing an action grant does not remove unrelated grants, but no revoked permission may continue to authorize the affected record access or release through caches, old sessions or queued work.

## Local Phase 1 test setup

Server-defined synthetic identities implement the scoped invoice/job/release rules; the test dropdown selects an identity, not client-supplied roles. These are local facilities, not Google Workspace login or a deployed access system. Every API request rechecks identity active state, read/release grants and current organization/assignment. The [local guide](LOCAL_DEMO.md) lists exact routes and negative cases.

Warehouse reads released operational jobs/items/review flags only; it cannot list/read invoices or see balances/release reasons. Manager/owner/admin fixture identities have a separate demo simulation grant for synthetic payment/verification events within their organization. Reset is restricted to demo-o1. Reps, warehouse-only, disabled, revoked and out-of-scope identities cannot use these controls. No production provider permission or financial write is implied.


## Prompt #14 financial authorization refinement, November 13, 2026

Source: the user's Prompt #14. This implemented synthetic boundary extends the existing password identity; it does not grant live access or change warehouse permissions.

| Boundary | Effective permission |
|---|---|
| Binding/mapping review | Active password administrator membership in the server-selected organization, server policy; CSRF and revision for changes |
| Administrator financial queries | All records of the specifically authorized tenant/source, with independent capability |
| Manager financial queries | Current authorized team plus own credited records, within tenant/source |
| Representative financial queries | Personally credited employee/source salesperson IDs only, within tenant/source |
| Synthetic background work | Separate digest-only bounded sync credential; current issuer administrator and binding revision rechecked |
| Live financial query/import/document | Denied for every role in this milestone |
| Future shared customer profile | Separate future permission; does not grant private financial totals, commissions or employee performance |

Every financial query applies scope in SQL, including totals, lists, details, lines, fixture PDFs, payment fields, search and export-shaped results. Reconciliation/sync rehearsal is administrator-only. Membership/global disablement, session revocation/expiry, team change and binding revocation take effect on future authorization checks. Frozen verified credit is not rewritten by current mapping/customer reassignment.

The future shared-customer rule qualifies R01 only when that separate feature is reviewed/implemented. No Customers/Leads API, broad customer browsing, Marketing financial role or new live capability is introduced now. Existing assigned-account release and warehouse data projection remain unchanged. [Authorization guide](SALES_CRM_TENANT_AUTHORIZATION.md)


## Prompt #15 operational engine enforcement, November 17, 2026

Operational financial reads reuse Prompt #14 relevant membership/source scopes: company administrator, current manager team/own credit, and representative stable source IDs. Query predicates apply before totals, line/payment details, search/export-shaped views and fixture PDF delivery. Exception counts use the same scoped rows.

Authenticated manual sync/status/pause requires administrator sync capability. POST mutations additionally require password session, origin/CSRF, strict budgets and server-fixed source. Current catalog writes are private, synthetic administrator/reconciliation operations; no public cost upload route is enabled. Background workload is sync-only and remains tied to current issuer/membership/binding revision.

No OAuth token, binding alone, shared customer profile, Marketing role or client role/organization selector confers financial authority. Live source/capabilities, real account/binding activation, schedulers, commissions, OCR and Samples remain off. Broader Operational Open status does not establish a payment balance or collections authority. [Full operational contract](SALES_CRM_MANAGEMENT_ENGINE.md)


## November 17, 2026 · Narrow operational import permission

[Prompt #16 report](SALES_CRM_OPERATIONAL_IMPORT.md) extends the existing tenant authorization; it does not introduce another login system.

A relevant password administrator may view generic readiness and trusted server-supplied synthetic preview/comparison. Generic home-demo administration grants no real tenant metadata or financial access. Real staged exception identifiers/categories require the same exact current import authority as execution; no amounts/customer details are returned.

Live import requires the named operator's active password-ready administrator membership in the live-classified real tenant, current binding/reference/revision to 821729823/existing connector, separate enabled server capability, canonical approved unexpired plan hash/reference, private source-bound storage and remaining cumulative budgets. Demo, rep, manager, other-tenant, revoked/expired member/session/worker/binding and client overrides fail before provider access.

Private workers reuse hashed existing workload credentials, tied to issuer, source, binding revision and plan digest, with at most one-hour/plan expiry. No HTTP issuer, interactive financial permission or scheduler is added. Guards recheck current authority before each token/API/write and fence paused/replaced leases.

All original live dashboard, invoices/detail/PDF, products/payments/search/export/reconciliation and ordinary sync capabilities remain hard-disabled. A saved grant, approved binding or visible Settings page does not enable them. Shared customer access, Marketing/Google roles and department selection confer no financial access.

Operational mappings use stable source IDs/current approved owners and retain observation history. Unmapped values remain administrator exceptions, never guessed rep credit. Frozen Verified credit/evidence and existing home administrator credentials stay unchanged. No actual membership or binding activation occurred.


## November 17, 2026 · Database-maintenance authorization boundary

Prompt #17D authorizes synthetic remediation only. A new local identity-only CLI requires a separately documented genuine maintenance reference, exact unexpired approved plan digest, existing canonical targets, verified private backup/restore evidence, ownership checks and exclusive transaction. Operator environment gates do not establish human approval by themselves. Header-only preflight is never permission to execute.

Guarded account startup must use an already migrated identity5. Reporting can stay disabled/unopened at1; financial routes remain unavailable. Provider/tenant/import activation is rejected in guarded configuration, live financial capabilities remain empty, and backend session/role/origin/CSRF enforcement is preserved. No employee code, password, account or membership is changed by migration/startup. Normal login/session activity requires the eventual maintenance/cutover authorization and is distinct from schema preservation.

Real inspection, shutdown, backup, identity upgrade, controlled startup/authentication writes and rollback still need scoped authority and protected-storage evidence. Reporting upgrade is separate. Five company-email/provisioning/binding/financial-storage/import references remain undocumented/blocked; maintenance does not supply them. No actual identity or financial file was inspected or operated on in this task. [Current runbook](SALES_CRM_MIGRATION_ISOLATION.md).


## November 18, 2026 · Real execution checkpoints and company adapter

The master execution prompt explicitly permits safe local implementation and independently authorized operations at A–E. A was separately approved and completed; its actual private evidence is not committed. B–E remain separate. User-requested password recovery was handled through the existing sole-administrator workflow and the user confirmed login/account/directory.

Company email evidence must name the same existing password administrator. The new default-off controlled Settings adapter requires that identity and strict genuine operator-approved B records for mutation. It delegates to the existing provisioning/binding methods; it cannot mint a privileged session, create another account, change the home organization, assign arbitrary roles, alter OAuth credentials or enable financial/import capabilities. Session invalidation and re-login remain mandatory.

Company selection is a membership-checked context preference, never an authority. All ten live financial capabilities remain denied. Real provisioning/binding, fresh schema5 backup and preview restart require the specific B review; provider/import/storage and financial exposure still require C/D/E. [Adapter and review scope](SALES_CRM_CONTROLLED_COMPANY_SETUP.md).


## November 18, 2026 · C remains a separate authority

Actual approved B membership/binding and re-login do not authorize financial storage/import. Controlled import requires a genuine private C decision and the existing active named password administrator/plan/binding guards. Pending request IDs grant nothing. Startup rejects absent/changed/expired/widened approval; a persistent cumulative chunk allowance prevents repeated clicks or restarts from extending C. Provider attempts remain individually charged/guarded. Failed chunks cannot be retried without separately reviewed authority. Account/company mode remains compatible and all10 live financial capabilities stay denied. D/E are not implied. [Operator/security boundary](SALES_CRM_CONTROLLED_FIRST_IMPORT.md).

## November19,2026 · usable demo access

The new optional CRM module grants only labeled synthetic/demo-o1 access through existing password sessions. It creates no real accounts or mappings. Active employee choices and mutation ownership use the existing identity store; admin organization-wide, manager own team and rep self. Leads outside scope are hidden; shared customers do not widen invoice/history/detail/PDF scope, which reuses reportingScope. Notes have author/team/admin edit checks and conflict detection; follow-ups are scoped and completion idempotent. Delayed mutations recheck session/role after body read, so revocation cannot retain stale authority.

All ten live financial capabilities remain disabled; provider/import flags are refused in demo startup. New sample data is Git-ignored and browser-denied. Actual administrator sign-in/account/directory and private user-requested reset were verified; no code/password/token is in source. [Scope](SALES_CRM_USABILITY.md).


## November 19, 2026 · historical continuation authority

A completed initial read does not grant history or financial-display authority. Controlled D needs a separate named-administrator/current-binding/exact-plan approval and matching private successful C validation/backup evidence. Limits remain persistent and consumed on failures. Pending/changed approvals or widened C limits cannot execute. History batch UI adds no authority and cannot override quotas. Existing demo access, employee sessions, Verified records and all ten disabled live financial capabilities are preserved. Unmapped stable salesperson IDs and missing costs remain review exceptions; no employee ownership or zero cost is inferred. [Contract](SALES_CRM_LIVE_ACTIVATION.md).


## November 19, 2026 · exact live-display gate

Prior entries describe default/previous checkpoints. Optional E can enable only its five named display capabilities and explicitly listed company roles for at most 24 hours, after actual human approval. Missing, pending, stale, widened or unbranded E cannot authorize live data. Admin is company-wide; manager verified self/team; rep verified self. Unmapped non-admins fail closed. Home-demo administrator status does not grant target-company authority. Every live request rechecks password session, active credential-ready membership, binding revision, source and expiry; delayed mutations revalidate after body read. Source cookie is never permission. Foreign/expired context does not silently become real-looking sample data.

PDF/payments/export/reconciliation/sync, Verified Sales and commissions remain unavailable. Customer reads additionally require the exact named operator and approved frozen cohort, persistent physical-attempt/refresh budgets and ordinary CSRF. Provider operations remain GET-only; Accounts token refresh uses the existing narrowly allowed POST. Existing default liveFinancialCapabilities stays all false. No employee mapping, role change, new account or provider write is implied. Actual E activation and accepted local CRM/storage mutations are separate from completed C/D approvals.
