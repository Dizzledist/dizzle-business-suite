# Management-compatible operational invoice engine

Prompt #15 · Implementation and readiness report · November 17, 2026 (America/Los_Angeles)

Implementation began November 16 and completed with synthetic verification. No real financial data, employee migration, live binding, provider request, production database change, push, merge or deployment is authorized by this checkpoint.

## 1. Feature branch and commit

Branch: feature/sales-crm-management-engine. Stable local checkpoint subject: "Integrate Management-compatible operational invoice engine". The exact resulting commit is recorded in the delivered report after commit creation. This work uses a new managed worktree; no prior branch was overwritten.

Publication is not authorized. Main and deployed applications remain unchanged. The existing administrator, encrypted Zoho grant/private configuration and other worktrees were not used as test stores. The older three unfinished validation drafts remain untouched.

## 2. Exact starting commit and preflight

Base: 85ff112af9db0886ac1fc1cfb0c05248745a61c6, the clean Prompt #14 checkpoint. Verified ancestry includes historical checkpoint 35f01d28d0a8c2a27165dc7c0db2df09cc542e1a and runtime c3bb401, together with previous dashboard/date filters, OAuth, password/directory/permissions, invoice lines/PDFs, reconciliation, evidence and Management adaptations.

Current primary remote refs were fetched without merging; main remains 928a45c488389dd89e5142aa81f6527096ae73d6. A newly observed Shopify feature ref was not integrated.

Management local HEAD, remote HEAD and remote main all matched f8da43c294545cd3f04bcc063fc9c84ad64223c3. Reference source was read and executed in a synthetic VM; its checkout was never modified. The Prompt #14 shared-auth deployment blockers remain unresolved and were not bypassed.

## 3. Management source reused or adapted

