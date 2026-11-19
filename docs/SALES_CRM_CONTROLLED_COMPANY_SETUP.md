# Controlled company activation

The continuous Sales CRM execution workflow authorizes code work and read-only preparation, with real operations separated by checkpoints A–E. A was explicitly approved/executed outside this source tree: original identity2→5, verified private backup, preserved administrator/home, reporting1 unchanged, guarded account runtime. User-confirmed password recovery/login is separate from the migration preservation check. No real data, credentials, session material or actual approval labels belong in this document.

## Missing runtime handoff

Existing TenantAuthorization.planProvisioning/applyProvisioning and changeZohoBinding already implement tenant projection, additional membership, session invalidation, source binding and audit. Settings did not expose company provisioning. This change adds a narrow adapter/UI around those methods, using existing password sessions, same-origin CSRF, strict private operator records and current-schema identity openers.

Nothing is provisioned by startup. The existing migration-isolation checkout/runtime remains unchanged until a specifically approved local cutover.

## Configuration

Default-off SALES_COMPANY_SETUP_ENABLED requires SALES_DATABASE_STARTUP_MODE=controlled, existing absolute identity5, SALES_REPORTING_ENABLED=false, and private SALES_COMPANY_EMAIL_EVIDENCE_PATH / SALES_COMPANY_APPROVAL_PATH outside every Git ancestor. Existing automatic and guarded behavior remain supported.

Controlled company setup refuses legacy reporting initialization, provider activation, tenant/import panel flags and live import. It uses current-schema identity only, never creates an empty identity or upgrades reporting1. No OAuth configuration/token store is loaded by the company adapter.

The email evidence identifies the already existing user/email/home plus a genuine independent verification event. The checkpoint-B file is strict, separately approved, operator/evidence/source-bound and time-limited to at most24 hours. An absent file permits only the verified home administrator to review the proposed company; mutations return403. Paths/approval references are never sent to the frontend.

## Existing authenticated API

Optional /api/sales-crm/auth/admin/company-setup:

| Operation | Behavior |
|---|---|
| GET root | Named verified password home administrator only; company/membership/binding metadata, no finance/provider requests |
| POST /prepare, strict empty body | Requires current real B approval; prepares the canonical existing plan for only that administrator, stores pending plan keyed by a hash of the session |
| POST /provision, exact digest | Rechecks same approval/operator/plan/state and calls existing applyProvisioning in its transaction with the exact server-bound digest; preserves user/home/password, creates only approved additional admin membership |
| POST /bind, expected revision | After required re-login, calls existing changeZohoBinding with server-supplied genuine reference and fixed821729823/existing-zoho-readonly source |
| POST /select, organizationId | Allows only preserved home or active approved company membership; sets an HttpOnly/Secure/SameSite context cookie, never an authorization credential |

All POSTs require current password authentication, same origin and existing CSRF. Source/user/role/organization/approval overrides are rejected. Representatives/other operators/expired or changed approval/stale plan/conflicting state are denied. Applying membership invalidates old sessions as before; no bypass or synthetic operator session is introduced.

The company context is currently used by company settings only. It does not enable financial routes or broaden financial scopes. Financial dashboard wiring and every specific live capability remain separately gated by E after C/D validation. Logout clears company context as well as the auth cookie when this adapter is installed.

## UI and safety

Existing Settings gains a Company access card only for the verified administrator. It shows genuine approval readiness, approved activation, re-login, explicit local binding status and membership-checked company selection. It keeps import/financial reports unavailable and reports live verification as pending. No token, password, raw session, private filesystem path or approval reference is shown. No dashboard redesign.

The optional workspace field companySetupEnabled is consumed by this card. The account-only header now states reporting unavailable instead of claiming synthetic data. Existing demo behavior remains unchanged when disabled.

## Real checkpoint B boundary

Before any real provision/bind action: review exact existing administrator, proposed dizzle-distribution / Dizzle Distribution, additional active admin membership, unchanged home demo-o1, fixed external821729823/existing encrypted authorization, and a fresh private schema5 backup (including the user's newer password). Separate documented provision/bind references may be created only from the actual explicit B approval event.

Use the original current identity; never restore the older schema2 A snapshot over the user's new password. The canonical provisioning transaction rolls back on failure. If binding fails after provisioning, leave finance/import disabled and reconcile the pending binding rather than deleting accounts or importing data. Existing demo/Verified/reporting1 and Zoho records remain untouched.

Updating the local preview requires restarting only its currently owned API/frontend on approved3384/5384 after process provenance checks; port3001 is excluded. After provisioning, the user signs in again privately before binding. Neither company selection nor binding grants C/D/E permissions.

## Verification

Tests use fictional credentials/employees and isolated databases only. The new suite covers approval absence, auth/CSRF, client overrides, existing identity/password/home preservation, session invalidation/re-login, binding revision, all ten live financial denials, unchanged reporting sentinel, context membership/forgery, stale/expired/changed approval, duplicate provision and context cleanup. Browser rehearsal uses the actual controlled server entry with private fictional records.

Results and the local ending commit are recorded in the checkpoint-B handoff. No actual B/C/D/E action, provider request, live invoice import, push/merge/deployment or Management modification is authorized by this source change.
