# Sales CRM tenant authorization

November 13, 2026. Prompt #14; synthetic implementation only. Lead: Codex. Shared identity/Marketing owners must review contracts before shared deployment; sales/accounting reviews attribution and evidence. This task does not approve real membership, binding or data access.

## Checkpoint and boundaries

Branch: feature/sales-crm-live-tenant-authorization. Exact starting commit: 35f01d28d0a8c2a27165dc7c0db2df09cc542e1a, including runtime c3bb40169cf9d6efd345a01036373676deec3e31. Main comparison: 928a45c488389dd89e5142aa81f6527096ae73d6. Stable checkpoint subject: "Prepare secure tenant authorization and scoped financial access".

The Prompt #13 audit established that an isolated synthetic extension can proceed. Main's authentication/schema/routing differences still block shared integration. No merge, rebase, push, PR or deployment is part of Prompt #14. The separate Management checkout remains unchanged.

All ten live capabilities are hard-disabled: dashboard, invoices, detail, products, pdf, payments, search, reconciliation, export and sync. An approved binding still returns liveAccess: false. Existing demo reports and historical-evidence tools retain their current routes and accounting rules; they do not become a live-data path.

## Reused foundation

One existing identity database, Argon2id password system, employee IDs, password sessions, session digests/revocation, role/team directory, CSRF checks, audit conventions and binding endpoint are extended. No independent login provider, token store, tenant database or OAuth connector was added.

The new TenantAuthorization service receives the existing server session resolver. Its internal employee identity is independent of an OAuth claim or browser role. Binding/membership management continues to require password authentication. A future shared provider must resolve a verified internal employee first; raw Google claims and email-only linking are not accepted. No Google login or Marketing financial access is enabled.

The existing Zoho reader/configuration/grant are unchanged. The logical connection reference defaults to existing-zoho-readonly; it is a reference to that connector, not a credential or newly connected account. The callback remains http://localhost:3001/api/integrations/zoho/callback. Existing scopes remain ZohoInventory.invoices.READ, ZohoInventory.contacts.READ, ZohoInventory.items.READ and ZohoInventory.settings.READ. No Inventory or Accounts request was made for this milestone.

## Organization and membership model

Identity migration 004 adds:

| Record | Purpose |
|---|---|
| sales_organizations | Internal ID, name, source classification, provisioning reference/actor/time |
| sales_memberships | Existing stable employee ID plus home/additional association, role, team, status, revision and mapping evidence |
| sales_salesperson_owners | Historical stable source-salesperson owner; cannot be silently reassigned |
| sales_tenant_audit | Append-only organization, membership, mapping and workload audit |
| sales_binding_events | Append-only, revisioned internal/external association with actor, time, reference and connection |
| sales_source_salespeople | Synthetic observed IDs for administrator mapping review |
| sales_financial_workloads | Hashed, bounded synthetic sync credentials |

Internal CRM tenant IDs differ from external Zoho organization 821729823. The server policy chooses the target; HTTP organization selectors are rejected. Demo/test/sample/fixture policy IDs are rejected, and demo-o1 cannot be bound. A fixture with a non-demo-shaped ID is still classified synthetic; it represents no activated company.

Existing employees are projected as home memberships and unclassified organizations. Their user IDs, organization_id, password hashes, sessions and previous binding/mapping rows are not rewritten by migration. Triggers project subsequent existing directory changes into home memberships. Classification requires an explicit reviewed plan. A classified identity cannot be reclassified or renamed through provisioning.

Additional memberships attach the same employee to an explicitly approved organization without moving their home organization or creating credentials. Global account disablement overrides all memberships. Additional membership changes revoke that employee's sessions; the next request must sign in again. Last usable password administrator protection applies to additional membership demotion/disablement. Home role/status management continues through existing employee controls.

## Controlled provisioning process

These are private server/operator library methods, not HTTP endpoints or a new public signup flow:

1. planProvisioning resolves an active password administrator, the server-fixed non-demo target and an explicit member list. Each employee must already belong to that administrator's source organization. It records stable IDs, current verified-email evidence, explicit role/team/status, independent email-verification references, target membership revisions and prior organization state.
2. The plan is read-only, includes actor/time and SHA-256 digest, and expires after 15 minutes. It must retain an active administrator in the approved member list.
3. applyProvisioning rechecks identity, evidence, digest, time, source status and all revisions in one transaction. Synthetic rehearsal uses a mock reference. A real-shaped plan requires both a separate server provisioning approval reference and the exact server-configured plan digest. The binding approval reference alone is insufficient.
4. Application adds audited memberships and revokes affected sessions. Original user IDs, home organization and passwords remain intact. It never approves a binding or enables a financial capability.

Plans contain personal membership evidence and must remain in private operator storage; do not put plans or email lists in Git/chat/logs. The fictional live-shaped unit model tests the deny/approve mechanics using synthetic employees only. No real plan, tenant, membership or account migration was applied.

A reviewed operator entry point and actual private configuration are still required before using these methods with real accounts. Prompt #14 deliberately does not add a runnable real-account migration command.

## Binding, revisions and revocation

Existing GET/PUT /api/sales-crm/auth/admin/zoho-binding is retained. Only a current password administrator membership of the server-selected organization may review/change it. The existing CSRF and origin checks protect mutations. PUT requires action approve/revoke, approvalReference and expectedRevision; activation/capability fields and organization query overrides are rejected.

sales_binding_events is authoritative after migration. Each new event includes tenant, external organization, approved logical connection, state, revision, actor, timestamp and reference. A SQL trigger rejects out-of-sequence writes; another rejects simultaneously approved conflicting associations to the same external organization. Ledger/audit updates and deletes are blocked. Old binding rows are retained as legacy-checkpoint snapshots; they do not invent missing original approval history. New changes also preserve the existing employee-directory audit event shape.

Future authorization checks the latest binding at every call. Revocation immediately denies new queries and invalidates work tied to the old revision, including after reapproval. No binding state enables live capabilities.

The v1 binding table is retained for history, not dual-written as current authority. Do not run an older checkout concurrently against a schema-004 identity file: older readers would use the obsolete table and lack membership enforcement. Stop writers, back up and rehearse before any separately approved private upgrade.

## Salesperson mapping and frozen credit

Mappings use stable numeric source salesperson IDs and verification references, never display-name matching. The administrator selects an existing active member; server checks target membership, actor, source-ID ownership, uniqueness and expected mapping revision. The optional new route is PUT /api/sales-crm/auth/admin/zoho-binding/mapping. It requires the review flag, password administrator and CSRF.

Home mappings reuse the existing mapping table/triggers; additional memberships retain their own mapping. A target home membership must be changed through an administrator of that home organization, consistent with the legacy mapping foreign key. Cross-home administrator changes require a separately reviewed workflow. Unknown IDs are retained for review and never arbitrarily assigned. The synthetic observation method does not fetch real salesperson records.

In classified foundations an ID already owned by another employee cannot be silently transferred, even after clearing a current mapping. Existing unclassified demo remapping behavior is preserved for compatibility; provisioning refuses conflicting legacy owner history. Mapping corrections do not rewrite original invoice salesperson IDs, normalized original snapshots, recognition amounts or frozen credited employee IDs.

The permission contract separates future organization-shared customer profiles from private financial totals and commissions. Customers/Leads and customer-sharing APIs are not implemented here. Existing assigned-account/warehouse restrictions are unchanged until their own reviewed implementation.

## Financial authorization and storage rehearsal

authorize accepts a strict server session token or separately issued workload credential. It rechecks active global employee, active relevant membership, role, binding state/revision, fixed external organization, connection reference, non-demo source classification and a separately injected capability. Client employee IDs, roles, tenant selectors, arbitrary OAuth claims and source IDs alone cannot confer access.

Synthetic capabilities default to an empty list in the application. Only isolated test callers inject capabilities. Live requests are denied even when a binding, mapping and synthetic capability allowlist exist. No new financial HTTP route or default provider ingestion was added.

