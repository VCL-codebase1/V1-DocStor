-- Custom security, integrity, cycle-prevention, RLS, and least-privilege grants
-- Generated placeholder via drizzle-kit custom migration workflow.

-- =============================================================================
-- 1. Concurrency-safe hierarchy cycle prevention triggers
-- =============================================================================

CREATE OR REPLACE FUNCTION app.prevent_company_hierarchy_cycle()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  has_cycle boolean;
BEGIN
  IF NEW.parent_company_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_company_id = NEW.id THEN
    RAISE EXCEPTION 'Company hierarchy cycle detected: company cannot be its own parent'
      USING ERRCODE = '23514';
  END IF;

  -- Serialise hierarchy reparenting within the same tenant to prevent concurrent two-node cycles.
  PERFORM pg_advisory_xact_lock(hashtext('company_hierarchy:' || NEW.tenant_id::text));

  WITH RECURSIVE ancestors AS (
    SELECT c.id, c.parent_company_id
    FROM app.companies c
    WHERE c.tenant_id = NEW.tenant_id AND c.id = NEW.parent_company_id
    UNION ALL
    SELECT parent.id, parent.parent_company_id
    FROM app.companies parent
    INNER JOIN ancestors a ON parent.tenant_id = NEW.tenant_id AND parent.id = a.parent_company_id
  )
  SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = NEW.id) INTO has_cycle;

  IF has_cycle THEN
    RAISE EXCEPTION 'Company hierarchy cycle detected within tenant %', NEW.tenant_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER companies_prevent_cycle_trg
BEFORE INSERT OR UPDATE OF parent_company_id, tenant_id ON app.companies
FOR EACH ROW
EXECUTE FUNCTION app.prevent_company_hierarchy_cycle();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.prevent_department_hierarchy_cycle()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  has_cycle boolean;
BEGIN
  IF NEW.parent_department_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_department_id = NEW.id THEN
    RAISE EXCEPTION 'Department hierarchy cycle detected: department cannot be its own parent'
      USING ERRCODE = '23514';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('department_hierarchy:' || NEW.company_id::text));

  WITH RECURSIVE ancestors AS (
    SELECT d.id, d.parent_department_id
    FROM app.departments d
    WHERE d.tenant_id = NEW.tenant_id
      AND d.company_id = NEW.company_id
      AND d.id = NEW.parent_department_id
    UNION ALL
    SELECT parent.id, parent.parent_department_id
    FROM app.departments parent
    INNER JOIN ancestors a
      ON parent.tenant_id = NEW.tenant_id
     AND parent.company_id = NEW.company_id
     AND parent.id = a.parent_department_id
  )
  SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = NEW.id) INTO has_cycle;

  IF has_cycle THEN
    RAISE EXCEPTION 'Department hierarchy cycle detected within company %', NEW.company_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE TRIGGER departments_prevent_cycle_trg
BEFORE INSERT OR UPDATE OF parent_department_id, company_id, tenant_id ON app.departments
FOR EACH ROW
EXECUTE FUNCTION app.prevent_department_hierarchy_cycle();
--> statement-breakpoint

-- =============================================================================
-- 2. Audit log immutability protection
-- =============================================================================

CREATE OR REPLACE FUNCTION audit.prevent_audit_event_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit.events records are append-only and cannot be %d', TG_OP
    USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint

CREATE TRIGGER audit_events_immutable_trg
BEFORE UPDATE OR DELETE ON audit.events
FOR EACH ROW
EXECUTE FUNCTION audit.prevent_audit_event_mutation();
--> statement-breakpoint

-- =============================================================================
-- 3. Fail-closed transaction-local context helpers & identity bootstrap helper
-- =============================================================================

CREATE OR REPLACE FUNCTION app.current_tenant_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  raw_value text;
BEGIN
  raw_value := NULLIF(btrim(current_setting('app.current_tenant_id', true)), '');
  IF raw_value IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN raw_value::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.current_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  raw_value text;
BEGIN
  raw_value := NULLIF(btrim(current_setting('app.current_user_id', true)), '');
  IF raw_value IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN raw_value::uuid;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.lookup_user_profile_by_auth_id(p_auth_user_id uuid)
