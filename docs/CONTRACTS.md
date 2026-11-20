# Shared domain contracts

Version: proposed v0.1, November 6, 2026. **Both builders must review C1-C5** before implementing consumers. Business invariants derive from [scope](PROJECT_SCOPE.md); field names, representations and persistence below are implementation proposals, not verified Zoho API schemas. Open mappings and policies are tracked in [DECISIONS](DECISIONS.md). Changes must identify affected consumers and add/update [acceptance cases](ACCEPTANCE.md).

## Common conventions (proposed)

- Every record has an immutable internal ID and Dizzle organization/workspace scope. A brand, legal entity and provider organization are separate identities, never inferred from a display name.
- References must resolve within authorized organization/account scope. Access checks apply to joins, lists, files, search, reports, exports and AI retrieval, not only detail routes.
- Dates are explicit UTC instants; display business times in America/Los_Angeles. Source business dates retain their original date/timezone semantics.
- Monetary values use exact decimal strings plus currency, never floating-point arithmetic; preserve provider precision and currency rules. Quantities use exact decimals and explicit units/source line IDs.
- Audit records are append-only: actor (employee or named service), action, target, timestamp, reason where required, correlation/idempotency key and relevant before/after/source references. Do not include credentials or unrestricted payloads.
- Unresolved identity, source conflicts and missing required evidence are visible exceptions. Unknown is not zero, unpaid, paid or permission to act.

## C1: Identity and authority

Consumers: all dashboards, APIs, files, background jobs and assistants. Shared review required.

| Record | Proposed required meaning |
|---|---|
| Employee | `employeeId`, `organizationId`, active/disabled state; immutable external identity issuer/subject mapping rather than email as primary key |
| Role membership | `employeeId`, role, organization scope, grantor and effective/revoked timestamps; supports multiple simultaneous roles |
| Explicit grant | Action/resource scope, grantee, grantor, effective/expiry/revocation data and reason; sensitive/full access must be deliberate |
| Authorization context | Server-resolved active employee, organization, effective permissions and current account assignments; never trust roles from a browser selector |
| Assistant context | Same caller permissions and allowed records; employee disclosure of admin oversight and memory inspection/correction |

Roles and sensitive grants follow [PERMISSIONS](PERMISSIONS.md). Disabled/offboarded employees lose effective access; retained business records preserve authorship. Proposed rule: effective permission is the union of authorized role/grant scopes, with organization boundaries, inactive state and explicit restrictions taking precedence. Owner/admin must confirm sensitive/multi-role conflict rules (Q10). Approved policy **R01 (joint sign-off November 6, 2026)**: a sales rep role alone grants access only to assigned accounts. A separately granted role or full-access permission can broaden access only within its authorized scope. See [DECISIONS](DECISIONS.md) for sign-off status. Dizzle grants never alter Zoho permissions.

## C2: Companies, stores, buyers and account assignment

Consumers: sales/owner dashboards, finance views, fulfillment, portals, Assets and AI. Shared review required.

| Record | Proposed fields / invariants |
|---|---|
| Company account | `accountId`, organization, legal/billing references, source customer mappings; brand and service-client relationships explicit |
| Store | `storeId`, `accountId`, address references; a billing company can have multiple stores |
| Person / buyer | `personId`, authorized company/store relationships; person and employee are distinct identities |
| Lead | `leadId`, organization, assignment and eventual account linkage; conversion preserves ownership/activity history |
| Assignment | Account/lead, assigned employee, assigning actor, effective interval and reason; changes audited |
| Source customer mapping | Provider application/organization/customer IDs to an internal account; unresolved or conflicting mappings block automatic release |

Primary rep per account is proposed pending Q05; no multiple-rep allocation policy is assumed. Current assignment governs access; source rep, invoice salesperson and historical author remain separate fields for attribution. On reassignment, old rep loses access and new rep gains scoped associated records; caches/search/AI and outstanding links must revalidate. Neither reassignment nor a historic author field changes financial attribution. Null assignment is unassigned, not visible to every rep. Owner/admin and sales manager manage assignment.

Do not merge similarly named companies automatically. Buyer/customer portal access will require separate verified relationships; no portal identity system is implemented here.

## C3: Zoho invoice mirror

Consumers: sales/owner, finance, release service, warehouse and future portal. Shared review required.

