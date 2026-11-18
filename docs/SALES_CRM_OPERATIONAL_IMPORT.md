# Operational Sales import readiness

Prompt #16 · November 17, 2026 · America/Los_Angeles

The existing Management-compatible engine is wired to the existing Zoho connection behind a separate, disabled import permission. Mocked execution, durable recovery, a zero-write synthetic preview, administrator preflight and independent-reference reconciliation are implemented. No live connection, import or reporting activation was performed.

## 1. Starting branch and commit

Started from the clean local feature/sales-crm-management-engine at 3fc0fcef3e9e0e6c5c039a42ef470a8748abced8. Its required ancestors include Management engine 0c7a83d, tenant authorization 85ff112, historical evidence 35f01d2/c3bb401, reconciliation 844e779, Management parity a81ddae, invoice details 42006fb, password authentication a0455ed, reporting 03e0fed and OAuth 8769fec.

Baseline verification passed all 458 Vitest tests before implementation. Reviewed the engine, original recognition/evidence, queue, authorization, cost/status/date semantics and prior report. The prior engine's transport/source factory and scoped financial views were synthetic-only. This task adds the narrow approved live staging boundary; it does not enable those financial views.

Current primary GitHub references were fetched without merging. Main remains 928a45c488389dd89e5142aa81f6527096ae73d6. The Management engine branch is absent from the fetched remote refs. Three checkpoint commits, 85ff112, 0c7a83d and 3fc0fce, remain unpublished. Their trees were scanned across 179 distinct historical file versions for credential patterns, actual private-config matches and private artifacts; none were found.

Assessment: the tested 3fc0fce feature checkpoint is suitable for a normal feature-branch publication review after separate approval and a fresh remote check. This is not approval to merge or deploy. Prior main identity/schema/cookie/routing conflicts remain unresolved. No push, PR, merge, rebase or deployment occurred.

## 2. New branch and commit

New managed worktree: sales-crm-operational-import/zoho-readonly-integration. Branch: feature/sales-crm-operational-import. Exact base: 3fc0fcef3e9e0e6c5c039a42ef470a8748abced8.

The resulting local commit is recorded in the delivered report after commit creation. Stable commit subject: "Prepare gated Zoho operational imports and reconciliation".

Existing worktrees, the earlier three validation drafts and the Management reference checkout were preserved. Management remains clean at f8da43c294545cd3f04bcc063fc9c84ad64223c3. No actual private authentication database or encrypted OAuth grant was used as a test store.

## 3. Existing components reused

| Component | Reuse |
|---|---|
| zoho/connection.ts and reader.ts | Existing regional configuration, encrypted refresh-token store, in-memory access token, exclusive connection lock, validation and GET allowlist |
| reporting/management-sync.ts | Same ManagementInvoiceSync; extends its source boundary, not a second invoice synchronizer |
| reporting/sync.ts | Existing durable queue, leases, backoff, idempotency, revisions and checkpoint state |
| reporting/management-store.ts | Existing current operational mirror, append-only current revisions, exclusions, SKU cache and cost catalog |
| management-operational.ts / management-profit.ts | Current-total/date/status parsing, existing cost precedence, profit and weighted margin |
| auth/store.ts and tenant-authorization.ts | Existing employee IDs, password sessions, memberships, binding revisions, stable source-owner mapping and workload digests |
| Existing reporting database | Same versioned reporting architecture with immutable Verified records and source header |
| SalesCrm.tsx / Settings | Optional administrator preflight within the existing CRM; original dashboard, directory and Account Settings remain |

The common source-bound reporting opener was extracted into source-store.ts; the synthetic opener retains its original rejection of live sources. The new live factory requires import authorization before opening or creating any reporting file.

## 4. Live-reader integration prepared

OperationalImportService → approved live source → existing ManagementInvoiceSync → existing ReportingSync → existing connection.withOperationalReader → existing Zoho Inventory reader.

