-- Custom privilege hardening & anti-escalation migration (PROMPT-003A).
-- Preserves 0000 and 0001; enforces column-scoped profile updates, strict
-- Supabase Data API role revocations, and anti-impersonation audit inserts.

-- =============================================================================
-- 1. Defence-in-depth revocations for Supabase Data API & PUBLIC roles
-- =============================================================================

REVOKE ALL ON SCHEMA app FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON SCHEMA audit FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA audit FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA audit FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA app, audit FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app, audit FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA app, audit FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app, audit FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint

-- =============================================================================
-- 2. Restrict runtime UPDATE on app.user_profiles to safe display fields only
--    (Blocks direct changes to id, auth_user_id, status, created_at, last_login_at)
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    REVOKE UPDATE ON TABLE app.user_profiles FROM v1_docstor_app;
    GRANT UPDATE (
      display_name,
      first_name,
      last_name,
      avatar_reference,
      locale,
      timezone,
      updated_at
    ) ON TABLE app.user_profiles TO v1_docstor_app;

    -- Explicitly reinforce read-only access for platform admin & permission tables.
    REVOKE INSERT, UPDATE, DELETE ON TABLE app.platform_admin_assignments FROM v1_docstor_app;
    REVOKE INSERT, UPDATE, DELETE ON TABLE app.permissions FROM v1_docstor_app;
  END IF;
END
$$;
--> statement-breakpoint

-- =============================================================================
-- 3. Prevent audit actor impersonation on runtime inserts into audit.events
-- =============================================================================

DROP POLICY IF EXISTS audit_events_tenant_insert_policy ON audit.events;
--> statement-breakpoint
CREATE POLICY audit_events_tenant_insert_policy ON audit.events
  FOR INSERT WITH CHECK (
    tenant_id = app.current_tenant_id()
    AND (
      (actor_type = 'user' AND actor_user_id IS NOT NULL AND actor_user_id = app.current_user_id())
      OR (actor_type = 'system' AND actor_user_id IS NULL)
    )
  );
