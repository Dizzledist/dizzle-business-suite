CREATE TABLE IF NOT EXISTS reporting_source_boundary (
 singleton INTEGER PRIMARY KEY CHECK(singleton=1),
 tenant_id TEXT NOT NULL, source_kind TEXT NOT NULL CHECK(source_kind IN ('synthetic','live')),
 organization_id TEXT NOT NULL, connection_reference TEXT NOT NULL
) STRICT;
CREATE TRIGGER IF NOT EXISTS reporting_boundary_no_update BEFORE UPDATE ON reporting_source_boundary BEGIN SELECT RAISE(ABORT,'source boundary is immutable'); END;
CREATE TRIGGER IF NOT EXISTS reporting_boundary_no_delete BEFORE DELETE ON reporting_source_boundary BEGIN SELECT RAISE(ABORT,'source boundary is immutable'); END;