No second OAuth app, independent credential/client configuration, token copy or raw frontend token exists. The new boundary adds authorization checks before access-token use, request guards, persistent quotas and independently charged Accounts refreshes to the existing reader. Legacy connector defaults remain unchanged.

Inventory requests are restricted to GET /organizations, the fixed descending invoice listing, GET /invoices/{id} and GET /items/{id} for unresolved SKU lookup. The adapter rejects any other data path. The underlying endpoint/method allowlist also remains enforced.

Accounts POST /oauth/v2/token is permitted only for the existing refresh workflow and separately budgeted. An unexpected replacement refresh token stops this operational path with credential-review instead of saving the replacement. The task never exercised the real grant or changed credentials.

Existing scopes remain exactly:

- ZohoInventory.invoices.READ
- ZohoInventory.contacts.READ
- ZohoInventory.items.READ
- ZohoInventory.settings.READ

No additional scopes, Inventory writes, email sends, comments/history reads, payment reads or PDF downloads are part of this operational import.

## 5. Database migrations and storage

Identity migration 005-import-workload.sql adds only a plan-context table linked to existing hashed workload credentials. Reporting migration 007-operational-import.sql adds import plans/counters, unique detail-read budgets, current mapping observations, append-only attribution history and sanitized import events. Loaders advance identity to version 5 and reporting to version 7.

Migrations use additive, idempotent DDL. Tests upgrade preexisting synthetic employees and recognized invoices, reapply both new migrations, preserve passwords/sessions and compare original Verified invoice/line/evidence rows across current imports, edits and exclusions. No real database was opened or migrated by this task.

Live storage must be a canonical regular file directly inside a canonical approved private directory, outside every Git ancestor. Symlinks, source mismatches, newer schema versions and existing unbound nonempty databases are rejected before migrations. Source header fixes internal tenant, Zoho organization, connector reference and live classification; it cannot adopt a demo/identity database.

A future source-bound reporting file uses the existing reporting schema and services; it is not another finance system. Synthetic stores and demo APIs cannot open it. No PostgreSQL connection or migration was introduced. SQLite reporting data is not encrypted by this change. Owner-only Windows ACLs, disk protection, retention and backup approval remain required; directory ACLs are not automatically audited. The private plan attests a separately reviewed storage approval reference. OAuth tokens retain the existing encrypted server-side storage.

## 6. Operational eligibility

- Zoho invoice.date is a valid calendar day, on/after 2026-10-01 and no later than both the plan end and the current Los Angeles reporting date.
- is_emailed must be true and the invoice must not be void.
- Revenue uses the current finite invoice.total, never original subtotal.
- Paid means Closed; other nonempty statuses mean Open; missing status remains Unknown.
- Current changes update only the operational representation/history. No-longer-emailed, void or out-of-window invoices become operationally excluded.
- Existing modified-time checks reject older observations; unchanged summaries can reuse the current stored detail.
- Items resolve missing SKUs through the existing reader/cache. Missing SKU, missing lines, unknown salesperson and missing current costs remain review items.
- Native Management cost arithmetic, precedence and costed-only weighted-margin denominator are reused. Costs remain currency-scoped current estimates.

First-send verification is not required for Operational Sales. Verified Sales continues to require independently verified first successful send/original subtotal/revision and frozen credit.

Intentional differences from the reference: stronger authentication/tenant/lease controls; non-destructive current history; bounded durable recovery; full-page traversal when ordering is not proved; source/currency isolation; richer normalization; and real calendar-day validation rejects impossible dates that the reference's lexical pattern could accept. These controls do not substitute a different operational revenue basis.

## 7. Checkpoints, history, retry and stopping

Discovery requests descending date order at 20 summaries per page. The live adapter scans all available pages under the approved budget rather than stopping at the first old invoice. Untrusted ordering sets source-order-unverified; invalid source dates set source-metadata-unverified. Out-of-window new summaries are counted as skipped; previously known rows are rechecked for exclusions.