Pinned source: [Management tree at f8da43c](https://github.com/Dizzledist/dizzle-management/tree/f8da43c294545cd3f04bcc063fc9c84ad64223c3).

| Source | Actual behavior and reuse |
|---|---|
| lib/zoho.ts | Accounts refresh plus fixed organization Inventory GET/PDF transport. Reuse the stronger existing Suite connector instead of copying its credential/cache implementation. |
| lib/sync.ts | Descending date discovery, cutoff, eligibility, unchanged-row checks, detail/line parsing, SKU fallback, upserts and partial work. Adapted into the existing Suite durable queue. |
| lib/sync-policy.ts | October 1 boundary, Los Angeles reporting date, date eligibility. Fixed UTC-8 cron scheduling was reviewed but not enabled. |
| lib/invoice-sales.ts | Current final-total selection and finite-value validation, ported directly. |
| lib/invoice-filters.ts | Paid = Closed, other nonempty statuses = Open, missing = Unknown; reused by operational views. |
| lib/costs.ts | Line override → item ID → SKU → eligible normalized name; unknown-cost propagation; invoice-level rounding. Reuses the existing Suite adaptation. |
| lib/product-match.ts | Trim/lowercase/collapse-space key for name, description and unit, already ported. |
| lib/cost-csv.ts | Header aliases, non-negative costs, duplicate/item/line validation reviewed. No public CSV importer copied or enabled. |
| lib/db.ts | Current invoice mirror, sync metadata and dashboard projection reviewed. New tables extend the existing Suite reporting store. |
| app/ui.tsx | Costed-only profit denominator, weighted margin, currency/status/date filters and current-cost labels, independently evaluated in reference capture. |
| app/api/sync/route.ts | Origin-only manual sync reviewed; not copied as authority. Suite uses password membership, CSRF and capabilities. |
| app/api/cron/route.ts | Bearer cron/window/daily completion and Samples chaining reviewed; no scheduler or Samples chaining added. |
| app/api/costs/route.ts | Cost-match verification, scoped identity keys and historical current-cost recalculation reviewed. No unauthenticated cost write or automatic live invoice enrichment copied. |
| app/api/invoices/[id]/route.ts | Server-side PDF read pattern reviewed. Its numeric ID check alone does not authorize an employee or invoice. |
| lib/ocr.ts | Azure prebuilt invoice analyze/poll pattern and same-origin operation check reviewed; OCR remains disconnected. |
| lib/samples.ts and lib/sample-parser.ts | Monthly sample extraction, description quantities, cost rules and separate sample store reviewed. Samples integration remains deferred. |

Reference flow: manual/cron entry → sync lease → descending summaries → eligible detail → SKU resolution → current catalog costs → PostgreSQL current upsert → dashboard filters/weighted margin. Optional PDF/OCR is ancillary; it does not prove original emailed values or dates.

Reference limitations retained as findings: manual/cost routes use origin checks without employee authorization, PDF access has no employee/tenant scope, IDs and cost catalogs assume one source organization, current rows can be deleted and historical costs recalculated, resumption scans from page one, and source snapshots do not establish first-successful-email/original-revision evidence. None of those limitations are imported as Suite security policy.

## 4. Existing Business Suite code reused

- server/sales-crm/reporting/management-profit.ts remains the single adapted cost/profit calculation implementation.
- shared/management-invoice-line.ts preserves Management display-name fallback.
- server/sales-crm/zoho/reader.ts and invoice.ts retain the existing GET allowlist, region/organization validation, OAuth token abstraction, schema validation and rich line normalization.
- reporting/sync.ts supplies the existing durable queue, revisions, bounded work, exponential retry state, leases and checkpoints.
- Existing reporting database/migrations, exact monetary/date utilities and source header are extended.
- Prompt #14 tenant authorization supplies active employee/membership, role/team/source ownership, binding revision, worker and capability enforcement.
- Existing password sessions, CSRF, request handling, calendar filters, Operational/Verified selector and invoice-line component are reused.
- Existing Verified snapshot, evidence, original credit, PDF delivery, Management 414/300 comparison and warehouse implementations are preserved.

No independent CRM, identity store, OAuth client, database service or reporting calculation engine was introduced.

## 5. New or modified files

| Area | Files |
|---|---|
| Source contracts/config | shared/management-engine.ts; shared/historical-evidence.ts; .env.example |
| Operational adapter | server/sales-crm/reporting/management-operational.ts; management-store.ts; management-sync.ts; management-routes.ts |
| Existing integration | server/sales-crm/reporting/sync.ts; authorized-source.ts; database.ts; methods.ts |
| Existing reader/normalizer | server/sales-crm/zoho/reader.ts; invoice.ts |
| Existing API/session middleware | server/api.ts; server/sales-crm/auth/routes.ts |
| Additive schema | server/sales-crm/reporting/migrations/006-management-operational.sql |
| Existing UI | src/sales-crm/Reporting.tsx; HistoricalReportingModes.tsx |
| Independent reference | scripts/capture-management-engine.mjs; tests/fixtures/management-engine-input.json; management-engine-reference.json |
| Test setup and suites | tests/fixtures/management-engine.ts; tests/management-engine-parity.test.ts; management-engine-sync.test.ts; management-engine-api.test.ts; tests/reporting-database.test.ts; tests/browser/password-server.ts; password-auth.spec.ts |
| Coordination/report | docs/SALES_CRM_MANAGEMENT_ENGINE.md; PROJECT_STATUS.md; CONTRACTS.md; PERMISSIONS.md; DECISIONS.md; HANDOFF.md |

Dependencies and package-lock are unchanged. No credential, grant, real administrator, Marketing or Management source file changed.

## 6. Operational invoice synchronization

ManagementInvoiceSync adapts the existing ReportingSync queue using optional guarded discovery/resolve/apply hooks. Existing consumers keep the original behavior and recognition path.

1. Resolve an active employee session or separately authorized synthetic workload; verify relevant membership, administrator sync authority, current approved synthetic binding, independent capability and immutable source header.
2. Discover invoice summaries ordered by date descending using the existing reader. Validate the entire page and ordering across resumed pages before trusting a cutoff. Stop discovery below October 1; skip/hide explicit void, unemailed or future summaries.
3. Persist discovery metadata and queued IDs atomically with the next-page checkpoint. Each invocation is explicitly bounded: 1–100 records, 1–5 pages and 1–500 physical GET attempts. Current queue discovery page size is 20; Management uses 200.
4. Skip detail reads when status/date/total/modified metadata and an existing structured snapshot agree. Trusted changed-ID hints force detail reads. A resend can update observed metadata without creating another invoice.
5. Retrieve/normalize current detail; retain source customer/salesperson IDs and source modification time. Reject mismatched source/resource IDs and invalid/non-finite final totals.
6. Resolve SKUs, then upsert the separate operational current snapshot. Acknowledge only the matching queue revision in the same transaction. Duplicate events do not duplicate records or unchanged history.
7. Retain sanitized failures, attempts and exponential retry timestamps. Three queue attempts are retained before an explicit retry/reset; transport retries, when explicitly injected, count against the physical request budget. The synthetic adapter defaults to zero transport retries, while the existing general reader default remains unchanged.
8. Renew/check the existing lease before each physical GET, including long SKU sequences. Recheck identity, membership, binding and pause execution revision before calls and writes. A late worker cannot commit after losing a lease or after pause/resume.
9. Complete checkpoints only after discovery and pending work finish. Preserve last successful synchronization on failure. Previously seen rows absent from a later scan remain observations with incomplete coverage; absence is not deletion authority.
10. Pause clears the owned execution lease and advances an execution fence. Resume requires current administrator capability; the old in-flight run stays fenced. There is no timer, cron or scheduler.

The only source factory in this milestone requires explicit NODE_ENV=test, accepts injected synthetic responses and supplies no real credentials/native fetch. A runtime WeakSet rejects an unrecognized reader. The normal server does not create an operational source context. No live execution path is enabled.

## 7. Eligibility and status parity

Operational Sales includes invoice dates from 2026-10-01 through the current America/Los_Angeles reporting date, is_emailed=true, and status other than void. It uses invoice date and current final total, including returned shipping, tax, discount and adjustment components.

First-email evidence, creation/modification time and original subtotal do not select operational revenue. Finite final-total validation matches lib/invoice-sales.ts. Source modified time controls freshness/upserts, not the sales date.

| Status | Management-compatible bucket after eligibility |
|---|---|
| paid, including normalized case | Closed |
| sent, overdue, partially_paid | Open |
| Any other nonempty status, including emailed draft/cancelled | Open |
| Missing/empty | Unknown; included in All, excluded from Open/Closed |
| void | Ineligible before buckets |

The broad classifier does not establish actual collections, outstanding balances or commissions. Current balance, payment_made, credits and write-off values remain separate fields. A partial invoice can be Open with a balance below its total.

## 8. Structured lines and SKU resolution

The existing richer parser retains invoice/customer/salesperson IDs and names, current currency/subtotal/total/balance/payment fields, source date/modified time, line/item IDs, SKU/name/description, decimal quantities/unit, unit price, discounts, line amount and tax/category fields.

Available invoice components are retained independently of whether line details are returned. Missing or invalid lines produce unknown cost/profit, never fabricated zero cost. Original normalized source lines remain in the snapshot; resolved lines are stored separately.

Resolution order is direct invoice-line SKU, then trusted source item-ID/SKU mapping, then existing reader GET /items/{id} under the same bounded run. Successful item lookups are source-scoped and cached; missing SKUs remain null/unverified. No live item read occurred.

## 9. Cost, profit and margin parity

The existing management-profit.ts implementation is reused:

1. Exact invoice-number/line-ID override.
2. Stable Zoho item ID.
3. SKU.
4. Normalized name/description/unit only when item ID and SKU are absent.

Unknown required cost makes invoice cost, profit and margin unknown. A verified zero cost is valid. Costs are quantity × matched unit cost, rounded once per invoice as Management does.

Profit = current final invoice total − matched product cost.
Invoice margin = profit / current final total × 100, or 0 for a zero total.
Weighted margin = summed profit of costed invoices / summed sales of costed invoices × 100.

Missing-cost invoices still contribute to sales and counts but not calculated profit or its denominator. Currencies and catalogs are separate; no exchange rate or conversion is introduced. Native numeric cost/profit arithmetic is retained for source parity; exact decimal strings/integer units remain available for revenue/date totals. Production precision limits still need review before activation.

The synthetic catalog service requires administrator reconciliation capability, a trusted source, verification reference and optimistic catalog revision. It rejects duplicate/stale cost identities and conflicting trusted item-SKU associations. It is not a public CSV upload API. Catalog changes revalue current operational estimates at read time; invoice and Verified history is not rewritten.

## 10. Database schema changes

Additive, idempotent reporting migration 006 adds:

| Table | Purpose |
|---|---|
| reporting_operational_invoices | Tenant/source invoice ID, raw normalized snapshot, resolved lines, active/excluded state, source revision/time, digest/revision, first/last observation and scan generation |
| reporting_operational_history | Append-only observed current/excluded revisions and snapshots |
| reporting_operational_discovery | Trusted summary metadata and forced-detail hints |
| reporting_operational_control | Pause/execution fence, scan generation/timestamps, catalog revision and last page date |
| reporting_operational_item_skus | Source-scoped verified item-ID/SKU cache |
| reporting_operational_costs | Currency-specific line/item/SKU/name matches and verification references |
| reporting_operational_exceptions | Sanitized missing-line/SKU/stale-source review categories |

The existing queue/checkpoint tables and immutable source header are reused. One immutable store source binds internal tenant to external organization and logical connection, so tenant/invoice keys cannot mix provider organizations. A new source needs a distinct approved store; the current factory refuses live/demo/reclassified files.

No identity migration was added. No recognized invoice, original line snapshot, first-email evidence, credited employee, evidence-review row or real database was migrated or deleted. Migration reapplication and reopening were tested on disposable reporting files.

## 11. Verified Sales preservation

Operational upserts/exclusions never call recognized upsertInvoice and never delete recognized/evidence records. A void/unemailed current invoice becomes operationally inactive, preserving prior observed history and any separate Verified evidence.

Tests compare all recognized invoice rows, original/current normalized lines, original snapshot fields and evidence-review rows before and after operational edits, resends, representative reassignment, voids and catalog revaluation. They remain byte-for-byte equivalent.

Verified Sales still requires independently verified first successful email, original subtotal/revision and frozen historical salesperson credit. Current operational observations cannot promote a recognized sale or alter official commissions. Updating Verified settlement/evidence is a distinct reviewed workflow; the operational engine does not silently refresh that store.

## 12. Employee and tenant security

All operational financial SQL checks immutable source kind/tenant/external organization/connection, row and embedded invoice identity, active record and server-owned salesperson/team scope before materialization, totals, details, lines, payment fields, search, export-shaped results or fixture PDF selection.

Administrators see authorized company records; managers see current authorized team/own credit; representatives see their stable source-salesperson IDs. Reassignment changes current operational visibility, while Verified credit remains frozen. Unmapped IDs remain administrator review items, never assigned by name. Exception counts are scoped to the same authorized rows.

Authenticated optional routes, only with an injected server context and the new feature flag:

- GET /api/sales-crm/operational: date/status/search and allowed scoped query capabilities.
- GET /api/sales-crm/operational/{id}: scoped current detail and payment/line fields.
- GET /api/sales-crm/operational/{id}/pdf: authorized synthetic fixture only.
- GET /api/sales-crm/operational/sync: administrator-only sanitized progress/pause/queue metadata.
- POST /api/sales-crm/operational/sync: current password administrator, CSRF, approved source/capability and strict per-run limits.
- POST /api/sales-crm/operational/pause: same administrator/CSRF protections.
- Existing reporting-methods endpoint delegates Operational selection to this context with relevant tenant/role scope; existing Verified behavior is retained.

Browser organization, employee, role, source-switching and live-activation fields are rejected. Unknown fixture identities, missing/revoked/expired sessions and disabled memberships confer no access. Tokens, password hashes, secrets and unrestricted source responses are not returned. No public arbitrary-ID enqueue, cost-write or background credential issuance route was added.

All ten live capabilities remain hard-disabled. A Zoho grant or approved binding alone cannot enable live import/reporting. Synthetic workload credentials remain sync-only, bounded, revocable and tied to the current binding revision/issuing administrator.

Scoped review covered all 34 changed files: no private-artifact or secret-pattern findings and no matches against four private credential/key values compared in memory. No values were printed. Documentation links and whitespace checks passed. This is a scoped change review, not a new whole-history/external security audit.

## 13. Regression verification

Final TypeScript and production build passed. All 458 Vitest tests across 22 files passed, including 92 checks above the 366-test baseline. No final unresolved failures.

Chromium: 4 disabled + 9 fixture + 7 session + 8 password + 10 historical + 12 tenant review + 12 operational engine = 62 checks passed across seven modes. These totals include repeated regression scenarios across modes. The operational mode was rerun after source/lease hardening. The final isolated finite-total validation was additionally covered by the full unit/integration suite.

Coverage includes login/administrator persistence on synthetic stores, directory, sessions/CSRF, role/team/tenant scope, SKU and cost precedence, reader budgets/rate limits, retries/checkpoints, pause/lease/concurrency, stale revisions, exact totals, date filters, PDFs/line components, original snapshots/evidence, reconciliation, existing Zoho mocks, Management comparison and warehouse behavior.

Early development checks found and resolved whole-page ordering, strict calendar-field projection and a browser locator selecting a row outside its first 20 results. The original source calculation and security requirements were retained.

No lint command exists. Live Zoho/Accounts, Management production SQL, Azure, real account login/migration and combined main/Marketing deployment were not tested or executed. Synthetic results do not establish production readiness or live historical evidence.

## 14. Independent Management comparison

scripts/capture-management-engine.mjs executes pinned Management sync, invoice-total/date/status/cost/product-match functions and the actual dashboard reduction code in an isolated VM with fake SQL/provider dependencies. The reviewed functions ran with fake dependencies and no real network, credential, database or OCR access. Expected outputs contain the exact source revision, SHA-256 source/input digests and synthetic observations.

Reproduce after supplying the pinned local reference checkout:

    node scripts/capture-management-engine.mjs <pinned-reference-checkout>

The committed expected JSON is compared with Business Suite's distinct reader, durable sync, source store and scoped reports. The suite does not call a Suite function to create its expected result.

Twenty-eight invoice scenarios cover all requested cases: paid, sent, overdue, partial, void, never emailed, pre-cutoff, edited, resent, shipping/tax, discount, missing SKU, item ID, unknown cost, exact line override, multiple products, ordinary sample lines, multiple currencies, reassignment and duplicate events. Extra cases cover unknown status, unusual emailed drafts/cancellations, verified zero costs, future dates, normalized-name fallback, zero quantity and unresolved SKU.

Three phases compare initial import, edits/resend/reassignment/void and current-catalog revaluation. Forty-eight parity checks compare eligible IDs, counts/Open/Closed/Unknown, lines/quantities, sales, costs/profit/weighted margins, invoice-date buckets, component values, final-total validation and Verified preservation.

The earlier independent synthetic comparison remains passing: Management Operational 4 invoices / USD 414; Verified Sales 3 / USD 300. These are intentionally different definitions.

## 15. Missing or intentionally disabled functionality

No real tenant provisioning/membership application, real binding activation, live source context, live-capability issuer, live storage factory/ingest adapter, production catalog or controlled live runner is enabled. No scheduler, full import, Azure OCR, Samples subsystem, Customers/Leads, commissions or production migration is added.

The normal application does not automatically construct the optional synthetic engine context. Existing optional demo reporting can display current-cost estimates when enabled, with unknown costs until a trusted catalog exists. The test server alone provisions disposable synthetic context/accounts.

No new CSV upload UI/route, official collection/outstanding computation or exported download service is included. Payment fields and scoped export-shaped query results are available; source-specific PDF retrieval and any real archive remain separately gated. Source pages can shift during a real long scan; current ordering/stale controls detect some inconsistencies, but complete future reconciliation requires an approved overlap/restart/export strategy.

Main's shared Google/schema/cookie/API/production-routing compatibility issues remain deployment blockers. CRM passwords and Marketing authentication were not changed.

### PDF and OCR compatibility

The reference PDF request uses a server-held OAuth token and Accept: application/pdf against the selected invoice endpoint. A later Suite adapter can reuse that retrieval shape only after the current employee, tenant, binding, PDF capability and organization-scoped invoice query authorize it. The existing reader is JSON-oriented; no live PDF method was enabled here.

Reuse Suite's sendInvoicePdf validation/delivery: successful PDF media type, actual streamed size at most 5 MB, %PDF header and EOF, private/no-store, nosniff and same-origin framing/resource policy. Do not expose provider tokens, arbitrary source URLs or numeric-ID-only proxy routes. The synthetic PDF is a viewer fixture, not the operational invoice's original revision or send evidence.

The reviewed Azure adapter posts a PDF to prebuilt-invoice, accepts an operation-location only on the configured endpoint origin, and polls with a bounded count. A later port needs explicit approval for external document disclosure/retention, backend-only credentials, size/time/request limits and caller-scoped result storage. Prefer the existing structured Zoho lines; OCR findings cannot silently overwrite them or establish original emailed values, timestamps or historical credit. No Azure key, OCR call/result store or Samples extraction was connected or tested live.

## 16. Intentional differences from Management

- Authenticated membership/capability/CSRF/source checks replace origin-only administration and numeric-ID-only PDF access.
- A current-only table plus immutable observation history/exclusion replaces destructive operational deletion, without touching Verified accounting.
- The existing durable queue resumes page/work checkpoints and supports explicit changed-ID hints; discovery uses bounded pages of 20 instead of 200.
- Physical request budgets, lease renewal/fencing, pause, sanitized retries and stale/absent-source coverage safeguards are explicit.
- Known item-SKU cache and raw normalized source lines are retained separately from enriched current lines.
- Cost catalogs are tenant/currency scoped; conflicting source associations and invalid catalog data are rejected.
- Unknown/missing source status is preserved; parser casing/whitespace normalization remains consistent with Suite's existing richer parser.
- Available components survive absent line details, while cost/profit remain unknown. Missing or malformed detail is not fabricated.
- Source observations do not verify first-send/original values; both live reporting modes and commissions stay off.
- No cron, OCR or Samples chaining is copied. Regular sample-named product lines still participate in ordinary invoice cost calculations.

These are documented security, reliability and data-preservation choices. For equivalent valid input and selected reporting basis, the independent comparisons match Management's operational calculations.

## 17. Live-import prerequisites for Prompt #16

This task does not approve the next import. Required sequence:

1. Approve a canonical non-demo internal company tenant, explicit existing employee memberships, role/team/status/email evidence and stable salesperson mappings. Preserve the administrator ID/password/home membership using the reviewed additional-membership plan.
2. Review/back up/rehearse the private CRM identity upgrade and real provisioning invocation. Approve the exact expiring provisioning plan digest/reference separately; do not point main's incompatible shared identity loader at the CRM file.
3. Approve the real internal-to-external association for organization 821729823 and existing logical connection using relevant administrator, CSRF/reference/revision. Approval must still leave reporting off.
4. Approve a new private absolute live staging location outside the checkout, distinct from demo/synthetic/administrator stores, plus permissions, retention/backups and additive migration. No real import location was selected or created here.
5. Implement/review a narrow live ingest adapter and import-only worker authorization around the existing encrypted Zoho grant/reader. Current synthetic-only and hard-false gates must be explicitly reviewed rather than bypassed with UI/environment selectors. Recheck identity/source/binding before credential access, every physical attempt and commit. Do not introduce another connector or broader OAuth scope.
6. Establish independently known source invoice counts/coverage from an approved Zoho UI report or authorized Management export. The real count and necessary pages are unknown; no discovery was performed.
7. Approve exact endpoints, records/date window, maximum attempts, retries, pagination, refresh budget and operator stop criteria. Earlier diagnostic approvals are exhausted.

Required Inventory operations for a later approved runner: GET /organizations for source verification, bounded descending GET /invoices pages, GET /invoices/{id} for selected/new/changed detail, and GET /items/{id} only for unresolved stable item IDs. These fit the existing four READ scopes. Invoice comments/payments/PDFs are not required for current operational totals and need separate request approval if included. Accounts refresh is a separate budgeted OAuth operation.

Request estimate: L list pages + D required invoice details + U unresolved item lookups + explicitly budgeted retries, plus an organization verification GET if approved. L depends on independently known scanned summary count and approved page size (currently 20). D is new/changed/forced-detail invoices; U is unique unresolved item IDs with successful cache reuse. No credible production number can be supplied before count/coverage approval. Do not convert the synthetic scenario count into a production estimate.

Import strategy: bounded staging batches, source-scoped idempotent upserts, separate operational current/history, durable queue checkpoints, no automatic pagination beyond each approved limit and no automatic historical import on startup. Reconcile the same invoice-date window, currencies, status buckets, exact ID set/current totals and missing-cost counts against a timestamped Management snapshot; explain differences before advancing coverage.

On errors/interruption, retain committed safe observations and queued failures, keep last successful sync and label coverage incomplete. Resume the saved queue/page only after current authorization and renewed budget; explicitly reset/retry exhausted jobs. If a source page moves, overlaps or becomes stale, pause, recheck known IDs and perform an approved overlap/restart or snapshot reconciliation. Absence alone does not authorize deletion. Pause, binding revocation, membership disablement, worker revocation/expiry and feature/context removal must all stop future work.

Keep dashboards/documents/export access, commissions, profit activation and Verified promotion off during bounded live staging unless separately reviewed/approved. Current-cost estimates are not historical accounting profit.

## 18. Authorized read-only Management export assessment

An approved offline/read-only snapshot could reduce duplicate discovery, current-line and item/catalog reads, and provide an independent reconciliation target. Nothing connected to production SQL in this task.

The reviewed Management invoices table includes ID/number/customer name/date/currency/current sales/cost/modified/status/basis, resolved lines and rep display name. It lacks the trusted external organization in each row, stable customer/salesperson IDs, full payment/balance/components and immutable first-send/original evidence needed by Suite. A display-name rep match cannot grant employee financial access.

A useful future export would include an independently attested provider organization, export timestamp/revision/digest, last-full-sync and coverage state, current invoice basis/rows, original source references and explicitly currency-scoped cost tables. Use a database read-only role or operator-delivered private file; never invoke Management init/costTables/sync for export, since they can write schema/data and call providers.

Export use needs separate approval for exact tables/fields/window, recipients/storage/retention and tenant mapping. Its freshness/completeness/cost currency must be verified. Missing stable IDs/components may still require bounded invoice details, so an export may not eliminate those GETs. It is neither original emailed evidence nor proof of Verified Sales. A guarded export validation/import adapter is not implemented here.

## 19. Recommended next milestone

Prompt #16 should first complete the actual tenant/member/mapping/storage approvals, then implement and mock-test one private bounded live staging adapter using the existing read-only Zoho connector and the new engine. Approve a small first batch, reconcile it with independently known source/Management totals and inspect unknown mappings/costs before increasing the budget.

Do not activate full synchronization, either live dashboard mode, original financial recognition, commissions, Samples or OCR as a consequence of the first staged records. Shared main deployment still needs joint authentication/schema/routing review and combined regression tests.

Configuration added: SALES_MANAGEMENT_ENGINE_ENABLED=false, with existing SALES_CRM_ENABLED, password/auth, historical-method, tenant policy and connector settings reused. No new secret variables or actual values are introduced.

Prompt #16 has not begun.