| Field group | Proposed contract |
|---|---|
| Identity | `invoiceId` internal; source key `{application, zohoOrganizationId, sourceInvoiceId}` plus data center and internal organization mapping; display number is never the unique key |
| Canonical mapping | Verified aliases link the same invoice across Zoho applications to one canonical internal invoice. Do not deduplicate by number alone or count each mirror as a sale |
| Customer | Account/store/billing/shipping references and original provider customer ID; unmatched accounts produce an exception |
| Content | Source status (raw and normalized), dates, currency, total, outstanding balance, credits, source document/payment URL when authorized, and stable line IDs with SKU, description, quantity/unit, price/tax |
| Provenance | Provider version/update marker where available, source observation time, last successful sync, last verification, freshness state, error/conflict reference |
| Operational eligibility | Fulfillment requirement and eligibility result with reasons; invalid states and unresolved mapping/policy cannot auto-release |

Invoice totals, balances, payment applications and invoice state are source-owned. Dizzle does not issue, number or edit invoices; only owner and sales manager use Zoho for creation. Validate source URLs and authorize the associated customer before exposing links. A payment-page return does not update the mirror to paid.

Normalize statuses only after Q01-Q03 discovery. Proposed semantic categories include draft, open, partially paid, paid, void/cancelled and unknown; these are not asserted Zoho enum names. Preserve raw status and source history. Do not treat archived fulfillment work as a second sale.

## C4: Payment evidence and synchronization

Consumers: release service, financial views, AI explanations and sync health. Shared review required.

| Record | Proposed contract |
|---|---|
| Source payment application | Composite source payment/application identity, canonical invoice reference, currency, applied amount, valid/reversed/refunded state, source time/version when available and provenance |
| Payment assessment | Invoice reference/revision, `verificationState` (verified / awaiting verification / review required), settlement classification (unpaid / partial / fully paid / ambiguous), source balance/status, evidence references, verified-at and freshness result |
| Sync envelope | Provider and organization, provider event ID if supported, local ingestion ID, canonical resource key, source version/update marker if reliable, received-at, retry count, reconciliation state and correlation key |

Verified full payment means current authoritative Zoho status, balance and valid payment applications jointly meet the agreed policy for an eligible invoice. Zero balance alone is insufficient. Money reported/verified/deposited locally in cash/check custody is a separate workflow and does not establish Zoho payment or enable release.

Freshness thresholds, field/status semantics, payment application coverage, event ordering and refund/credit rules are **unverified** (Q02-Q03). Until defined/proven, ambiguous, failed or stale verification shows **Awaiting verification** or **Review required** and cannot automatically release. Never invent a freshness duration or infer authoritative ordering from local arrival time.

Proposed processing guarantees:

1. Authenticate provider deliveries and validate organization/resource mapping. Persist an ingestion reference; deduplicate provider events when stable IDs exist.
2. Reconcile current source state; reject older versions where ordering is reliable. When ordering is uncertain, re-fetch/reconcile rather than overwrite newer facts from an old event.
3. Record assessments and mirror updates idempotently. Duplicate payment applications must not inflate collected amounts.
4. Invoke C5's single release command only on fresh, verified eligibility, or a separate authorized terms request. Retries/concurrent workers must preserve one job.
5. Expose pending/failed sync, last verified time and retry/reconciliation status. Refunds/disputes/reversals after release raise review; preserve job/shipment history.

No Zoho OAuth scope, webhook support, writeback endpoint or API schema is verified by this document. Polling/reconciliation, durable retries and rate handling need a later connector design. Q01-Q04 gate live behavior.

## C5: Warehouse job and release command

Consumers: sales manager/owner controls, warehouse, tracking, financial views and notifications. Shared review required.

Proposed domain command: `ReleaseInvoiceToWarehouse(canonicalInvoiceId, trigger, actor, reason, requestKey, expectedRevision)`.

| Input / record | Meaning |
|---|---|
| Trigger | `verified_payment` from the named verifier service, or `approved_terms` from an authenticated owner/admin or sales manager |
| Terms evidence | Applicable approved terms and reason for early release, actor and server timestamp. Proposed R03 evidence includes a reference or retained snapshot of the already documented terms; exact form/schema remains open. R03 is jointly approved (November 6, 2026); free text alone cannot bypass role/eligibility checks |
| Concurrency | Request key and revision check; unique job constraint on internal organization + canonical invoice ID, including archived jobs |
| Warehouse job | `jobId`, canonical invoice/account refs, release basis/evidence, released-by/at, original audit reason, source revision, worker/priority, operational status, items, packages and exception flags |
| Job line | Stable invoice line reference, required quantity/unit, package allocations, shipped and outstanding quantities; allocations cannot exceed required quantities without reviewed amendment |
| Package | Stable package ID, included line quantities, carrier/tracking, awaiting-pickup vs carrier-movement status, event timestamps; partial packages retain remaining work |
| Result | Created with job ID; existing job with same ID; held/awaiting verification; forbidden; invalid; conflict/review required. Exact HTTP routes/status codes remain to be designed |