Page, pending invoice IDs, modifications, retry attempts and source generation use the existing durable reporting queue. Provider GET attempts, unique invoice details and Accounts refreshes are charged persistently per approved plan, including physical transport retries, so repeated HTTP calls/restarts cannot reset those limits. Per-chunk limits and an approved chunks-per-execution cap also apply.

POST /execute runs one approved chunk. POST /execute-history runs up to the private plan's approved chunk cap using exactly the same engine and stops on completion, error, lack of progress or that cap. Neither startup nor a timer initiates synchronization. Interrupted runs resume the saved queue/page after fresh authorization. A renewed plan gets separately reviewed budgets; changing the end date starts a new discovery generation while preserving pending work.

Transport retries are explicitly 0, 1 or 2. Queue failures use the existing three-attempt exponential backoff and sanitized failure category. The explicit retry-failed action resets only previously discovered failed queue entries. Rescan requires allowRescan in the signed private plan; it cannot be selected to broaden access.

Current membership/issuer, binding revision, plan expiry, quota, execution revision and lease are checked before token access and every physical request/write. Pause clears the owned lease and fences late in-flight work. A request already sent cannot be recalled; a revoked or fenced response cannot be committed. Disabling the private import capability, revoking the worker/binding or stopping the process prevents further work. No scheduled worker exists.

Missing prior IDs are flagged source-not-observed and coverage stays incomplete. They are not automatically deleted. A 404 remains a recorded failed read, not proof authorizing removal of historical evidence. Reappearing unchanged records clear the missing-source warning. Review a separately approved rescan/reconciliation before making any source-deletion decision.

Checkpoint traversal completion does not prove complete financial coverage. Complete coverage also requires no stale/unobserved rows, no source-order/metadata warning, and a matching independently attested eligible population count. Without it, the result remains incomplete or population-difference.

## 8. Salesperson attribution

Snapshots retain the source salesperson ID/name and invoice identity. Current attribution records retain tenant, source ID, approved internal employee or null, verification status, evidence reference and observation time, with append-only mapping observations.

Only stable source IDs and approved membership/source-owner mappings are used. No display-name matching assigns credit. Approved-current-mapping and approved-source-owner distinguish current mapping from a previously approved stable owner. Neither claims independently established original invoice ownership.

Unmapped/missing/inactive owners remain private administrator review items with no arbitrary representative assignment. Mapping resolution clears the current exception on a later observation; historical observations remain. The metadata preflight shows review counts and, after the exact import approval, a private administrator list of at most 100 staged invoice IDs/categories with a truncation warning. GET /review-exceptions is read-only, uses the same current import authority and makes no provider calls. Customer details, amounts, lines and real financial review screens remain gated behind disabled live financial capabilities. Verified recognition and its frozen credited employee are untouched.

## 9. Authorization and API controls

Import requires all of: a live-classified real tenant, active password-ready administrator membership, server binding policy, approved binding/reference/exact revision to 821729823 and the existing connector, separately enabled import capability, exact approved private plan digest/reference/expiry, valid source-bound private storage and the named operator or its short-lived plan-scoped worker.

demo-o1 is forbidden as a live destination. Actual organization provisioning and existing-admin additional membership still require the separate Prompt #14 exact-digest workflow. This task tested only fictional live-shaped organizations; it did not provision the real company or migrate the administrator.

The optional panel has its own default-off flag. Backend read endpoints require a relevant password administrator. POST routes require same-origin/CSRF protection and strict bodies; arbitrary organization, source, transport, path, limits or enabled flags in HTTP inputs are rejected.

The new private issuer reuses the existing workload table and revocation checks, adding plan context. Tokens are random, hashed at rest, expire within one hour or sooner at plan expiry, and cannot authorize public financial access. There is no HTTP worker issuer and no scheduler.

All ten existing live financial capabilities remain hard-disabled, including dashboards, invoices/detail, PDFs, products/payments, search/export, reconciliation and the ordinary sync permission. Import staging has a distinct narrow permission. A real binding and saved OAuth grant alone cannot authorize calls or expose data through demo endpoints.