Reporting migration 005 adds an immutable singleton source boundary: internal tenant, synthetic/live kind, external organization and connection reference. openSyntheticFinancialStore accepts non-demo synthetic sources only and memory or absolute staging paths outside the checkout. Live sources are refused before opening a file. Existing files are inspected read-only before migrations: unbound existing databases and mismatched headers are refused rather than reclassified. Existing demo/identity stores cannot be adopted as staging.

stageSyntheticInvoice accepts synthetic fixtures, explicit observed external organization and matching internal invoice organization. querySyntheticFinancial reauthorizes each call and applies tenant, kind, organization, connection, row/JSON invoice identity and role-owner predicates inside SQL before materialization/totals. Guessing IDs cannot expose a foreign row. Detail, product lines, synthetic PDFs, payment fields, search and export-shaped results share this boundary. Reconciliation and sync rehearsal require administrator authority. These are backend foundations, not a production export/payment/import service.

| Role | Financial scope |
|---|---|
| Administrator | Company-wide within the approved source |
| Sales manager | Current authorized team plus own credit |
| Sales representative | Personally credited employee/source salesperson IDs |
| Synthetic worker | Sync capability only, tied to issuing administrator/source/binding revision |

Current global/member disablement, role/team changes and revoked/expired sessions are rechecked. Verified Sales scope uses frozen internal credited employee IDs; Operational scope uses source salesperson ownership. Unknown IDs remain company review items and never become another rep's credit.

Synthetic workload tokens use random 256-bit values, digest-only storage, a maximum one-hour expiry, explicit revocation and issuer-role/membership revalidation. They cannot read PDFs or act as interactive sessions. A revoked/reapproved binding does not revive the old token. There is no live worker issuer, worker API or reused Marketing credential.

## Accounting protection

The October 1, 2026 baseline and America/Los_Angeles timezone remain fixed.

Operational Sales uses invoice date, current final invoice total and Management-compatible emailed/non-void eligibility. First-email proof is not a prerequisite for Operational Sales.

Verified Sales independently requires verified first successful email, original subtotal and frozen historical recognition/credit. Binding approval, mapping review and document registration cannot manufacture missing evidence. Synthetic scope tests retain separate totals, original revisions and source IDs after edits/reassignments. Commission eligibility remains false in the new query path; no official recognition/profit/commission rules were changed.

## Administrator review and configuration

The existing Settings page optionally displays trusted organization identity/classification, external organization, logical connector reference, current state/revision, approval/revocation history, credential-ready authorized employees, active mappings and unknown source IDs. It reuses existing session, request and form controls; no duplicate employee directory was added. A relevant additional-membership administrator may review this panel without gaining home-directory or historical-evidence administration.

Environment names only:

| Name | Default / meaning |
|---|---|
| SALES_TENANT_AUTHORIZATION_ENABLED | false; local/test review panel and mapping route |
| SALES_ZOHO_TENANT_ID | Unset; separately approved canonical internal tenant |
| SALES_ZOHO_APPROVAL_REFERENCE | Unset; binding policy reference |
| SALES_ZOHO_CONNECTION_REFERENCE | Unset; logical existing-connector reference |
| SALES_TENANT_PROVISIONING_APPROVAL_REFERENCE | Unset; separate real provisioning approval |
| SALES_TENANT_PROVISIONING_PLAN_DIGEST | Unset; exact private reviewed real plan hash |

Existing SALES_CRM_ENABLED, SALES_CRM_AUTH_ENABLED, SALES_CRM_PASSWORD_ENABLED, DIZZLE_WEB_PORT, DIZZLE_API_PORT and reporting date/timezone settings are reused. Existing local identity/reporting path conventions remain unchanged. No private environment file or credential value changed. The review flag grants no financial capability and retains the existing local/test application gate.

## Verification

Final checks: TypeScript and production build passed; 366 Vitest tests across 19 files passed; 50 Chromium checks passed across six isolated modes (4 disabled, 9 fixture, 7 session, 8 password, 10 historical, 12 tenant review). The final tenant mode was rerun after the last authorization hardening. No lint script is configured.