Required behavior:

- Evaluate authority, account/source mapping, invoice validity and requested revision on the server. Manual release permits an eligible unpaid or partially paid invoice; it never alters balance or marks payment verified. Draft/void/cancelled invoices and unresolved eligibility remain blocked.
- For verified-payment trigger, demand fresh authoritative evidence meeting C4. Approved policy **R02 (joint sign-off November 6, 2026)**: hold a manual terms release when current invoice validity or the account mapping cannot be verified. If a warehouse job already exists, preserve it and flag stale verification for review. Refresh/reconcile the source before reconsidering a new release; stale or failed sync never itself counts as terms approval or payment. Preserve the last verified evidence with its timestamp, not a guessed current balance or paid state.
- Approved policy **R03 (joint sign-off November 6, 2026)**: an authorized releaser must record the applicable approved terms and reason for early release. That record is sufficient when approved terms are already documented. If terms are missing or disputed, hold the release for explicit approval. Record that approval's actor/time/evidence before proceeding, then revalidate authority, invoice eligibility and mapping. Explicit approval cannot bypass other release safeguards; approval authority/form remains open for joint review.
- Create job, release audit and durable work references atomically or with an equivalent recoverable guarantee. Simultaneous payment and terms triggers, retries and historical replay cannot create a second job. Persistence mechanism is proposed, invariant is required.
- Later payments, including partial payments, update linked financial evidence and source balance on the existing job. Keep original terms-release actor/reason/terms/history; repeated authorized manual requests return the existing job even with different request keys rather than rewriting release provenance. Request-key deduplication alone is insufficient; canonical invoice/job uniqueness still applies. Separate retry/request audits may be appended without replacing the original release audit.
- Authorization failure creates no job and changes no balance. Proposed denial audit records actor/target/reason safely without exposing unauthorized customer detail.
- Lifecycle names available from legacy are Orders, Partially Shipped, Shipped and Dropoff/Pickup; new transition graph and actor permissions need Q06 approval. Picking/packing actions do not imply an approved Packing column.
- Amendments after picking/shipping and subsequent reversals create review exceptions. Never erase completed quantities or silently recall shipments. Preserve archived jobs under the uniqueness rule.
- Record shipments/partial quantities and rep-visible tracking without performing local stock subtraction. Shipment writeback remains disabled until Q04 is proven.
- Notification work uses approved sender/template/recipient policy and durable delivery outcomes. Initial release alone does not send a shipment confirmation; actual shipment events drive it. Historical replay has outbound effects disabled.

## Review checklist

Both builders review C1-C5, assignment scope, money/quantity precision, audit/idempotency, source aliases, freshness semantics and role matrix. Sales manager validates sales/owner consumers; user validates operational and future marketing/Assets access. Owner resolves business exceptions; designated integration lead supplies provider evidence. No signoff is claimed by the presence of these documents.

## Local Phase 1 mapping for shared review

User authorized a local implementation on November 6; this does not resolve provider mappings above. [shared/contracts.ts](../shared/contracts.ts) defines UI projections, [server/workflow.ts](../server/workflow.ts) owns release/access logic, and [LOCAL_DEMO](LOCAL_DEMO.md) documents routes, fixture assumptions and acceptance gaps.

- C1/C2: server-owned test identity/grant/role records, organization boundary and a single current assigned rep per synthetic account; no real login or grant-management API. Assignment changes, buyer/store matching and generalized full-access grants remain deferred.
- C3/C4: seeded read-only normalized invoice mirror, integer USD cents serialized as decimal strings; a named fixture adapter supplies ordered cumulative payment snapshots, not arbitrary client amounts or actual Zoho webhooks. The five-minute freshness policy is local-only.
- C5: one synchronous release path creates one in-memory job per canonical fixture invoice. Original audit is frozen; later balances are joined from source invoice state. Stale/unverified/mapping uncertainty produces a hold or review flag without removing work. No persistence/worker recovery claim.
- Warehouse projection contains source reference, customer, required items, Orders status and review flag; it omits invoice balances and release-audit reasons. This concrete local projection is for both builders to review before broader warehouse implementation.