Readiness, approval packet, staged exception metadata, dry run and synthetic comparison avoid session-touch writes. Dry-run tests enforce SQLite query_only on both identity/reporting handles, byte-compare the identity file, verify no reporting-file creation and count zero provider/token calls.

## 10. Synthetic results

The independent pinned Management fixture covers 28 invoice scenarios and three phases; its prior 48 parity checks remain passing.

| Initial synthetic population | Result |
|---|---:|
| Qualifying invoice IDs | 24 |
| Excluded | 4 |
| Open / Closed / Unknown | 22 / 1 / 1 |
| CAD current revenue / cost / profit / weighted margin | 30 / 6 / 24 / 80% |
| USD current revenue | 2,663 |
| USD costed revenue / current cost / profit | 2,443 / 61.50 / 2,381.50 |
| USD weighted margin on costed revenue | 97.4826033565% |
| Invoices without known cost in the approved-cost fixture | 2 |
| Dry-run provider requests / database writes | 0 / 0 |

The synthetic live-shaped import verifies the real execution gates against mocked Accounts/Inventory responses, including organization verification and refresh without grant replacement. With no approved cost catalog in that disposable live-shaped store, all 24 qualifying current invoices correctly remain missing-cost review items; no cost is invented.

Edited/resend/reassignment/void reference phase has 23 qualifying invoices, USD 2,603 and CAD 30. Revalued catalog changes USD current cost to 114.50 without changing revenue. Current payment/status/resend changes do not create Verified recognition.

The original distinct accounting fixture remains Management 4 invoices / USD414 versus Verified 3 invoices / USD300. These are intentionally unequal.

## 11. Management parity findings

Reference stays pinned at f8da43c294545cd3f04bcc063fc9c84ad64223c3. Existing independently captured outputs/hash provenance remain unchanged. New tests project actual Suite normalized views into the reference's common line format and compare exact eligible IDs, totals, lines, cost, profit and weighted margin for All/Open/Closed.

The same synthetic inputs produce matching populations and calculations. Different input populations, currencies, status filters, mappings, timestamps or unknown-cost coverage must be reported as differences, not adjusted away. Current catalog profit is not independently verified historic accounting profit.

The reference does not prove source completeness, full deletions, original send timestamps or original emailed revisions. No actual Zoho/Management parity is claimed.

## 12. Management export versus direct Zoho recommendation

Prefer option B for the first comparison: pass the same separately approved, timestamped Zoho observations through the pinned reference functions in an isolated harness, with no additional provider fetches. This isolates calculation differences and retains stable source IDs. It is not independent proof that the retrieved source population is complete; an independently attested count/ID population and freshness review are still needed.

Option A, an authorized read-only Management export, can reduce repeat list/detail/item/cost reads and provide an independent cached population comparison. Its reviewed invoice projection lacks stable customer/salesperson identifiers, complete payment/components, per-row organization provenance and original-send/revision evidence. It cannot grant representative access by matching a rep's display name.

Any export requires separate exact-field/window/storage/recipient/retention approval, read-only database role or private operator-delivered file, organization/export timestamp/digest, last-full-sync/coverage and currency-scoped costs. Do not invoke Management initialization/sync/cost functions to obtain it. No production Management database, export or real reference data was accessed. An authenticated real export upload/import interface remains unimplemented.

## 13. Current readiness and interface

Ready: disabled live-reader wiring, exact-plan gates, source-scoped reporting storage, existing queue history/continuation, bounded retry, zero-write preview, metadata preflight and pure comparison tools.

Not activated: real tenant/member/binding, private staging, plan, workload, live APIs, dashboards or scheduler.

The optional Settings panel displays the trusted connection state/Zoho org, approved CRM organization, binding, capability, date range, chunk limits, sync/checkpoint, processed/skipped observations, review count, sanitized errors, coverage, freshness and reconciliation status. Unknown counts remain Unknown. A demo account is not labeled an approved real company.