RETURNS TABLE (
  id uuid,
  auth_user_id uuid,
  display_name text,
  status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
  SELECT up.id, up.auth_user_id, up.display_name, up.status
  FROM app.user_profiles up
  WHERE up.auth_user_id = p_auth_user_id
  LIMIT 1;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.current_tenant_id() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_user_id() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.lookup_user_profile_by_auth_id(uuid) FROM PUBLIC;
--> statement-breakpoint

-- =============================================================================
-- 4. Enable & force Row-Level Security across app and audit tables
-- =============================================================================

ALTER TABLE app.tenants ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.tenants FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenants_select_policy ON app.tenants
  FOR SELECT USING (id = app.current_tenant_id());
--> statement-breakpoint
CREATE POLICY tenants_update_policy ON app.tenants
  FOR UPDATE USING (id = app.current_tenant_id())
  WITH CHECK (id = app.current_tenant_id());
--> statement-breakpoint

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'tenant_settings',
    'tenant_storage_usage',
    'companies',
    'company_settings',
    'departments',
    'branches',
    'tenant_memberships',
    'company_memberships',
    'department_memberships',
    'roles',
    'role_permissions',
    'role_assignments',
    'invitations',
    'invitation_company_assignments',
    'invitation_role_assignments'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON app.%I FOR SELECT USING (tenant_id = app.current_tenant_id())',
      tbl || '_tenant_select', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON app.%I FOR INSERT WITH CHECK (tenant_id = app.current_tenant_id())',
      tbl || '_tenant_insert', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON app.%I FOR UPDATE USING (tenant_id = app.current_tenant_id()) WITH CHECK (tenant_id = app.current_tenant_id())',
      tbl || '_tenant_update', tbl
    );
    EXECUTE format(
      'CREATE POLICY %I ON app.%I FOR DELETE USING (tenant_id = app.current_tenant_id())',
      tbl || '_tenant_delete', tbl
    );
  END LOOP;
END
$$;
--> statement-breakpoint

ALTER TABLE app.user_profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.user_profiles FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY user_profiles_select_policy ON app.user_profiles
  FOR SELECT USING (
    id = app.current_user_id()
    OR EXISTS (
      SELECT 1
      FROM app.tenant_memberships tm
      WHERE tm.user_profile_id = app.user_profiles.id
        AND tm.tenant_id = app.current_tenant_id()
    )
  );
--> statement-breakpoint
CREATE POLICY user_profiles_update_self_policy ON app.user_profiles
  FOR UPDATE USING (id = app.current_user_id())
  WITH CHECK (id = app.current_user_id());
--> statement-breakpoint

ALTER TABLE app.platform_admin_assignments ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.platform_admin_assignments FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY platform_admin_self_select_policy ON app.platform_admin_assignments
  FOR SELECT USING (user_profile_id = app.current_user_id());
--> statement-breakpoint

ALTER TABLE app.permissions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.permissions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY permissions_catalogue_read_policy ON app.permissions
  FOR SELECT USING (true);
--> statement-breakpoint

ALTER TABLE audit.events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE audit.events FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY audit_events_tenant_select_policy ON audit.events
  FOR SELECT USING (tenant_id = app.current_tenant_id());
--> statement-breakpoint
CREATE POLICY audit_events_tenant_insert_policy ON audit.events
  FOR INSERT WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

-- Allow dedicated migration/seed owner role to administer & seed tables without superuser.
-- Note: audit.events UPDATE/DELETE remain blocked by audit_events_immutable_trg for all roles.
DO $$
DECLARE
  tbl text;
  app_tables text[] := ARRAY[
    'tenants',
    'tenant_settings',
    'tenant_storage_usage',
    'companies',
    'company_settings',
    'departments',
    'branches',
    'user_profiles',
    'platform_admin_assignments',
    'tenant_memberships',
    'company_memberships',
    'department_memberships',
    'permissions',
    'roles',
    'role_permissions',
    'role_assignments',
    'invitations',
    'invitation_company_assignments',
    'invitation_role_assignments'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_migrator') THEN
    FOREACH tbl IN ARRAY app_tables LOOP
      EXECUTE format(
        'CREATE POLICY %I ON app.%I FOR ALL TO v1_docstor_migrator USING (true) WITH CHECK (true)',
        tbl || '_migrator_all', tbl
      );
    END LOOP;
    CREATE POLICY audit_events_migrator_all ON audit.events
      FOR ALL TO v1_docstor_migrator USING (true) WITH CHECK (true);
  END IF;
END
$$;
--> statement-breakpoint

-- =============================================================================
-- 5. Least-privilege grants for restricted runtime role (v1_docstor_app)
-- =============================================================================

REVOKE ALL ON SCHEMA app FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON SCHEMA audit FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM PUBLIC;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT USAGE ON SCHEMA app, audit TO v1_docstor_app;

    GRANT SELECT, UPDATE ON TABLE app.tenants TO v1_docstor_app;
    GRANT SELECT, UPDATE ON TABLE app.user_profiles TO v1_docstor_app;
    GRANT SELECT ON TABLE app.permissions TO v1_docstor_app;
    GRANT SELECT ON TABLE app.platform_admin_assignments TO v1_docstor_app;

    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
      app.tenant_settings,
      app.tenant_storage_usage,
      app.companies,
      app.company_settings,
      app.departments,
      app.branches,
      app.tenant_memberships,
      app.company_memberships,
      app.department_memberships,
      app.roles,
      app.role_permissions,
      app.role_assignments,
      app.invitations,
      app.invitation_company_assignments,
      app.invitation_role_assignments
    TO v1_docstor_app;

    -- Append-only audit access for runtime role (no UPDATE, no DELETE).
    GRANT SELECT, INSERT ON TABLE audit.events TO v1_docstor_app;

    GRANT EXECUTE ON FUNCTION app.current_tenant_id() TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.current_user_id() TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.lookup_user_profile_by_auth_id(uuid) TO v1_docstor_app;
  END IF;
END
$$;