The local route/data representation and fixtures are implementation choices, not changes to approved R01-R03. Both builders review shared consumers; no new Zoho behavior, warehouse stage, stock transaction, invoice creation or external messaging contract is introduced.

## Sales reporting detail and document contracts

[shared/reporting.ts](../shared/reporting.ts) adds initial coverage metadata to the existing report and current line, reconciliation, and payment fields to invoice detail. An active employee password session and the existing tenant and credited-user invoice scope guard the synthetic PDF and product endpoints. The Sales CRM report and detail are the UI consumers. The finance and identity reviewers must approve the original-revision evidence and server-owned provider binding before live use. [Invoice details guide](SALES_CRM_INVOICE_DETAILS.md)

## Prompt #11 revenue evidence and binding contracts

Consumers are Sales reporting, invoice detail/product reports and the administrator's synthetic reconciliation view. The active lead is Codex under the user's November 12 Prompt #11. Sales/accounting and shared identity reviewers must approve provider evidence and future tenant integration before live activation.

- `shared/reconciliation.ts` defines independent send and original-amount checks, provenance/review metadata, supported reasons and per-currency comparison. A trusted send review additionally attests success and first send. Schema validation does not establish external truth.
- The existing reporting database keeps current and original normalized documents separately. Original lines require the existing explicit original-revision evidence. Source refreshes cannot overwrite frozen recognized amounts, quantities or credit. Legacy approved states remain compatible without manufacturing missing snapshots.
- `GET /api/sales-crm/reconciliation` is restricted to active password administrators of `demo-o1`; query parameters accept dates/page only. Data is synthetic. Reps/managers, other tenants and fixture-header impersonation receive no reconciliation access.
- `GET/PUT /api/sales-crm/auth/admin/zoho-binding` uses the same password administrator/session layer. The server fixes provider organization 821729823 and optionally names a reviewed non-demo tenant. Mutations require CSRF, exact approved reference, optimistic revision and audit. Browser tenant/organization overrides are forbidden. This foundation always reports live access disabled and never connects reports to the provider.
- General live sync budgets and the proposed seven-attempt diagnostic budget are different operational contracts. The diagnostic cannot reuse automatic retries unchanged. No transport is added by the pure plan helper.

Reporting migration 003 and identity migration 003 are additive and tested on disposable stores. Do not apply the main branch's separate shared-identity migration loader to these stores. [Detailed report and approval proposal](SALES_CRM_REVENUE_RECONCILIATION.md)

## Prompt #12 historical evidence and reporting-method contracts

Consumers: administrator dashboard, synthetic evidence review and future capture adapters. Codex is the scoped lead under the user's November 12 Prompt #12. Sales/accounting and shared identity reviewers must review any real-document promotion, provider semantics or tenant activation separately.

- shared/historical-evidence.ts defines SourceClock with raw value, independently verified IANA zone, precision, possible instants, interpreted instant/status/reference. Clock verification alone does not verify first-send success. Minute-only and ambiguous source times stay pending.
- The opt-in SALES_HISTORICAL_EVIDENCE_ENABLED flag is false by default. The existing password session must resolve an active administrator; new endpoints additionally require demo-o1 and explicit source=synthetic. Fixture headers, other tenants, reps/managers and organization overrides cannot grant access.
- GET /api/sales-crm/reporting-methods accepts a strict basis/date/payment/source query. Verified delegates to the existing recognition report. Operational uses current snapshots, invoice date/current final total and the reviewed Management eligibility/status rules. Methods and currencies remain separate; unknown coverage uses nullable totals, never invented zero. This provisional route never changes commission policy.
- GET/POST /api/sales-crm/evidence, POST /api/sales-crm/evidence/{id}/reviews and GET /api/sales-crm/evidence/{id}/document register/review fixed synthetic artifacts and deliver a protected fixture PDF. Mutations use existing CSRF. Identity, registrar/reviewer and timestamps are server owned; hashes are rechecked, duplicates deduplicated and stale review revisions rejected.
- Reporting migration 004 adds documents/reviews to the existing store without rewriting original snapshots. Registration starts pending; independent send and amount reviews are audited separately. No review promotes a recognized sale. No real upload, mail parser, public URL/file proxy or live data adapter is enabled.
- prepareProspectiveCapture is a pure, synthetic-tested gate. A future trusted adapter must prove first successful acceptance, exact source clock and original structured revision before it can supply RecognitionEvidence. No ingress/webhook or poll is activated.