No active import button appears without all preflight gates. The synthetic preview and comparison remain administrator-only. Without an independent comparison fixture, comparison explicitly returns not-configured rather than a fabricated match. Private real comparison/review activation needs separate work/approval.

Local configuration audit found the existing private Zoho environment and client fields present, without displaying values. That file has no tenant policy or import plan and its import capability is off. No private file was edited, token decrypted, production call made or connection-success claim inferred from file presence.

## 14. Reconciliation procedure

1. Fix organization 821729823, cutoff 2026-10-01, exact date window, source observation timestamp, currency selection, stable salesperson scope and All/Open/Closed filter on both sides.
2. Produce the Suite normalized current view and a timestamped independently generated reference calculation/export. Compare exact source invoice IDs; reject duplicate identities or unlike filters.
3. Compare invoice date/current total/status/currency, normalized product lines and cost, stable salesperson ID, unknown employee mapping and stale-source flag.
4. Aggregate revenue differences separately by currency; compare cost, costed-sales denominator, profit and weighted margin. Never combine CAD/USD or interpret unknown cost as zero.
5. Report exact missing/extra/value/status/line/cost/mapping/freshness reasons and incomplete coverage. A value match with stale or unmapped evidence is not counted as a fully matching invoice.
6. Retain private evidence/digest/time and unresolved differences. No financial records or customer details belong in logs or public reports.

The pure comparer supports sanitized fixtures or a separately authorized private in-process comparison. The HTTP comparison route currently accepts only server-supplied synthetic pairs. It cannot load a real export or silently mark a real import reconciled. Real import reconciliation_status remains not-reviewed until a future explicitly approved evidence-backed review path is provided.

## 15. Test results

| Check | Final result |
|---|---|
| Baseline Vitest | 458 passed / 22 files |
| Complete Vitest after implementation | 503 passed / 25 files |
| New import tests | 45 passed: execution/recovery, preview/reference and HTTP boundaries |
| TypeScript | Passed |
| Build | Passed |
| Chromium disabled / fixture / session / password | 4 / 9 / 7 / 8 passed |
| Chromium historical / tenant / Management / import preflight | 10 / 12 / 12 / 12 passed |
| Total final Chromium checks | 74 passed across eight isolated modes |
| Lint | Not executed; no lint script/configuration exists |
| Live Zoho/Accounts, actual import, production migration | Not executed, per task restrictions |
| Main/Marketing combined deployment checks | Not executed; incompatible main work was not merged |

Coverage includes cutoff/current/invalid dates, current final totals, pages/duplicates, edits, payment/resends, void/non-emailed, missing SKU/cost/mapping, currencies, lease loss, retry/rate-limit, restart/metadata recovery, pause/revocation/expiry, cumulative limits, workload revocation, unauthorized/cross-tenant access, original Verified preservation, migration reapplication and no calls/writes in disabled/preview modes. Existing warehouse, password/directory, protected PDF/evidence and dashboard regressions pass.

During verification, an incorrect browser flag combination initially ran a binding-revocation test inside the preapproved Management fixture; the isolated mode configuration was corrected. New browser tests also exposed the demo-company label and a loading-status selector race; the label and test selector were fixed. Final mode results above contain no failures. Node emits its existing experimental SQLite warning.

These checks substantiate this isolated synthetic checkpoint, not live acceptance, actual account/database upgrade or a regression-free combined production deployment.

## 16. Security and preservation

No real Inventory/Accounts/email/Management SQL requests, customer financial reads, actual invoice import, account/member/binding migration, credential replacement/token copy, schedule, official commissions or Verified snapshot rewrite occurred. No push, merge, rebase or deployment.

The only remote operational activity was Git metadata fetch. Existing administrator/private grant were neither test fixtures nor execution targets. Reporting SQLite requires approved local access controls; its plaintext nature remains a blocker before real storage. No tokens, secrets, customer identities or real financial values are present in this report.