Coverage includes missing/unapproved/revoked/conflicting bindings, concurrent stale revisions, tenant/source mismatch, demo/live denials, employee/session expiry and disablement, team/rep restrictions, mapping uniqueness and immutable ownership, original credit preservation, all scoped financial query categories, additive migration/reapplication on preexisting synthetic employees, digest-bound provisioning, workload revocation, HTTP CSRF/schema/privacy and mobile administrator review. Existing password directory/bootstrap, Zoho mocked integration, reporting/PDF/line/evidence, Management parity and warehouse tests remain passing.

This is evidence for the synthetic checkpoint, not proof of live behavior, a real database upgrade, main merge or combined Marketing deployment. No live credentials were exercised.

## Real authorization checklist and Prompt #15 readiness

1. Owner independently approves a canonical non-demo internal company ID and the exact existing employees, role/team/status, verified company-email references and mapping evidence. No real tenant ID or new memberships have been approved by this task.
2. Shared identity owners review the schema-004 migration, old-version exclusion and intended source-specific session/membership behavior. Back up the private CRM identity store and rehearse on an approved private copy; never point this loader at main's incompatible schema-001 shared identity database. Apply to real storage only with explicit approval and stopped writers.
3. Prepare a private 15-minute provisioning plan using the existing administrator ID, then review its exact digest and member evidence. Implement/review a private operator invocation before use. Approve the separate real provisioning reference and plan digest. Apply once; sign in again with the unchanged employee password. Preserve demo-o1 and the original home membership.
4. Independently verify stable real Zoho salesperson IDs under an approved read budget or trusted supplied evidence. Review mappings per employee and unknown IDs. Do not reassign historical source owners or frozen credit to resolve a mismatch.
5. Configure the approved tenant and existing connector reference privately. A relevant administrator reviews/approves the binding using CSRF, reference and revision. liveAccess must still be false; approval alone cannot start work.
6. Prompt #15 must add a narrowly reviewed live staging adapter to the existing reporting schema/source boundary, using a new private absolute store with kind live. The current synthetic factory intentionally refuses live data. Never rename/reuse the demo, synthetic, administrator or current reporting database as live staging. Define private permissions, backup/retention and migration operations before creating the store.
7. Reuse the existing encrypted Zoho grant, Accounts refresh and GET allowlist. Approve exact invoice IDs/endpoints, organization, maximum request/record count, retries (zero unless approved), pagination prohibition and refresh budget. The earlier seven-GET investigation budget is exhausted. Default reader retry settings must not silently expand a bounded runner's budget.
8. Approve a separate import-only live capability and short-lived worker identity scoped to that tenant, source, operation, binding revision and selected records. Live worker issuance is not implemented here. Recheck current issuer/membership/binding at execution, audit attempts/failures, and never reuse an interactive/Marketing credential or broaden OAuth permissions.
9. Keep dashboards, PDFs, exports, profit, commissions and both live financial reporting modes off. Operational staging can preserve current invoice-date/current-total evidence without claiming Verified Sales. Verified promotion still requires independently reviewed original send/timezone, amount, lines and credit evidence. No full historical import is authorized.
10. Before any shared deployment, resolve main's 12 merge conflicts jointly: schema-001 Google employees/grants versus CRM schema-004 password users/memberships, separate session/cookie policy, verified internal-ID linking, API middleware/grants and the production UI guard that hides Marketing. Preserve both existing login behaviors until an explicit migration is reviewed. Run combined identity/Marketing/CRM negative tests on isolated copies. Neither Marketing roles nor shared customer profiles grant CRM financial capabilities.

Ready: tested synthetic authorization foundation and a concrete separately approved limited-test design. Blocked: actual tenant/member approvals, reviewed private migration/operator execution, real mapping evidence, approved live staging/worker/budget, shared-auth deployment review and independent Verified Sales evidence. Prompt #15 has not begun.