Existing employee/rep/team scopes, tenant-binding liveAccess=false, Zoho READ scopes, official recognition, warehouse and invoice/PDF contracts are unchanged. [Implementation and future approval gates](SALES_CRM_HISTORICAL_EVIDENCE.md)


## Prompt #14 tenant, membership and financial-source contracts

Consumers: existing password/session store, binding Settings, employee mapping, future invoice readers/downloads/exports and scoped synchronization workers. Lead: Codex for the synthetic extension. Shared identity/Marketing and sales/accounting review are required before real migration, consumers on main or any live capability. [Detailed contract](SALES_CRM_TENANT_AUTHORIZATION.md)

- shared/tenant-authorization.ts defines the internal tenant/external organization/logical connection/source-kind tuple, binding review and ten independently gated financial capabilities. liveAccess remains literal false. Existing SalesCrmWorkspace adds optional tenantAuthorizationEnabled; default behavior is preserved.
- Existing GET/PUT /api/sales-crm/auth/admin/zoho-binding resolves a current password administrator membership of the server-selected organization. GET adds trusted review metadata only behind the local opt-in flag. PUT preserves exact-reference, CSRF and expectedRevision semantics; browser tenant/capability activation fields are rejected.
- New PUT /api/sales-crm/auth/admin/zoho-binding/mapping uses existing session/CSRF plus relevant administrator membership. It accepts only existing userId, stable numeric salespersonId or null, verificationReference and expectedRevision. Client userId identifies the target, never the actor or financial scope.
- Identity migration 004 is additive/idempotent. Existing users/passwords/home organization remain canonical; memberships project home associations or separately approved additional associations. Append-only binding events/audit, immutable classified source identity and historical salesperson ownership prevent silent reassignment. Legacy binding snapshots are retained; old-version shared access is unsupported.
- Private planProvisioning/applyProvisioning methods bind explicit member evidence, actor, source snapshots/revisions, 15-minute lifetime and digest. Real-shaped application additionally requires the exact server-approved digest and separate provisioning reference. There is no public provisioning API or automatic account/email migration.
- TenantAuthorization reuses the existing verified internal employee/session resolver. Future provider adapters must return verified internal IDs, not email/OAuth claims alone. Financial authorization rechecks active employee/membership, role/team, latest binding, source, connection and independent capability. Live sources are denied. Default synthetic capabilities are empty.
- Reporting migration 005 adds an immutable store source header. Synthetic financial helpers refuse live/demo sources, foreign headers and existing unbound databases before migration. SQL applies source/tenant/row identity and employee/team scope before materialization and totals across dashboard, invoice/detail/product/PDF/payment/search/export-shaped queries. Reconciliation/sync require administrator authority. No financial HTTP endpoint or live adapter is wired.
- Synthetic workload credentials are digest-only, sync-only, short-lived and revocable, scoped to source and binding revision, and recheck issuing administrator status/membership. No Marketing credential reuse or live worker issuance is available.
- Shared future customer profile access is distinct from financial access. Operational current values and independently verified frozen originals remain separate, with October cutoff/timezone unchanged. Unknown source IDs stay in administrator review and do not generate verified personal credit.

Affected future integration: main's schema-001 Google employees/grants, CRM schema-004 users/memberships/password sessions, cookie and middleware policy and production application routing need a reviewed adapter/migration and combined negative tests. No main merge or provider change is included.


## Prompt #15 Management-compatible operational engine

Consumers: existing reporting-method selector/invoice lines, authenticated Sales API, future separately approved worker/ingest adapters. Lead: Codex for synthetic integration; shared identity/Marketing and sales/accounting reviewers own future live contracts. [Detailed report](SALES_CRM_MANAGEMENT_ENGINE.md)

