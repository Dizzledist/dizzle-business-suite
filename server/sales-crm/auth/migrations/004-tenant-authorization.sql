-- Additive organization/membership projection and versioned approval history.
-- Existing users, passwords, sessions, legacy mappings and binding rows are not rewritten.
CREATE TABLE IF NOT EXISTS sales_organizations (
 id TEXT PRIMARY KEY, name TEXT NOT NULL,
 source_kind TEXT NOT NULL CHECK(source_kind IN ('unclassified','synthetic','live')),
 provisioning_reference TEXT NOT NULL, provisioned_by TEXT, provisioned_at INTEGER NOT NULL
) STRICT;
INSERT OR IGNORE INTO sales_organizations
 SELECT DISTINCT organization_id,organization_id,'unclassified','legacy-home-association',NULL,created_at FROM sales_users;
CREATE TABLE IF NOT EXISTS sales_memberships (
 organization_id TEXT NOT NULL REFERENCES sales_organizations(id),
 user_id TEXT NOT NULL REFERENCES sales_users(id),
 origin TEXT NOT NULL CHECK(origin IN ('home','additional')),
 role TEXT NOT NULL CHECK(role IN ('admin','sales_manager','sales_rep')), team_id TEXT,
 status TEXT NOT NULL CHECK(status IN ('pending','active','disabled')),
 approval_reference TEXT NOT NULL, approved_by TEXT REFERENCES sales_users(id), updated_at INTEGER NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 zoho_salesperson_id TEXT, mapping_reference TEXT, mapped_by TEXT REFERENCES sales_users(id), mapped_at INTEGER,
 mapping_revision INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(organization_id,user_id), UNIQUE(organization_id,zoho_salesperson_id)
) STRICT;
INSERT OR IGNORE INTO sales_memberships
 SELECT u.organization_id,u.id,'home',u.role,u.team_id,u.status,'legacy-home-association',NULL,u.created_at,1,
 m.zoho_salesperson_id,m.verification_reference,m.verified_by,m.verified_at,CASE WHEN m.user_id IS NULL THEN 0 ELSE 1 END
 FROM sales_users u LEFT JOIN sales_user_zoho_mappings m ON m.organization_id=u.organization_id AND m.user_id=u.id;
CREATE TABLE IF NOT EXISTS sales_salesperson_owners (
 organization_id TEXT NOT NULL, salesperson_id TEXT NOT NULL, user_id TEXT NOT NULL,
 reference TEXT NOT NULL, verified_by TEXT NOT NULL, verified_at INTEGER NOT NULL,
 PRIMARY KEY(organization_id,salesperson_id),
 FOREIGN KEY(organization_id,user_id) REFERENCES sales_memberships(organization_id,user_id)
) STRICT;
INSERT OR IGNORE INTO sales_salesperson_owners
 SELECT organization_id,zoho_salesperson_id,user_id,verification_reference,verified_by,verified_at FROM sales_user_zoho_mappings;
CREATE TABLE IF NOT EXISTS sales_tenant_audit (
 id INTEGER PRIMARY KEY, organization_id TEXT NOT NULL REFERENCES sales_organizations(id),
 actor_id TEXT NOT NULL REFERENCES sales_users(id), target_id TEXT, action TEXT NOT NULL,
 at INTEGER NOT NULL, reference TEXT NOT NULL, details TEXT NOT NULL CHECK(json_valid(details))
) STRICT;
CREATE TABLE IF NOT EXISTS sales_binding_events (
 tenant_id TEXT NOT NULL REFERENCES sales_organizations(id),
 organization_id TEXT NOT NULL CHECK(organization_id='821729823'),
 connection_reference TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
 state TEXT NOT NULL CHECK(state IN ('approved','revoked')),
 approval_reference TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES sales_users(id),
 at INTEGER NOT NULL, event_kind TEXT NOT NULL,
 PRIMARY KEY(tenant_id,revision),
 CHECK(tenant_id<>organization_id AND tenant_id<>'demo-o1')
) STRICT;
-- A legacy checkpoint does not invent earlier approval/revocation events.
INSERT OR IGNORE INTO sales_binding_events
 SELECT tenant_id,organization_id,'existing-zoho-readonly',revision,state,approval_reference,approved_by,updated_at,'legacy-checkpoint'
 FROM sales_zoho_bindings old WHERE NOT EXISTS(SELECT 1 FROM sales_binding_events e WHERE e.tenant_id=old.tenant_id AND e.revision=old.revision);
