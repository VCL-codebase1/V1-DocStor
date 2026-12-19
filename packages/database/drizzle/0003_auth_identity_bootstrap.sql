CREATE TABLE "app"."platform_bootstrap_state" (
	"singleton_key" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"status" text DEFAULT 'not_started' NOT NULL,
	"platform_super_admin_email" text,
	"user_profile_id" uuid,
	"auth_user_id" uuid,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_bootstrap_singleton_chk" CHECK ("app"."platform_bootstrap_state"."singleton_key" = true),
	CONSTRAINT "platform_bootstrap_status_chk" CHECK ("app"."platform_bootstrap_state"."status" IN ('not_started', 'in_progress', 'completed')),
	CONSTRAINT "platform_bootstrap_attempts_non_negative_chk" CHECK ("app"."platform_bootstrap_state"."attempt_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "app"."platform_bootstrap_state" ADD CONSTRAINT "platform_bootstrap_state_user_profile_id_user_profiles_id_fk" FOREIGN KEY ("user_profile_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint

-- =============================================================================
-- PROMPT-004: Authentication, identity activation, invitation acceptance,
-- auth/security audit logging, and singleton Platform Admin bootstrap helpers.
-- Additive migration only; preserves 0000, 0001 and 0002 column/RLS hardening.
-- =============================================================================

INSERT INTO app.platform_bootstrap_state (singleton_key, status)
VALUES (true, 'not_started')
ON CONFLICT (singleton_key) DO NOTHING;
--> statement-breakpoint

ALTER TABLE app.platform_bootstrap_state ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.platform_bootstrap_state FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_migrator') THEN
    CREATE POLICY platform_bootstrap_state_migrator_all ON app.platform_bootstrap_state
      FOR ALL TO v1_docstor_migrator USING (true) WITH CHECK (true);
  END IF;
END
$$;
--> statement-breakpoint

REVOKE ALL ON TABLE app.platform_bootstrap_state FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE
  restricted_role text;
BEGIN
  FOREACH restricted_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator', 'v1_docstor_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = restricted_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE app.platform_bootstrap_state FROM %I', restricted_role);
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.get_platform_bootstrap_status()
RETURNS TABLE (
  bootstrap_completed boolean,
  tenant_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
  SELECT
    COALESCE((SELECT pbs.status = 'completed' FROM app.platform_bootstrap_state pbs WHERE pbs.singleton_key = true LIMIT 1), false) AS bootstrap_completed,
    (SELECT count(*) FROM app.tenants) AS tenant_count;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.lookup_user_identity(p_auth_user_id uuid)
RETURNS TABLE (
  id uuid,
  auth_user_id uuid,
  display_name text,
  first_name text,
  last_name text,
  status text,
  last_login_at timestamptz,
  platform_assignment_id uuid,
  platform_role text,
  platform_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
  SELECT
    up.id,
    up.auth_user_id,
    up.display_name,
    up.first_name,
    up.last_name,
    up.status,
    up.last_login_at,
    paa.id AS platform_assignment_id,
    paa.platform_role,
    paa.status AS platform_status
  FROM app.user_profiles up
  LEFT JOIN app.platform_admin_assignments paa
    ON paa.user_profile_id = up.id
    AND paa.status = 'active'
    AND (paa.expires_at IS NULL OR paa.expires_at > now())
  WHERE p_auth_user_id IS NOT NULL
    AND up.auth_user_id = p_auth_user_id
  ORDER BY
    CASE WHEN paa.platform_role = 'platform_super_admin' THEN 0 ELSE 1 END,
    paa.granted_at DESC NULLS LAST
  LIMIT 1;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.list_user_workspaces(p_user_profile_id uuid)
RETURNS TABLE (
  tenant_id uuid,
  tenant_name text,
  tenant_slug text,
  tenant_lifecycle_status text,
  membership_id uuid,
  membership_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
  SELECT
    t.id AS tenant_id,
    t.display_name AS tenant_name,
    t.slug AS tenant_slug,
    t.status AS tenant_lifecycle_status,
    tm.id AS membership_id,
    tm.status AS membership_status
  FROM app.tenant_memberships tm
  INNER JOIN app.tenants t ON t.id = tm.tenant_id
  WHERE p_user_profile_id IS NOT NULL
    AND tm.user_profile_id = p_user_profile_id
    AND tm.status = 'active'
    AND (tm.expires_at IS NULL OR tm.expires_at > now())
    AND t.status IN ('active', 'read_only')
  ORDER BY t.display_name ASC;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.activate_user_profile(
  p_auth_user_id uuid,
  p_display_name text DEFAULT NULL,
  p_first_name text DEFAULT NULL,
  p_last_name text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  status text,
  display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
DECLARE
  v_profile app.user_profiles%ROWTYPE;
BEGIN
  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication identity UUID is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_profile
  FROM app.user_profiles
  WHERE auth_user_id = p_auth_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application profile not provisioned for authentication identity'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_profile.status IN ('suspended', 'deactivated') THEN
    RAISE EXCEPTION 'Account is % and cannot be activated', v_profile.status
      USING ERRCODE = '42501';
  END IF;

  -- Idempotent return when already active so repeated activation calls cannot overwrite display metadata.
  IF v_profile.status = 'active' THEN
    id := v_profile.id;
    status := v_profile.status;
    display_name := v_profile.display_name;
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE app.user_profiles
  SET
    status = 'active',
    display_name = COALESCE(NULLIF(btrim(p_display_name), ''), v_profile.display_name),
    first_name = COALESCE(NULLIF(btrim(p_first_name), ''), v_profile.first_name),
    last_name = COALESCE(NULLIF(btrim(p_last_name), ''), v_profile.last_name),
    last_login_at = now(),
    updated_at = now()
  WHERE app.user_profiles.id = v_profile.id
    AND app.user_profiles.status = 'pending_activation'
  RETURNING app.user_profiles.id, app.user_profiles.status, app.user_profiles.display_name
  INTO id, status, display_name;

  RETURN NEXT;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.record_user_login(p_user_profile_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
  UPDATE app.user_profiles
  SET last_login_at = now(), updated_at = now()
  WHERE id = p_user_profile_id
    AND status = 'active';
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.accept_pending_invitation(
  p_auth_user_id uuid,
  p_email_normalized text,
  p_display_name text DEFAULT NULL,
  p_first_name text DEFAULT NULL,
  p_last_name text DEFAULT NULL,
  p_invitation_id uuid DEFAULT NULL
)
RETURNS TABLE (
  user_profile_id uuid,
  tenant_id uuid,
  membership_id uuid,
  invitation_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
DECLARE
  v_email text := lower(btrim(p_email_normalized));
  v_inv app.invitations%ROWTYPE;
  v_profile app.user_profiles%ROWTYPE;
  v_membership_id uuid;
  v_effective_display_name text;
BEGIN
  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user ID is required for invitation acceptance'
      USING ERRCODE = '22023';
  END IF;

  IF v_email IS NULL OR length(v_email) <= 3 THEN
    RAISE EXCEPTION 'Valid normalised email is required for invitation acceptance'
      USING ERRCODE = '22023';
  END IF;

  SELECT inv.* INTO v_inv
  FROM app.invitations inv
  INNER JOIN app.tenants t ON t.id = inv.tenant_id
  WHERE inv.email_normalized = v_email
    AND inv.status = 'pending'
    AND inv.revoked_at IS NULL
    AND inv.accepted_at IS NULL
    AND inv.expires_at > now()
    AND t.status = 'active'
    AND (p_invitation_id IS NULL OR inv.id = p_invitation_id)
  ORDER BY inv.created_at DESC
  LIMIT 1
  FOR UPDATE OF inv;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No valid pending invitation found for this account'
      USING ERRCODE = 'P0002';
  END IF;

  v_effective_display_name := COALESCE(
    NULLIF(btrim(p_display_name), ''),
    NULLIF(btrim(v_inv.invited_display_name), ''),
    split_part(v_email, '@', 1)
  );

  SELECT * INTO v_profile
  FROM app.user_profiles up
  WHERE up.auth_user_id = p_auth_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_profile.status IN ('suspended', 'deactivated') THEN
      RAISE EXCEPTION 'Account is % and cannot accept invitations', v_profile.status
        USING ERRCODE = '42501';
    END IF;

    UPDATE app.user_profiles
    SET
      status = 'active',
      display_name = COALESCE(NULLIF(btrim(p_display_name), ''), v_profile.display_name),
      first_name = COALESCE(NULLIF(btrim(p_first_name), ''), v_profile.first_name),
      last_name = COALESCE(NULLIF(btrim(p_last_name), ''), v_profile.last_name),
      last_login_at = now(),
      updated_at = now()
    WHERE app.user_profiles.id = v_profile.id;
  ELSE
    INSERT INTO app.user_profiles (
      auth_user_id,
      display_name,
      first_name,
      last_name,
      status,
      last_login_at
    ) VALUES (
      p_auth_user_id,
      v_effective_display_name,
      NULLIF(btrim(p_first_name), ''),
      NULLIF(btrim(p_last_name), ''),
      'active',
      now()
    )
    RETURNING * INTO v_profile;
  END IF;

  INSERT INTO app.tenant_memberships (
    tenant_id,
    user_profile_id,
    membership_type,
    status,
    joined_at
  ) VALUES (
    v_inv.tenant_id,
    v_profile.id,
    v_inv.membership_type,
    'active',
    now()
  )
  ON CONFLICT (tenant_id, user_profile_id) DO UPDATE
    SET
      status = CASE
        WHEN app.tenant_memberships.status IN ('suspended', 'revoked') THEN app.tenant_memberships.status
        ELSE 'active'
      END,
      joined_at = COALESCE(app.tenant_memberships.joined_at, now()),
      updated_at = now()
  RETURNING app.tenant_memberships.id INTO v_membership_id;

  IF EXISTS (
    SELECT 1 FROM app.tenant_memberships tm
    WHERE tm.id = v_membership_id AND tm.status <> 'active'
  ) THEN
    RAISE EXCEPTION 'Tenant membership is not eligible for activation'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO app.company_memberships (tenant_id, tenant_membership_id, company_id, job_title, is_primary, status)
  SELECT ica.tenant_id, v_membership_id, ica.company_id, ica.job_title, ica.is_primary, 'active'
  FROM app.invitation_company_assignments ica
  WHERE ica.tenant_id = v_inv.tenant_id AND ica.invitation_id = v_inv.id
  ON CONFLICT DO NOTHING;

  INSERT INTO app.department_memberships (tenant_id, company_id, company_membership_id, department_id, status)
  SELECT
    ica.tenant_id,
    ica.company_id,
    cm.id,
    ica.department_id,
    'active'
  FROM app.invitation_company_assignments ica
  INNER JOIN app.company_memberships cm
    ON cm.tenant_id = ica.tenant_id
    AND cm.tenant_membership_id = v_membership_id
    AND cm.company_id = ica.company_id
  WHERE ica.tenant_id = v_inv.tenant_id
    AND ica.invitation_id = v_inv.id
    AND ica.department_id IS NOT NULL
  ON CONFLICT DO NOTHING;

  INSERT INTO app.role_assignments (
    tenant_id,
    tenant_membership_id,
    role_id,
    scope_type,
    company_id,
    department_id,
    status,
    granted_by_user_id
  )
  SELECT
    ira.tenant_id,
    v_membership_id,
    ira.role_id,
    ira.scope_type,
    ira.company_id,
    ira.department_id,
    'active',
    v_inv.invited_by_user_id
  FROM app.invitation_role_assignments ira
  INNER JOIN app.roles r
    ON r.tenant_id = ira.tenant_id
    AND r.id = ira.role_id
    AND r.status = 'active'
  WHERE ira.tenant_id = v_inv.tenant_id AND ira.invitation_id = v_inv.id
  ON CONFLICT DO NOTHING;

  UPDATE app.invitations
  SET
    status = 'accepted',
    accepted_at = now(),
    accepted_by_user_id = v_profile.id,
    updated_at = now()
  WHERE id = v_inv.id;

  INSERT INTO audit.events (
    tenant_id,
    actor_user_id,
    actor_type,
    event_type,
    target_entity_type,
    target_entity_id,
    outcome,
    metadata
  ) VALUES (
    v_inv.tenant_id,
    v_profile.id,
    'user',
    'auth.invitation.accepted',
    'invitation',
    v_inv.id::text,
    'success',
    jsonb_build_object('membership_id', v_membership_id)
  );

  user_profile_id := v_profile.id;
  tenant_id := v_inv.tenant_id;
  membership_id := v_membership_id;
  invitation_id := v_inv.id;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION audit.record_security_event(
  p_tenant_id uuid,
  p_actor_user_id uuid,
  p_actor_type text,
  p_event_type text,
  p_target_entity_type text,
  p_target_entity_id text,
  p_outcome text,
  p_correlation_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, audit, app
AS $$
DECLARE
  v_event_id uuid;
BEGIN
  IF p_actor_type NOT IN ('user', 'platform_admin', 'system') THEN
    RAISE EXCEPTION 'Invalid audit actor_type: %', p_actor_type USING ERRCODE = '22023';
  END IF;
  IF p_outcome NOT IN ('success', 'denied', 'failure') THEN
    RAISE EXCEPTION 'Invalid audit outcome: %', p_outcome USING ERRCODE = '22023';
  END IF;
  IF NULLIF(btrim(p_event_type), '') IS NULL OR NULLIF(btrim(p_target_entity_type), '') IS NULL THEN
    RAISE EXCEPTION 'Audit event_type and target_entity_type must be non-empty' USING ERRCODE = '22023';
  END IF;

  IF p_actor_type = 'system' AND p_actor_user_id IS NOT NULL THEN
    RAISE EXCEPTION 'System audit events must not specify actor_user_id' USING ERRCODE = '42501';
  END IF;

  IF p_actor_type = 'user' THEN
    IF p_actor_user_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM app.user_profiles up WHERE up.id = p_actor_user_id
    ) THEN
      RAISE EXCEPTION 'User audit actor_user_id does not resolve to a valid application profile'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_actor_type = 'platform_admin' THEN
    IF p_actor_user_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM app.platform_admin_assignments paa
      WHERE paa.user_profile_id = p_actor_user_id
        AND paa.status = 'active'
        AND paa.platform_role = 'platform_super_admin'
        AND (paa.expires_at IS NULL OR paa.expires_at > now())
    ) THEN
      RAISE EXCEPTION 'Platform admin audit attribution requires an active platform_super_admin assignment'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO audit.events (
    tenant_id,
    actor_user_id,
    actor_type,
    event_type,
    target_entity_type,
    target_entity_id,
    outcome,
    correlation_id,
    metadata
  ) VALUES (
    p_tenant_id,
    p_actor_user_id,
    p_actor_type,
    p_event_type,
    p_target_entity_type,
    p_target_entity_id,
    p_outcome,
    p_correlation_id,
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING id INTO v_event_id;

  RETURN v_event_id;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.get_platform_bootstrap_status() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.lookup_user_identity(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.list_user_workspaces(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.activate_user_profile(uuid, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.record_user_login(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION audit.record_security_event(uuid, uuid, text, text, text, text, text, text, jsonb) FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION app.get_platform_bootstrap_status() FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.lookup_user_identity(uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.list_user_workspaces(uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.activate_user_profile(uuid, text, text, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.record_user_login(uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION audit.record_security_event(uuid, uuid, text, text, text, text, text, text, jsonb) FROM %I', api_role);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.get_platform_bootstrap_status() TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.lookup_user_identity(uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.list_user_workspaces(uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.activate_user_profile(uuid, text, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.record_user_login(uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION audit.record_security_event(uuid, uuid, text, text, text, text, text, text, jsonb) TO v1_docstor_app;
  END IF;
END
$$;