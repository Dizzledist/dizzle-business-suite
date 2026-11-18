CREATE TABLE IF NOT EXISTS reporting_import_runs (
 plan_digest TEXT PRIMARY KEY,tenant_id TEXT NOT NULL,organization_id TEXT NOT NULL,connection_reference TEXT NOT NULL,
 binding_revision INTEGER NOT NULL,plan TEXT NOT NULL CHECK(json_valid(plan)),
 inventory_requests INTEGER NOT NULL DEFAULT 0,accounts_refreshes INTEGER NOT NULL DEFAULT 0,
 unique_invoices INTEGER NOT NULL DEFAULT 0,records_processed INTEGER NOT NULL DEFAULT 0,records_skipped INTEGER NOT NULL DEFAULT 0,organization_verified INTEGER NOT NULL DEFAULT 0,
 started_at INTEGER NOT NULL,discovery_started_at INTEGER,last_chunk_at INTEGER,coverage TEXT NOT NULL DEFAULT 'incomplete',
 reconciled_at INTEGER,reconciliation_status TEXT NOT NULL DEFAULT 'not-reviewed'
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_import_invoice_budget (
 plan_digest TEXT NOT NULL REFERENCES reporting_import_runs(plan_digest),invoice_id TEXT NOT NULL,
 PRIMARY KEY(plan_digest,invoice_id)
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_operational_attribution (
 tenant_id TEXT NOT NULL,invoice_id TEXT NOT NULL,source_salesperson_id TEXT,employee_id TEXT,
 verification TEXT NOT NULL,reference TEXT,observed_at INTEGER NOT NULL,digest TEXT NOT NULL,
 PRIMARY KEY(tenant_id,invoice_id)
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_import_attribution_history (
 id INTEGER PRIMARY KEY,tenant_id TEXT NOT NULL,invoice_id TEXT NOT NULL,observed_at INTEGER NOT NULL,
 digest TEXT NOT NULL,attribution TEXT NOT NULL CHECK(json_valid(attribution))
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_import_events (
 id INTEGER PRIMARY KEY,plan_digest TEXT NOT NULL,event TEXT NOT NULL,at INTEGER NOT NULL,category TEXT,
 inventory_requests INTEGER NOT NULL,accounts_refreshes INTEGER NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS reporting_import_events_no_update BEFORE UPDATE ON reporting_import_events BEGIN SELECT RAISE(ABORT,'append-only import audit'); END;
CREATE TRIGGER IF NOT EXISTS reporting_import_events_no_delete BEFORE DELETE ON reporting_import_events BEGIN SELECT RAISE(ABORT,'append-only import audit'); END;
CREATE TRIGGER IF NOT EXISTS reporting_import_credit_no_update BEFORE UPDATE ON reporting_import_attribution_history BEGIN SELECT RAISE(ABORT,'append-only mapping observation'); END;
CREATE TRIGGER IF NOT EXISTS reporting_import_credit_no_delete BEFORE DELETE ON reporting_import_attribution_history BEGIN SELECT RAISE(ABORT,'append-only mapping observation'); END;