- shared/management-engine.ts defines the synthetic Operational result, current normalized invoice/line/payment/component view, per-currency current-cost summaries, buckets, counts and coverage. MethodReport adds optional management data; Verified consumers/default behavior remain unchanged.
- SALES_MANAGEMENT_ENGINE_ENABLED defaults false and retains the local/test CRM gate. The server must separately inject a ManagementContext containing a trusted source-bound store and test source factory. Normal server/index.ts creates no such context.
- GET /api/sales-crm/operational and organization-scoped /{id} or /{id}/pdf use current relevant membership/source/capability and SQL employee/team scope. Root query accepts existing calendar/status controls and bounded search/capability fields, not caller organization/employee/role/source authority. PDF is a fixture only.
- GET /api/sales-crm/operational/sync returns administrator-only sanitized status/queue/pause metadata. POST /sync accepts only mode, maxRecords, maxPages and maxRequests under existing password session/CSRF/admin sync capability. POST /pause accepts only paused boolean with the same authority. No public arbitrary-ID enqueue, cost write or live worker issuance is exposed.
- The existing reporting-methods endpoint delegates Operational context reads using the same relevant organization scopes; it does not broaden Verified evidence administration. Existing optional demo comparison can use the same pure Management presentation/cost adapter without source/provider access.
- ReportingSync optional hooks adapt discovery/resolve/apply with renewed lease checks before physical requests; existing callers retain default recognition. Queue acknowledgement and operational write share a transaction/revision. Budget exhaustion leaves pending work; failures retain sanitized retry state.
- Reporting migration 006 adds separate operational current/history, discovery/control/pause-generation, trusted SKU cache, currency-scoped current costs and exceptions. Source header and current operational scope are immutable/trusted; source modified timestamps prevent older observations from reviving newer exclusions. Missing rows retain incomplete coverage, not deletion authority.
- Current source SKU and enriched SKU are separate. Unknown IDs stay in administrator review; no name-based financial permission is granted. Operational reassignment uses stable source ownership/current team; Verified credited IDs/snapshots remain frozen.
- Existing management-profit.ts remains canonical for adapted cost precedence, rounding and weighted margin. Current-cost revaluation changes estimates at read time, never recognition. The richer invoice parser retains optional components independently of line availability.
- Existing Zoho reader gains fixed descending operational discovery/detail methods and optional request guard/retry controls, preserving its endpoint/method allowlist and previous defaults. No new OAuth scopes or connector are added. New engine source factory requires test mode and injected responses; live remains denied.

Future live use must separately review canonical tenant/member/mapping, private migration/storage, narrow import capability/worker, fixed request/refresh/retry scope and shared-main authentication/schema/routing compatibility. Samples/OCR and Management production export are separate approvals.


## November 17, 2026 · Prompt #16 operational import boundary

The user's Prompt #16 authorizes an isolated disabled live path, with no actual provider requests, data import or tenant activation. [Full contract and approval packet](SALES_CRM_OPERATIONAL_IMPORT.md).

- Reuse existing employee identity/binding and Zoho encrypted connection. ManagementInvoiceSync and ReportingSync remain the one invoice/queue implementation.
- Import authority is separate from the hard-disabled ten live financial capabilities. Require live tenant/current approved binding+revision, named active password administrator or its expiring hashed workload, exact canonical private-plan digest/reference/expiry, server capability, canonical outside-Git storage and persistent cumulative GET/detail/refresh budgets.
- Additive identity migration 005 adds plan context to existing workload digests. Reporting 007 adds import counters/context, unique detail budget, current mapping and append-only attribution/event observations. No actual identity/reporting database was migrated.
- Operational recognition is current valid Zoho invoice.date >= 2026-10-01 and <= approved end/current Los Angeles date, is_emailed=true, nonvoid, current finite total. Preserve frozen Verified first-send/original subtotal/line/credit/evidence. No first-send inference from operational emailed status.
- New optional API: /api/sales-crm/operational-import. GET root/approval-packet provide trusted metadata; GET /review-exceptions requires exact current import authority and returns only up to 100 staged IDs/categories/times. POST /dry-run and /reconcile accept strict empty bodies and server-supplied synthetic inputs only. POST /execute requires planId/mode; POST /execute-history requires planId/maxChunks bounded by private plan; POST /pause requires paused. Password auth, relevant administrator and origin/CSRF are enforced; queries/source/tenant/budget overrides are rejected.
- Preview and metadata review are readonly and cannot touch sessions/provider tokens or write reporting data. Synthetic comparison cannot mark a real plan reconciled. No real comparison upload, financial detail or dashboard is exposed.
- Live discovery traverses all provider pages under approved bounds, not first-old-invoice cutoff. Persistent queue/lease/execution fencing, source generation and cumulative quotas support resume. Unobserved rows are flagged, never automatically deleted. Traversal completion alone is insufficient coverage; require independent count/evidence, no stale/order/metadata gaps and reconciliation before use.
- Default-off variables: SALES_OPERATIONAL_IMPORT_PANEL_ENABLED and SALES_ZOHO_LIVE_IMPORT_ENABLED; private SALES_ZOHO_IMPORT_PLAN_PATH, SALES_ZOHO_IMPORT_APPROVED_DIGEST, SALES_ZOHO_IMPORT_APPROVAL_REFERENCE. Actual values remain unset/disabled.
- Existing four READ scopes/GET allowlist unchanged. Existing Accounts refresh POST is separately bounded; this path refuses replacement refresh tokens. No scheduler, actual provisioning, live report, commissions, Samples/OCR, push or deployment is enabled.