Source/config/tests/docs were reviewed for secret patterns, actual private-config matches, private artifacts, whitespace and local documentation links. Keep future captured raw records, local plans and backups outside Git and out of browser/log responses. Main's separate Marketing/shared Google authentication and schema conflicts still need joint review.

Changed areas: .env.example; API/startup injection; existing identity resolver/authorization plus import policy/migration; existing reporting source opener/database/Management sync/write guard plus import source/store/service/routes/preview/reconciliation/migration; existing Zoho reader/connection guards; shared readiness/workspace types; Settings preflight; three new import test files/fixture, two browser test/server files and migration-version expectations; documentation status/contracts/permissions/decision/handoff and this guide. No dependency or lockfile changes.

## 17. Remaining blockers

- Canonical real internal tenant/name, named existing operator ID and reviewed active additional-membership evidence have not been supplied/approved for application.
- No actual binding revision, mapping evidence, private storage ACL/retention/backup approval or import execution digest/reference is approved.
- Actual eligible record/page count and full source completeness are unknown; source pagination is not a stable snapshot. Full-history request budget cannot be honestly estimated from synthetic counts.
- Real cost catalogs/currency evidence and unknown salesperson review need separate approval. No real financial-detail administrator review or real comparison upload route is enabled; staged IDs/categories are available only under the narrow approved import authority.
- Original first-email/revision/subtotal evidence remains a separate Verified Sales limitation.
- Shared main identity/schema/session/routing deployment conflicts remain open; production PostgreSQL migration/hosting are separate proposals.
- No live OAuth freshness, real API response behavior or production rate-limit acceptance was tested in this task.

## 18. Live execution approval packet — blocked, not authorized

| Required item | Proposed plan / unresolved input |
|---|---|
| Real company | Canonical internal tenant ID/name REQUIRED; never demo-o1 or external ID 821729823 |
| Existing operator | Stable existing administrator employee ID REQUIRED; do not create a default account or change its home organization/password |
| Provisioning | Existing tenant.planProvisioning with live classification and reviewed additional memberships; review exact digest and a separate provisioning reference, then approved private applyProvisioning; re-login after approved membership changes |
| Binding | Existing server tenant/connector policy plus relevant administrator's CSRF-protected binding approval; record exact revision/reference to 821729823; live reporting remains off |
| Connector | Reuse existing encrypted Zoho connection and registered local callback; no credentials/tokens copied or replaced |
| Dates | Proposed 2026-10-01 through 2026-11-17, frozen in the private plan; later execution must review the appropriate current Los Angeles end date |
| First validation limits | PROPOSAL ONLY: at most 40 Inventory GET attempts, 10 distinct invoice details, 2 Accounts refreshes; 10 records, 1 page, 40 GETs per chunk; 1 chunk per execution; zero immediate transport retries; no rescan |
| Discovery population | A list page returns at most 20 summaries; the 10-detail cap is not a promise of only 10 summaries read. No manual invoice selection is necessary |
| Private destination | Proposed existing-architecture reporting file under C:\Users\Alex\Documents\Codex\2026-11-07\files-pasted-by-the-user-dizzle\work\operational-sales-private\<approved-tenant>.sqlite; root does not yet exist and has not been created/approved. Parent was verified outside Git; require owner-only ACL and canonical path before use |
| Full history | Same engine supports resumable pages/chunks. Following the separately approved validation, approve a larger exact cumulative GET/detail/refresh budget and chunk cap based on actual count and review, not an unbounded flag |
| Expected request cost | 1 organization verification per plan + list pages L + required details D + unresolved uncached items U + explicitly allowed physical retries. Accounts refreshes are separately capped |
| Coverage | Initially incomplete; require independently attested eligible population evidence/count, no unresolved ordering/metadata/stale gaps, equivalent Management reconciliation and explicit review |
| Reconciliation | Prefer same approved observations through pinned f8da43c functions, joined by stable IDs; optionally approve a private read-only Management export separately. No extra provider requests are implicit |
| Pause/resume | Existing preflight pause/execution fencing while its store is open; process stop or private capability=false also stops execution. Resume only with current membership/binding/plan and remaining budgets. Expired budgets/plans require a newly approved digest |
| Rollback/isolation | Keep live file separate from synthetic data and all public financial routes off. Pause/disable and quarantine the private current mirror. Retain append-only history/audit and any Verified evidence; reviewed backup/restore of current data only. Do not delete a reporting file containing immutable evidence |
| Separate approvals | Real provisioning/memberships, stable mappings, binding, private storage/retention, exact first read plan, any budget extension/rescan/full history, real Management export/comparison, later financial UI, scheduler and GitHub publication each require their own authorization |

