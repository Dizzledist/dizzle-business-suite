CREATE TABLE IF NOT EXISTS sales_import_workload_context (
 token_digest TEXT PRIMARY KEY REFERENCES sales_financial_workloads(token_digest) ON DELETE CASCADE,
 plan_digest TEXT NOT NULL,source_kind TEXT NOT NULL CHECK(source_kind='live')
) STRICT;