## November 17, 2026 · Identity-only maintenance and guarded startup

Prompt #17D adds two local operator commands: db:preflight with explicit --identity/--reporting paths, and db:migrate:identity with an exact private --plan. Neither loads application/OAuth configuration. Preflight reads file headers/metadata only (zero SQLite connections; executionPermitted=false). Query-only Windows resource inspection is unavailable/blocked without PowerShell 7 or native support.

The existing SQLite helper gains optional existing-file/current-schema/expected-version/exclusive-validation settings; default migration order/behavior and SQL remain unchanged. Identity maintenance uses that one framework, accepts only 2→5 or unchanged5, requires current approved plan digest/reference, verified private backup/restore evidence and quiescent ownership, and compares every old identity row inside the exclusive transaction. It cannot open reporting or initialize providers.

Guarded runtime requires explicit existing identity5 and, only when enabled, reporting7 paths; no schema migration or fixture refresh/seed. SALES_REPORTING_ENABLED=false skips reporting completely and adds optional reportingDisabled=true to authenticated SalesCrmWorkspace. React consumes this to show financial unavailability and avoid report fetches. Authenticated financial/report/PDF/evidence/Operational/import routes return 503; login, session, account and role-protected directory keep their existing contracts. No secret/path/schema fields enter the workspace.

New variable names: SALES_DATABASE_STARTUP_MODE, SALES_IDENTITY_DATABASE_PATH, SALES_REPORTING_DATABASE_PATH, SALES_REPORTING_ENABLED, SALES_IDENTITY_MAINTENANCE_ENABLED, SALES_IDENTITY_MAINTENANCE_APPROVED_DIGEST, SALES_IDENTITY_MAINTENANCE_APPROVAL_REFERENCE. Legacy automatic demo startup remains supported. Actual configuration is not changed. [Procedure, compatibility and evidence](SALES_CRM_MIGRATION_ISOLATION.md).


## November 18, 2026 · Controlled company setup handoff

The continuous execution task adds the optional [company setup adapter](SALES_CRM_CONTROLLED_COMPANY_SETUP.md) around existing canonical provisioning/binding methods. Private verified-email and real checkpoint-B approval records are operator inputs, never inferred from UI selections or dummy labels. Existing password/session/CSRF and actor/tenant revision checks remain authoritative.

Optional authenticated workspace companySetupEnabled exposes the Settings card only to the exact verified home administrator. New GET company metadata and POST prepare/provision/bind/select live under /api/sales-crm/auth/admin/company-setup. Strict shapes reject scope/role/approval overrides. Provisions only the same existing user's additional membership, revokes sessions, requires re-login, then binds the fixed existing read-only connector. No real operation is caused by enabling the adapter alone.

New controlled startup requires explicit existing identity5 and reporting disabled; provider/import/live financial operations remain blocked. The extra organization cookie is untrusted context checked against active memberships, currently for company settings only; it does not authenticate or enable any financial view. Logout clears it. Default automatic/guarded modes and all SQL migrations are unchanged.


## November 18, 2026 · Controlled initial import

Optional controlled-import envelope validates the existing private plan/digest/operator/source/B references before provider initialization. C is limited to the actual current Los Angeles window,40 GET attempts,10 unique details,2 Accounts refresh attempts, one cumulative chunk/list page,10 records/chunk, no transport retries/rescan. No financial capability is added. Existing append-only import events enforce chunk starts persistently and transactionally; failed starts consume approval. Generic ImportReadiness optionally adds chunkBudget used/maximum; existing UI hides exhausted execution. Existing authenticated/CSRF import routes can work while financial reports remain503. Controlled backend does not expose alternate provider/OAuth/sample management routes. [Contract](SALES_CRM_CONTROLLED_FIRST_IMPORT.md).