CREATE TABLE IF NOT EXISTS sales_source_salespeople (
 tenant_id TEXT NOT NULL REFERENCES sales_organizations(id),
 organization_id TEXT NOT NULL CHECK(organization_id='821729823'),
 salesperson_id TEXT NOT NULL, observed_at INTEGER NOT NULL,
 PRIMARY KEY(tenant_id,organization_id,salesperson_id)
) STRICT;
CREATE TABLE IF NOT EXISTS sales_financial_workloads (
 token_digest TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES sales_organizations(id),
 organization_id TEXT NOT NULL CHECK(organization_id='821729823'),
 connection_reference TEXT NOT NULL, capability TEXT NOT NULL CHECK(capability='sync'), binding_revision INTEGER NOT NULL,
 issued_by TEXT NOT NULL REFERENCES sales_users(id), issued_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL, revoked_at INTEGER
) STRICT;
CREATE TRIGGER IF NOT EXISTS sales_binding_sequence BEFORE INSERT ON sales_binding_events
 WHEN NEW.revision<>COALESCE((SELECT MAX(revision)+1 FROM sales_binding_events WHERE tenant_id=NEW.tenant_id),1)
 BEGIN SELECT RAISE(ABORT,'stale binding revision'); END;
CREATE TRIGGER IF NOT EXISTS sales_binding_unique_source BEFORE INSERT ON sales_binding_events
 WHEN NEW.state='approved' AND EXISTS(
 SELECT 1 FROM sales_binding_events e WHERE e.organization_id=NEW.organization_id AND e.tenant_id<>NEW.tenant_id
 AND e.state='approved' AND e.revision=(SELECT MAX(revision) FROM sales_binding_events x WHERE x.tenant_id=e.tenant_id))
 BEGIN SELECT RAISE(ABORT,'external organization already associated'); END;
CREATE TRIGGER IF NOT EXISTS sales_binding_no_update BEFORE UPDATE ON sales_binding_events BEGIN SELECT RAISE(ABORT,'append-only binding history'); END;
CREATE TRIGGER IF NOT EXISTS sales_binding_no_delete BEFORE DELETE ON sales_binding_events BEGIN SELECT RAISE(ABORT,'append-only binding history'); END;
CREATE TRIGGER IF NOT EXISTS sales_owner_no_update BEFORE UPDATE ON sales_salesperson_owners BEGIN SELECT RAISE(ABORT,'historical salesperson ownership requires separate review'); END;
CREATE TRIGGER IF NOT EXISTS sales_owner_no_delete BEFORE DELETE ON sales_salesperson_owners BEGIN SELECT RAISE(ABORT,'historical salesperson ownership requires separate review'); END;
CREATE TRIGGER IF NOT EXISTS sales_home_membership_insert AFTER INSERT ON sales_users BEGIN
 INSERT OR IGNORE INTO sales_organizations VALUES(NEW.organization_id,NEW.organization_id,'unclassified','legacy-home-association',NULL,NEW.created_at);
 INSERT INTO sales_memberships(organization_id,user_id,origin,role,team_id,status,approval_reference,updated_at)
 VALUES(NEW.organization_id,NEW.id,'home',NEW.role,NEW.team_id,NEW.status,'legacy-home-association',NEW.created_at);
END;
CREATE TRIGGER IF NOT EXISTS sales_home_membership_update AFTER UPDATE OF role,team_id,status ON sales_users BEGIN
 UPDATE sales_memberships SET role=NEW.role,team_id=NEW.team_id,status=NEW.status,revision=revision+1
 WHERE organization_id=NEW.organization_id AND user_id=NEW.id AND origin='home';
