-- Separate current operational mirror. No recognized invoice/evidence row is rewritten.
CREATE TABLE IF NOT EXISTS reporting_operational_invoices (
 tenant_id TEXT NOT NULL, invoice_id TEXT NOT NULL, organization_id TEXT NOT NULL,
 snapshot TEXT CHECK(snapshot IS NULL OR json_valid(snapshot)), resolved_lines TEXT CHECK(resolved_lines IS NULL OR json_valid(resolved_lines)),
 active INTEGER NOT NULL CHECK(active IN (0,1)), exclusion_reason TEXT,
 source_modified_at INTEGER, summary TEXT CHECK(summary IS NULL OR json_valid(summary)),
 digest TEXT NOT NULL, revision INTEGER NOT NULL, first_observed_at INTEGER NOT NULL,last_observed_at INTEGER NOT NULL,last_seen_generation INTEGER,
 PRIMARY KEY(tenant_id,invoice_id)
) STRICT;
CREATE INDEX IF NOT EXISTS reporting_operational_scope ON reporting_operational_invoices(tenant_id,active,invoice_id);
CREATE TABLE IF NOT EXISTS reporting_operational_history (
 tenant_id TEXT NOT NULL,invoice_id TEXT NOT NULL,revision INTEGER NOT NULL,observed_at INTEGER NOT NULL,
 category TEXT NOT NULL,digest TEXT NOT NULL,snapshot TEXT,resolved_lines TEXT,active INTEGER NOT NULL,
 PRIMARY KEY(tenant_id,invoice_id,revision)
) STRICT;
CREATE TRIGGER IF NOT EXISTS reporting_operational_history_no_update BEFORE UPDATE ON reporting_operational_history BEGIN SELECT RAISE(ABORT,'append-only operational history'); END;
CREATE TRIGGER IF NOT EXISTS reporting_operational_history_no_delete BEFORE DELETE ON reporting_operational_history BEGIN SELECT RAISE(ABORT,'append-only operational history'); END;
CREATE TABLE IF NOT EXISTS reporting_operational_discovery (
 tenant_id TEXT NOT NULL,invoice_id TEXT NOT NULL,summary TEXT,force_detail INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(tenant_id,invoice_id)
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_operational_control (
 tenant_id TEXT PRIMARY KEY,paused INTEGER NOT NULL DEFAULT 0 CHECK(paused IN (0,1)),
 generation INTEGER NOT NULL DEFAULT 1,execution_revision INTEGER NOT NULL DEFAULT 1,catalog_revision INTEGER NOT NULL DEFAULT 0,
 last_scan_started_at INTEGER,last_scan_completed_at INTEGER,last_page_date TEXT
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_operational_item_skus (
 tenant_id TEXT NOT NULL,item_id TEXT NOT NULL,sku TEXT NOT NULL,verification_reference TEXT NOT NULL,
 PRIMARY KEY(tenant_id,item_id)
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_operational_costs (
 tenant_id TEXT NOT NULL,currency TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('line','item','sku','name')),
 match_key TEXT NOT NULL,unit_cost REAL NOT NULL CHECK(unit_cost>=0),sku TEXT,
 verification_reference TEXT NOT NULL,
 PRIMARY KEY(tenant_id,currency,kind,match_key)
) STRICT;
CREATE TABLE IF NOT EXISTS reporting_operational_exceptions (
 tenant_id TEXT NOT NULL,invoice_id TEXT NOT NULL,category TEXT NOT NULL,at INTEGER NOT NULL,
 PRIMARY KEY(tenant_id,invoice_id,category)
) STRICT;