Exact proposed data endpoints: invoice/item requests carry organization_id=821729823. The existing /organizations read returns accessible organization metadata and validates/selects 821729823; it is not an invoice lookup and is not paginated by this adapter.

- GET https://www.zohoapis.com/inventory/v1/organizations
- GET https://www.zohoapis.com/inventory/v1/invoices?page={page}&per_page=20&sort_column=date&sort_order=D
- GET https://www.zohoapis.com/inventory/v1/invoices/{discovered_numeric_id}
- GET https://www.zohoapis.com/inventory/v1/items/{unresolved_numeric_item_id}

Existing regional connector configuration is authoritative. The existing .com endpoints are proposed; no region or credential changes are part of activation. OAuth refresh is existing Accounts POST /oauth/v2/token with no Inventory write authority. The four READ scopes above are unchanged.

Private import plan shape is defined by importPlanSchema. Fill version, tenantId, organizationId, connectionReference, bindingRevision, operatorId, from/through, canonical storageRoot/storagePath, storageApprovalReference, approvalReference, createdAt/expiresAt (maximum 24-hour window), all explicit limits, allowRescan, expectedEligibleInvoices and populationEvidenceReference. Unknown independent population uses null/null, which cannot claim complete coverage. importPlanDigest computes the canonical SHA-256 of the parsed plan; do not hand-hash unnormalized JSON.

Only after reviewing the completed exact packet should an operator privately set:

- SALES_OPERATIONAL_IMPORT_PANEL_ENABLED=true for the local administrator preflight.
- SALES_ZOHO_IMPORT_PLAN_PATH to the approved existing private plan.
- SALES_ZOHO_IMPORT_APPROVED_DIGEST and SALES_ZOHO_IMPORT_APPROVAL_REFERENCE to its reviewed values.
- SALES_ZOHO_LIVE_IMPORT_ENABLED=true as the final separately approved execution step.

The default .env.example leaves both flags false and plan settings empty. Existing SALES_CRM_ENABLED, SALES_CRM_AUTH_ENABLED, SALES_CRM_PASSWORD_ENABLED, tenant/binding/provisioning variables and Zoho configuration remain in use. No actual environment settings were changed.

Review GET /api/sales-crm/operational-import and /approval-packet before any POST. POST /dry-run {} is synthetic only. The first live POST /execute requires exactly {planId,mode:"continue"}; a bounded history POST /execute-history requires {planId,maxChunks} within the approved cap. Neither request may supply a source, tenant, destination or budget override. A private worker invocation may use the existing narrow issuer; do not return its token through the browser.

This packet intentionally contains unresolved company/operator/path approvals rather than fabricated values. It is not executable authorization and does not request permission to begin the full history now.

## 19. Recommended next step

Review the real company, existing administrator membership, stable salesperson/cost evidence and private storage approvals; complete the exact first-validation packet above. Then, under a separate explicit task/approval, perform only that bounded staging validation, inspect errors/coverage and reconcile the same observations against Management before approving a larger resumable history plan.

Keep live dashboards, Verified promotion, financial reporting activation, commissions, scheduler, main merge and deployment off. Prompt #16 stops at this tested local checkpoint.
