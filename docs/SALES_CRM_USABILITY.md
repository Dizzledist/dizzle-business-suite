# Usable local Sales CRM demo

The user's November19 “Prompt1 of2” prioritizes working demo workflows. This implementation continues the latest verified local4b60208 on feature/sales-crm-usability. It does not activate live financial data or depend on finishing historical-email evidence or encrypted live storage.

## Use the application

Open the operator's current /sales preview and sign in with the existing email/password account. The current local preview uses web5385/API3385; prior occupied services were preserved. Password recovery remains the existing private administrator-code workflow, with no default passwords or replacement accounts.

Dashboard, Customers, Leads, Pipeline, Tasks, Invoices and Reports are functional. Demo-only navigation hides the deferred AI/Field Sales/history pages. Existing account/settings/directory remain available according to role. Every financial page is labeled DEMO/SAMPLE DATA and bound to demo-o1; it is never represented as actual Dizzle revenue.

- Dashboard: selected-period sales separated by currency, editable persistent monthly USD demo goal, invoice counts/links, invoice-date trend, contact-today/upcoming/overdue reminders, activity and clearly unavailable commission.
- Customers: search, salesperson filter, contact/address/assignment details, scoped sample invoice history, call notes with optimistic editing, last-contact time, follow-ups and activity.
- Leads: create/edit/assign through forms, six stage dropdowns, pipeline board and explicit local conversion. Conversion is transactional/idempotent, preserves notes/follow-ups and redirects to the new customer. Converted leads direct further editing to that customer.
- Tasks: one shared follow-up model across customer/lead details, dashboard and task list. Complete is idempotent and history persists.
- Invoices/reports: existing date control and line/PDF components; All/Open/Closed and search; number/customer/salesperson/invoice date/final total/status, product names/quantities/SKUs and sample costs. Management helpers remain authoritative for eligibility, statuses, costs, totals/profit. Unknown costs stay unknown; no new invoice engine.

Try Customers → Juniper → call note → schedule follow-up → Dashboard → complete reminder → Tasks/Completed → reopen customer history. Notes/reminders/leads/goals survive page reload and application restart.

## Development configuration

Reuse existing Node24, SQLite helper, reporting fixtures, password sessions and Vite/API commands. No dependency upgrade or new migration tool is introduced.

- SALES_CRM_ENABLED, SALES_CRM_AUTH_ENABLED and SALES_CRM_PASSWORD_ENABLED: true.
- SALES_DATABASE_STARTUP_MODE: controlled; SALES_IDENTITY_DATABASE_PATH: explicit existing schema5 identity.
- SALES_REPORTING_ENABLED: false. Original reporting1 stays unopened.
- SALES_CRM_DEMO_MODE: true.
- SALES_CRM_DEMO_ROOT: optional existing development root; defaults to checkout.
- ZOHO_ENABLED, SALES_ZOHO_LIVE_IMPORT_ENABLED, SALES_OPERATIONAL_IMPORT_PANEL_ENABLED and SALES_TENANT_AUTHORIZATION_ENABLED: false.
- DIZZLE_WEB_PORT / DIZZLE_API_PORT: select verified available ports.
- Use npm run dev, or established dev:api/dev:web commands with that private environment.

No actual secret values or identity paths belong in Git. Current operator launch files retain the existing private paths outside source. The frontend receives only public feature flags/ports, never the backend environment.

Durable sample records extend the existing SQLite development/reporting store at .sales-crm-demo/workspace.sqlite. The optional demo module adds its contact/note/follow-up/activity/preferences/snapshot tables in that file only. Existing reporting SQL migrations and user_version are unchanged. A synthetic/demo-o1 marker, canonical root, no links/hardlinks, existing-file marker checks and source-bound-store rejection protect against reclassifying other databases. The folder is ignored by Git and denied by Vite.

## Backend access

The existing authenticated API resolves the password cookie and rejects impersonation headers. Optional /api/sales-crm/demo routes are installed only by the explicit demo configuration. Non-demo organizations and unauthorized roles are denied. No client tenant/source/role override is accepted.

Employee choices reuse active same-organization identity records: administrator all, manager own team, representative self. Lead/task assignment and editing are checked server-side. Notes have author/team/admin edit authority and update-time conflict detection. Financial reads reuse existing reportingScope and current salesperson associations; customer sharing does not widen invoices, details or PDFs. Session/role is resolved again after an asynchronous mutation body, including revocation during a delayed request.

All ten live financial capabilities stay denied; original financial routes remain503 in account mode and provider routes404. There is no provider transport, import scheduler, outbound email or commission calculation in this module.

## Verification

572 Vitest/30 files passed; seven usability tests were rechecked after final guard changes.98 Chromium/12 modes passed, including eight usability/workflow checks. TypeScript/build passed. Existing password/session, tenant/engine/import, guarded/company/history, fixture/disabled and warehouse cases remained passing.

Browser testing and direct interaction covered sign-in, customer search/detail, note edit/persistence, reminder/dashboard/completion/history, lead creation/stage/conversion, dates/statuses/invoice lines/PDF, employee scopes and390px layout. Alex personally signed in, and the actual preview was walked through with the original administrator. Actual screenshots are saved outside Git.

Read-only preservation checks found one active administrator, preserved home/company membership and original reporting/grant bytes. A later user-requested password reset used the unchanged recovery method; only the user entered the new password, the new session was verified and the consumed private code file removed.

Live activation, external reminder delivery and commission rules remain separately pending by design. No push, merge, deploy, Zoho request/write or Management modification occurred.