## November19,2026 · integrated synthetic CRM workflows

Optional SalesCrmWorkspace.demoWorkspaceEnabled selects the usable demo UI. Explicit controlled SALES_CRM_DEMO_MODE and optional SALES_CRM_DEMO_ROOT use the existing SQLite/reporting framework in an isolated marked .sales-crm-demo/workspace.sqlite; no canonical SQL migration/version changes. Existing reporting fixtures optionally preserve demo salesperson associations across startup.

Authenticated /api/sales-crm/demo exposes trusted home metadata, date/status/search reports, scoped contact/invoice/PDF details, lead/contact writes, note edits, follow-ups/completion, conversion and demo goal. Strict shapes/CSRF, current password identity, demo-org source marker and no tenant/source/role overrides. Mutations revalidate session after body read. New shared contracts cover contacts, notes, tasks, activity and existing OperationalInvoiceView projections; existing date/line/PDF UI and Management pure calculations remain consumers. [API behavior and run configuration](SALES_CRM_USABILITY.md).


## November 19, 2026 · bounded historical continuation

The existing controlled-import envelope now distinguishes unchanged C from separately approved D. D requires its own exact current plan plus matching private initial validation and a hash-verified consistent backup. It reuses the existing import engine, queue and cumulative audit, with no SQL migration or provider endpoint expansion. Optional ImportReadiness.executionBatchLimit is bounded by both the invocation plan and remaining cumulative chunks; the Settings control calls the existing authenticated/CSRF execute-history route. Financial routes and all ten live capabilities remain disabled. [Exact runtime contract](SALES_CRM_LIVE_ACTIVATION.md).


## November 19, 2026 · filtered discovery handoff correction

ReportingSyncHooks.filteredPageVerified is an internal trusted-adapter proof, default absent. Management supplies it only for an approved live all-page source whose validated upstream page was nonempty and became empty after range filtering. The queue can advance that page without enqueuing or fetching out-of-range details. Genuine empty upstream pages claiming more data remain rejected by the reader and default queue behavior. Pagination budgets, cutoff, independent coverage evidence, snapshots and authorization are unchanged.


## November 19, 2026 · separately approved live workspace

Optional SALES_LIVE_CRM_APPROVAL_PATH loads a strict private E envelope, exact plan digest, source/operator/binding revision, D readiness and hash-verified backup. Default absent denies all live capabilities. Approval is mandatory and expires within 24 hours; no nullable or non-expiring access. Existing controlled account runtime keeps general reporting/provider/import flags off. Reuse DemoCrm/DemoWorkspace with source/API props, existing Management query/calculations and a fixed authenticated /api/sales-crm/live namespace. Source selection is a membership-checked cookie preference, not authority; no tenant/role/source overrides. Separate stores/markers prevent sample/live mixing.

The existing identity constructor optionally accepts a branded live policy; no SQL, password/session algorithm or identity migration changes. Only dashboard/invoices/detail/products/search can be named. Product details are stored invoice lines, not item fetches. Current password membership, binding revision, approved role/capability/window and verified self/team salesperson IDs are checked per operation. Missing non-admin mapping denies access. Local CRM annotation/customer-cache tables are created only after E; source snapshots/Verified history stay unchanged. No fictional live goal or sample records. Goal can be unconfigured; unknown costs/profit remain null. Existing immutable reporting routes remain closed.

Company context/select metadata extends the existing organization cookie and password/CSRF flow; changing source reloads the UI. Expiry removes the live screen and backend rejects later operations. Exact-date/current-total Operational Sales, currency-separated MTD/open/closed/trend and source salesperson groups reuse canonical projections. Coverage is explicitly independent of completed pagination. Local notes/leads/follow-ups/activity persist in the approved source database; Zoho profile fields are readonly.

Optional customer enrichment is a named-administrator CSRF action, not startup behavior. Only a frozen private cohort of already-observed contact IDs is read through the existing connector/reader, GET /contacts/{id}. Persistent existing import events cap distinct profiles, physical GETs and refreshes; retry ceiling is fixed at one. Successful caching is idempotent, retains local notes/ownership/activity, and stores only documented selected profile fields. No Contact list, invoice/item/history/PDF/payment call, source write, global provider route or additional scope is added. [Review contract](SALES_CRM_LIVE_ACTIVATION.md).