END;
CREATE TRIGGER IF NOT EXISTS sales_legacy_mapping_insert AFTER INSERT ON sales_user_zoho_mappings BEGIN
 SELECT CASE WHEN (SELECT source_kind FROM sales_organizations WHERE id=NEW.organization_id)<>'unclassified' AND EXISTS(SELECT 1 FROM sales_salesperson_owners WHERE organization_id=NEW.organization_id
 AND salesperson_id=NEW.zoho_salesperson_id AND user_id<>NEW.user_id)
 THEN RAISE(ABORT,'conflicting historical salesperson owner') END;
 INSERT INTO sales_salesperson_owners SELECT NEW.organization_id,NEW.zoho_salesperson_id,NEW.user_id,NEW.verification_reference,NEW.verified_by,NEW.verified_at WHERE NOT EXISTS(SELECT 1 FROM sales_salesperson_owners WHERE organization_id=NEW.organization_id AND salesperson_id=NEW.zoho_salesperson_id);
 UPDATE sales_memberships SET zoho_salesperson_id=NEW.zoho_salesperson_id,mapping_reference=NEW.verification_reference,
 mapped_by=NEW.verified_by,mapped_at=NEW.verified_at,mapping_revision=mapping_revision+1 WHERE organization_id=NEW.organization_id AND user_id=NEW.user_id;
END;
CREATE TRIGGER IF NOT EXISTS sales_legacy_mapping_update AFTER UPDATE ON sales_user_zoho_mappings BEGIN
 SELECT CASE WHEN (SELECT source_kind FROM sales_organizations WHERE id=NEW.organization_id)<>'unclassified' AND EXISTS(SELECT 1 FROM sales_salesperson_owners WHERE organization_id=NEW.organization_id
 AND salesperson_id=NEW.zoho_salesperson_id AND user_id<>NEW.user_id)
 THEN RAISE(ABORT,'conflicting historical salesperson owner') END;
 INSERT INTO sales_salesperson_owners SELECT NEW.organization_id,NEW.zoho_salesperson_id,NEW.user_id,NEW.verification_reference,NEW.verified_by,NEW.verified_at WHERE NOT EXISTS(SELECT 1 FROM sales_salesperson_owners WHERE organization_id=NEW.organization_id AND salesperson_id=NEW.zoho_salesperson_id);
 UPDATE sales_memberships SET zoho_salesperson_id=NEW.zoho_salesperson_id,mapping_reference=NEW.verification_reference,
 mapped_by=NEW.verified_by,mapped_at=NEW.verified_at,mapping_revision=mapping_revision+1 WHERE organization_id=NEW.organization_id AND user_id=NEW.user_id;
END;
CREATE TRIGGER IF NOT EXISTS sales_legacy_mapping_delete AFTER DELETE ON sales_user_zoho_mappings BEGIN
 UPDATE sales_memberships SET zoho_salesperson_id=NULL,mapping_reference=NULL,mapped_by=NULL,mapped_at=NULL,
 mapping_revision=mapping_revision+1 WHERE organization_id=OLD.organization_id AND user_id=OLD.user_id;
END;

CREATE TRIGGER IF NOT EXISTS sales_organization_no_reclassify BEFORE UPDATE OF id,source_kind ON sales_organizations
 WHEN OLD.source_kind<>'unclassified' AND (NEW.id<>OLD.id OR NEW.source_kind<>OLD.source_kind)
 BEGIN SELECT RAISE(ABORT,'classified organization identity is immutable'); END;

CREATE TRIGGER IF NOT EXISTS sales_tenant_audit_no_update BEFORE UPDATE ON sales_tenant_audit BEGIN SELECT RAISE(ABORT,'append-only tenant audit'); END;
CREATE TRIGGER IF NOT EXISTS sales_tenant_audit_no_delete BEFORE DELETE ON sales_tenant_audit BEGIN SELECT RAISE(ABORT,'append-only tenant audit'); END;
