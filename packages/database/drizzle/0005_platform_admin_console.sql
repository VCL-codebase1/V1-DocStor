CREATE TABLE "app"."platform_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email_normalized" text NOT NULL,
	"invited_display_name" text,
	"invited_first_name" text,
	"invited_last_name" text,
	"platform_role" text DEFAULT 'platform_super_admin' NOT NULL,
	"token_hash" text NOT NULL,
	"provider_invitation_ref" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"delivery_status" text DEFAULT 'pending' NOT NULL,
	"delivery_error" text,
	"delivery_attempts" integer DEFAULT 0 NOT NULL,
	"last_delivery_attempt_at" timestamp with time zone,
	"invitation_message" text,
	"invited_by_user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"accepted_by_user_id" uuid,
	"revoked_at" timestamp with time zone,
	"revoked_by_user_id" uuid,
	"revocation_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_invitations_email_normalized_chk" CHECK ("app"."platform_invitations"."email_normalized" = lower(btrim("app"."platform_invitations"."email_normalized")) AND length("app"."platform_invitations"."email_normalized") > 3),
	CONSTRAINT "platform_invitations_role_chk" CHECK ("app"."platform_invitations"."platform_role" = 'platform_super_admin'),
	CONSTRAINT "platform_invitations_status_chk" CHECK ("app"."platform_invitations"."status" IN ('pending', 'accepted', 'expired', 'revoked')),
	CONSTRAINT "platform_invitations_delivery_chk" CHECK ("app"."platform_invitations"."delivery_status" IN ('pending', 'sent', 'failed', 'not_configured', 'reconciled_existing_user')),
	CONSTRAINT "platform_invitations_expiry_after_create_chk" CHECK ("app"."platform_invitations"."expires_at" > "app"."platform_invitations"."created_at")
);
--> statement-breakpoint
CREATE TABLE "app"."platform_settings" (
	"singleton_key" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"default_tenant_quota_gb" integer DEFAULT 50 NOT NULL,
	"invitation_expiry_hours" integer DEFAULT 72 NOT NULL,
	"privileged_idle_timeout_minutes" integer DEFAULT 30 NOT NULL,
	"privileged_max_session_hours" integer DEFAULT 12 NOT NULL,
	"step_up_max_age_minutes" integer DEFAULT 15 NOT NULL,
	"updated_by_user_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_settings_singleton_chk" CHECK ("app"."platform_settings"."singleton_key" = true),
	CONSTRAINT "platform_settings_quota_chk" CHECK ("app"."platform_settings"."default_tenant_quota_gb" BETWEEN 1 AND 100000),
	CONSTRAINT "platform_settings_expiry_chk" CHECK ("app"."platform_settings"."invitation_expiry_hours" BETWEEN 1 AND 336),
	CONSTRAINT "platform_settings_idle_chk" CHECK ("app"."platform_settings"."privileged_idle_timeout_minutes" BETWEEN 5 AND 1440),
	CONSTRAINT "platform_settings_max_session_chk" CHECK ("app"."platform_settings"."privileged_max_session_hours" BETWEEN 1 AND 72),
	CONSTRAINT "platform_settings_step_up_chk" CHECK ("app"."platform_settings"."step_up_max_age_minutes" BETWEEN 1 AND 60)
);
--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD COLUMN "delivery_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD COLUMN "delivery_error" text;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD COLUMN "delivery_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD COLUMN "last_delivery_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD COLUMN "invitation_message" text;--> statement-breakpoint
ALTER TABLE "app"."platform_invitations" ADD CONSTRAINT "platform_invitations_invited_by_user_id_user_profiles_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."platform_invitations" ADD CONSTRAINT "platform_invitations_accepted_by_user_id_user_profiles_id_fk" FOREIGN KEY ("accepted_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."platform_invitations" ADD CONSTRAINT "platform_invitations_revoked_by_user_id_user_profiles_id_fk" FOREIGN KEY ("revoked_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."platform_settings" ADD CONSTRAINT "platform_settings_updated_by_user_id_user_profiles_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "app"."user_profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "platform_invitations_token_hash_uq" ON "app"."platform_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "platform_invitations_pending_email_uq" ON "app"."platform_invitations" USING btree ("email_normalized") WHERE "app"."platform_invitations"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "platform_invitations_status_idx" ON "app"."platform_invitations" USING btree ("status","created_at");--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_delivery_chk" CHECK ("app"."invitations"."delivery_status" IN ('pending', 'sent', 'failed', 'not_configured', 'reconciled_existing_user'));
--> statement-breakpoint

-- =============================================================================
-- PROMPT-005: Platform Administration, Tenant Provisioning, Platform Invitations,
-- Last-Admin Protection, and Branded Email Delivery Tracking
-- =============================================================================

CREATE UNIQUE INDEX IF NOT EXISTS "invitations_pending_tenant_email_uq"
  ON "app"."invitations" ("tenant_id", "email_normalized")
  WHERE "app"."invitations"."status" = 'pending';
--> statement-breakpoint

INSERT INTO app.platform_settings (singleton_key)
VALUES (true)
ON CONFLICT (singleton_key) DO NOTHING;
--> statement-breakpoint

ALTER TABLE app.platform_invitations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.platform_invitations FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.platform_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.platform_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_migrator') THEN
    CREATE POLICY platform_invitations_migrator_all ON app.platform_invitations
      FOR ALL TO v1_docstor_migrator USING (true) WITH CHECK (true);
    CREATE POLICY platform_settings_migrator_all ON app.platform_settings
      FOR ALL TO v1_docstor_migrator USING (true) WITH CHECK (true);
  END IF;
END
$$;
--> statement-breakpoint

REVOKE ALL ON TABLE app.platform_invitations FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE app.platform_settings FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  restricted_role text;
BEGIN
  FOREACH restricted_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator', 'v1_docstor_app'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = restricted_role) THEN
      EXECUTE format('REVOKE ALL ON TABLE app.platform_invitations FROM %I', restricted_role);
      EXECUTE format('REVOKE ALL ON TABLE app.platform_settings FROM %I', restricted_role);
    END IF;
  END LOOP;
END
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app._assert_platform_super_admin(p_actor_user_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
BEGIN
  IF p_actor_user_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM app.user_profiles up
    INNER JOIN app.platform_admin_assignments paa ON paa.user_profile_id = up.id
    WHERE up.id = p_actor_user_id
      AND up.status = 'active'
      AND paa.status = 'active'
      AND paa.platform_role = 'platform_super_admin'
      AND (paa.expires_at IS NULL OR paa.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'Active platform_super_admin authority is required'
      USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_get_overview(p_actor_user_id uuid)
RETURNS TABLE (
  bootstrap_completed boolean,
  tenant_count bigint,
  active_tenants bigint,
  suspended_tenants bigint,
  active_platform_admins bigint,
  pending_invitations bigint,
  total_allocated_bytes text,
  total_used_bytes text,
  lifecycle_breakdown jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  SELECT
    COALESCE((SELECT pbs.status = 'completed' FROM app.platform_bootstrap_state pbs WHERE pbs.singleton_key = true LIMIT 1), false) AS bootstrap_completed,
    (SELECT count(*) FROM app.tenants) AS tenant_count,
    (SELECT count(*) FROM app.tenants t WHERE t.status = 'active') AS active_tenants,
    (SELECT count(*) FROM app.tenants t WHERE t.status = 'suspended') AS suspended_tenants,
    (
      SELECT count(*)
      FROM app.platform_admin_assignments paa
      INNER JOIN app.user_profiles up ON up.id = paa.user_profile_id
      WHERE paa.status = 'active'
        AND paa.platform_role = 'platform_super_admin'
        AND (paa.expires_at IS NULL OR paa.expires_at > now())
        AND up.status = 'active'
    ) AS active_platform_admins,
    (
      (SELECT count(*) FROM app.platform_invitations pi WHERE pi.status = 'pending' AND pi.expires_at > now()) +
      (SELECT count(*) FROM app.invitations inv WHERE inv.status = 'pending' AND inv.expires_at > now())
    ) AS pending_invitations,
    COALESCE((SELECT sum(tsu.allocated_quota_bytes)::text FROM app.tenant_storage_usage tsu), '0') AS total_allocated_bytes,
    COALESCE((SELECT sum(tsu.used_bytes)::text FROM app.tenant_storage_usage tsu), '0') AS total_used_bytes,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('status', s.status, 'count', s.cnt) ORDER BY s.status)
      FROM (SELECT t.status, count(*)::int AS cnt FROM app.tenants t GROUP BY t.status) s
    ), '[]'::jsonb) AS lifecycle_breakdown;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_list_tenants(
  p_actor_user_id uuid,
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  display_name text,
  legal_name text,
  slug text,
  tenant_type text,
  status text,
  country_code text,
  timezone text,
  locale text,
  allocated_quota_bytes text,
  used_bytes text,
  active_member_count bigint,
  pending_admin_invitations bigint,
  created_at timestamptz,
  updated_at timestamptz,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
DECLARE
  v_search text := NULLIF(btrim(p_search), '');
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  WITH filtered AS (
    SELECT
      t.id,
      t.display_name,
      t.legal_name,
      t.slug,
      t.tenant_type,
      t.status,
      t.country_code,
      t.timezone,
      t.locale,
      COALESCE(tsu.allocated_quota_bytes, 0)::text AS allocated_quota_bytes,
      COALESCE(tsu.used_bytes, 0)::text AS used_bytes,
      (SELECT count(*) FROM app.tenant_memberships tm WHERE tm.tenant_id = t.id AND tm.status = 'active') AS active_member_count,
      (SELECT count(*) FROM app.invitations inv WHERE inv.tenant_id = t.id AND inv.status = 'pending' AND inv.expires_at > now()) AS pending_admin_invitations,
      t.created_at,
      t.updated_at
    FROM app.tenants t
    LEFT JOIN app.tenant_storage_usage tsu ON tsu.tenant_id = t.id
    WHERE (p_status IS NULL OR t.status = p_status)
      AND (
        v_search IS NULL
        OR t.display_name ILIKE '%' || v_search || '%'
        OR t.legal_name ILIKE '%' || v_search || '%'
        OR t.slug ILIKE '%' || v_search || '%'
      )
  )
  SELECT f.*, count(*) OVER () AS total_count
  FROM filtered f
  ORDER BY f.created_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_get_tenant(
  p_actor_user_id uuid,
  p_tenant_id uuid
)
RETURNS TABLE (
  id uuid,
  display_name text,
  legal_name text,
  slug text,
  tenant_type text,
  status text,
  country_code text,
  timezone text,
  locale text,
  allocated_quota_bytes text,
  used_bytes text,
  active_member_count bigint,
  pending_admin_invitations bigint,
  session_timeout_minutes integer,
  mfa_required boolean,
  default_review_cycle_days integer,
  branding_config jsonb,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  SELECT
    t.id,
    t.display_name,
    t.legal_name,
    t.slug,
    t.tenant_type,
    t.status,
    t.country_code,
    t.timezone,
    t.locale,
    COALESCE(tsu.allocated_quota_bytes, 0)::text AS allocated_quota_bytes,
    COALESCE(tsu.used_bytes, 0)::text AS used_bytes,
    (SELECT count(*) FROM app.tenant_memberships tm WHERE tm.tenant_id = t.id AND tm.status = 'active') AS active_member_count,
    (SELECT count(*) FROM app.invitations inv WHERE inv.tenant_id = t.id AND inv.status = 'pending' AND inv.expires_at > now()) AS pending_admin_invitations,
    COALESCE(ts.session_timeout_minutes, 480) AS session_timeout_minutes,
    COALESCE(ts.mfa_required, true) AS mfa_required,
    COALESCE(ts.default_review_cycle_days, 365) AS default_review_cycle_days,
    COALESCE(ts.branding_config, '{}'::jsonb) AS branding_config,
    t.created_at,
    t.updated_at
  FROM app.tenants t
  LEFT JOIN app.tenant_storage_usage tsu ON tsu.tenant_id = t.id
  LEFT JOIN app.tenant_settings ts ON ts.tenant_id = t.id
  WHERE t.id = p_tenant_id
  LIMIT 1;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_create_tenant(
  p_actor_user_id uuid,
  p_display_name text,
  p_legal_name text,
  p_slug text,
  p_tenant_type text,
  p_country_code text,
  p_timezone text,
  p_locale text,
  p_allocated_quota_bytes bigint,
  p_mfa_required boolean,
  p_session_timeout_minutes integer,
  p_default_review_cycle_days integer,
  p_branding_config jsonb,
  p_role_templates jsonb,
  p_correlation_id text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_tenant_id uuid;
  v_role jsonb;
  v_role_id uuid;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  INSERT INTO app.tenants (
    display_name,
    legal_name,
    slug,
    tenant_type,
    status,
    country_code,
    timezone,
    locale
  ) VALUES (
    btrim(p_display_name),
    btrim(p_legal_name),
    lower(btrim(p_slug)),
    p_tenant_type,
    'active',
    upper(btrim(p_country_code)),
    btrim(p_timezone),
    btrim(p_locale)
  )
  RETURNING id INTO v_tenant_id;

  INSERT INTO app.tenant_settings (
    tenant_id,
    branding_config,
    session_timeout_minutes,
    mfa_required,
    default_review_cycle_days
  ) VALUES (
    v_tenant_id,
    COALESCE(p_branding_config, '{}'::jsonb),
    p_session_timeout_minutes,
    p_mfa_required,
    p_default_review_cycle_days
  );

  INSERT INTO app.tenant_storage_usage (
    tenant_id,
    allocated_quota_bytes,
    used_bytes,
    reserved_bytes,
    last_reconciled_at
  ) VALUES (
    v_tenant_id,
    p_allocated_quota_bytes,
    0,
    0,
    now()
  );

  FOR v_role IN SELECT * FROM jsonb_array_elements(COALESCE(p_role_templates, '[]'::jsonb)) LOOP
    INSERT INTO app.roles (
      tenant_id,
      code,
      name,
      description,
      is_system_template,
      status
    ) VALUES (
      v_tenant_id,
      v_role->>'code',
      v_role->>'name',
      v_role->>'description',
      true,
      'active'
    )
    RETURNING id INTO v_role_id;

    INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
    SELECT v_tenant_id, v_role_id, p_code.value
    FROM jsonb_array_elements_text(v_role->'permissions') AS p_code(value)
    INNER JOIN app.permissions perm ON perm.code = p_code.value AND perm.status = 'active'
    ON CONFLICT DO NOTHING;
  END LOOP;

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
    v_tenant_id,
    p_actor_user_id,
    'platform_admin',
    'platform.tenant.created',
    'tenant',
    v_tenant_id::text,
    'success',
    p_correlation_id,
    jsonb_build_object(
      'slug', lower(btrim(p_slug)),
      'tenant_type', p_tenant_type,
      'allocated_quota_bytes', p_allocated_quota_bytes::text
    )
  );

  RETURN v_tenant_id;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_update_tenant(
  p_actor_user_id uuid,
  p_tenant_id uuid,
  p_display_name text DEFAULT NULL,
  p_legal_name text DEFAULT NULL,
  p_country_code text DEFAULT NULL,
  p_timezone text DEFAULT NULL,
  p_locale text DEFAULT NULL,
  p_allocated_quota_bytes bigint DEFAULT NULL,
  p_session_timeout_minutes integer DEFAULT NULL,
  p_default_review_cycle_days integer DEFAULT NULL,
  p_correlation_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_exists boolean;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  SELECT EXISTS(SELECT 1 FROM app.tenants t WHERE t.id = p_tenant_id) INTO v_exists;
  IF NOT v_exists THEN
    RAISE EXCEPTION 'Tenant not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE app.tenants t
  SET
    display_name = COALESCE(NULLIF(btrim(p_display_name), ''), t.display_name),
    legal_name = COALESCE(NULLIF(btrim(p_legal_name), ''), t.legal_name),
    country_code = COALESCE(upper(NULLIF(btrim(p_country_code), '')), t.country_code),
    timezone = COALESCE(NULLIF(btrim(p_timezone), ''), t.timezone),
    locale = COALESCE(NULLIF(btrim(p_locale), ''), t.locale),
    version = t.version + 1,
    updated_at = now()
  WHERE t.id = p_tenant_id;

  IF p_allocated_quota_bytes IS NOT NULL THEN
    UPDATE app.tenant_storage_usage tsu
    SET
      allocated_quota_bytes = p_allocated_quota_bytes,
      version = tsu.version + 1,
      updated_at = now()
    WHERE tsu.tenant_id = p_tenant_id;
  END IF;

  IF p_session_timeout_minutes IS NOT NULL OR p_default_review_cycle_days IS NOT NULL THEN
    UPDATE app.tenant_settings ts
    SET
      session_timeout_minutes = COALESCE(p_session_timeout_minutes, ts.session_timeout_minutes),
      default_review_cycle_days = COALESCE(p_default_review_cycle_days, ts.default_review_cycle_days),
      version = ts.version + 1,
      updated_at = now()
    WHERE ts.tenant_id = p_tenant_id;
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
    'platform_admin',
    'platform.tenant.updated',
    'tenant',
    p_tenant_id::text,
    'success',
    p_correlation_id,
    jsonb_build_object('quota_updated', p_allocated_quota_bytes IS NOT NULL)
  );
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_transition_tenant_status(
  p_actor_user_id uuid,
  p_tenant_id uuid,
  p_target_status text,
  p_reason text,
  p_correlation_id text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_current_status text;
  v_event_type text;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  SELECT t.status INTO v_current_status
  FROM app.tenants t
  WHERE t.id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_target_status NOT IN ('active', 'suspended', 'archived') THEN
    RAISE EXCEPTION 'Unsupported tenant lifecycle transition target: %', p_target_status USING ERRCODE = '22023';
  END IF;

  IF v_current_status = 'archived' THEN
    RAISE EXCEPTION 'Archived tenants cannot be modified or reactivated' USING ERRCODE = '42501';
  END IF;

  IF p_target_status = 'active' AND v_current_status <> 'suspended' THEN
    RAISE EXCEPTION 'Only suspended tenants can be reactivated' USING ERRCODE = '22023';
  END IF;

  UPDATE app.tenants t
  SET
    status = p_target_status,
    version = t.version + 1,
    updated_at = now()
  WHERE t.id = p_tenant_id;

  v_event_type := CASE p_target_status
    WHEN 'suspended' THEN 'platform.tenant.suspended'
    WHEN 'active' THEN 'platform.tenant.reactivated'
    ELSE 'platform.tenant.archived'
  END;

  INSERT INTO audit.events (
    tenant_id,
    actor_user_id,
    actor_type,
    event_type,
    target_entity_type,
    target_entity_id,
    outcome,
    correlation_id,
    before_state,
    after_state,
    metadata
  ) VALUES (
    p_tenant_id,
    p_actor_user_id,
    'platform_admin',
    v_event_type,
    'tenant',
    p_tenant_id::text,
    'success',
    p_correlation_id,
    jsonb_build_object('status', v_current_status),
    jsonb_build_object('status', p_target_status),
    jsonb_build_object('reason', p_reason)
  );

  RETURN p_target_status;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_list_administrators(
  p_actor_user_id uuid,
  p_search text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  assignment_id uuid,
  user_profile_id uuid,
  auth_user_id uuid,
  display_name text,
  account_status text,
  platform_role text,
  assignment_status text,
  granted_at timestamptz,
  last_login_at timestamptz,
  revoked_at timestamptz,
  revocation_reason text,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
DECLARE
  v_search text := NULLIF(btrim(p_search), '');
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  WITH filtered AS (
    SELECT
      paa.id AS assignment_id,
      up.id AS user_profile_id,
      up.auth_user_id,
      up.display_name,
      up.status AS account_status,
      paa.platform_role,
      paa.status AS assignment_status,
      paa.granted_at,
      up.last_login_at,
      paa.revoked_at,
      paa.revocation_reason
    FROM app.platform_admin_assignments paa
    INNER JOIN app.user_profiles up ON up.id = paa.user_profile_id
    WHERE (p_status IS NULL OR paa.status = p_status)
      AND (v_search IS NULL OR up.display_name ILIKE '%' || v_search || '%')
  )
  SELECT f.*, count(*) OVER () AS total_count
  FROM filtered f
  ORDER BY f.granted_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_get_administrator(
  p_actor_user_id uuid,
  p_assignment_id uuid
)
RETURNS TABLE (
  assignment_id uuid,
  user_profile_id uuid,
  auth_user_id uuid,
  display_name text,
  account_status text,
  platform_role text,
  assignment_status text,
  granted_at timestamptz,
  last_login_at timestamptz,
  revoked_at timestamptz,
  revocation_reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  SELECT
    paa.id AS assignment_id,
    up.id AS user_profile_id,
    up.auth_user_id,
    up.display_name,
    up.status AS account_status,
    paa.platform_role,
    paa.status AS assignment_status,
    paa.granted_at,
    up.last_login_at,
    paa.revoked_at,
    paa.revocation_reason
  FROM app.platform_admin_assignments paa
  INNER JOIN app.user_profiles up ON up.id = paa.user_profile_id
  WHERE paa.id = p_assignment_id
  LIMIT 1;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_transition_admin_assignment(
  p_actor_user_id uuid,
  p_assignment_id uuid,
  p_action text,
  p_reason text,
  p_correlation_id text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_target app.platform_admin_assignments%ROWTYPE;
  v_remaining_eligible integer;
  v_new_status text;
  v_event_type text;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  IF p_action NOT IN ('suspend', 'reactivate', 'revoke') THEN
    RAISE EXCEPTION 'Unsupported admin action: %', p_action USING ERRCODE = '22023';
  END IF;

  -- Serialise concurrent admin privilege mutations to guarantee the last-admin invariant.
  PERFORM pg_advisory_xact_lock(947261005);

  SELECT * INTO v_target
  FROM app.platform_admin_assignments paa
  WHERE paa.id = p_assignment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Platform administrator assignment not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_target.platform_role <> 'platform_super_admin' THEN
    RAISE EXCEPTION 'Only platform_super_admin assignments are supported' USING ERRCODE = '42501';
  END IF;

  IF v_target.status = 'revoked' THEN
    RAISE EXCEPTION 'Revoked platform administrator assignments cannot be modified' USING ERRCODE = '42501';
  END IF;

  IF p_action IN ('suspend', 'revoke') THEN
    -- Lock all eligible active super admins so concurrent requests cannot drop count to zero.
    PERFORM 1
    FROM app.platform_admin_assignments paa
    WHERE paa.platform_role = 'platform_super_admin'
      AND paa.status = 'active'
    FOR UPDATE;

    SELECT count(*)::int INTO v_remaining_eligible
    FROM app.platform_admin_assignments paa
    INNER JOIN app.user_profiles up ON up.id = paa.user_profile_id
    WHERE paa.platform_role = 'platform_super_admin'
      AND paa.status = 'active'
      AND (paa.expires_at IS NULL OR paa.expires_at > now())
      AND up.status = 'active'
      AND paa.id <> p_assignment_id;

    IF v_remaining_eligible < 1 THEN
      RAISE EXCEPTION 'LAST_PLATFORM_ADMIN_PROTECTED: Cannot suspend or revoke the last eligible active Platform Super Administrator'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_action = 'reactivate' AND v_target.status <> 'suspended' THEN
    RAISE EXCEPTION 'Only suspended assignments can be reactivated' USING ERRCODE = '22023';
  END IF;

  v_new_status := CASE p_action
    WHEN 'suspend' THEN 'suspended'
    WHEN 'reactivate' THEN 'active'
    ELSE 'revoked'
  END;

  UPDATE app.platform_admin_assignments paa
  SET
    status = v_new_status,
    revoked_at = CASE WHEN p_action = 'revoke' THEN now() ELSE NULL END,
    revoked_by_user_id = CASE WHEN p_action = 'revoke' THEN p_actor_user_id ELSE NULL END,
    revocation_reason = CASE WHEN p_action IN ('suspend', 'revoke') THEN p_reason ELSE NULL END,
    updated_at = now()
  WHERE paa.id = p_assignment_id;

  v_event_type := CASE p_action
    WHEN 'suspend' THEN 'platform.admin.suspended'
    WHEN 'reactivate' THEN 'platform.admin.reactivated'
    ELSE 'platform.admin.revoked'
  END;

  INSERT INTO audit.events (
    tenant_id,
    actor_user_id,
    actor_type,
    event_type,
    target_entity_type,
    target_entity_id,
    outcome,
    correlation_id,
    before_state,
    after_state,
    metadata
  ) VALUES (
    NULL,
    p_actor_user_id,
    'platform_admin',
    v_event_type,
    'platform_admin_assignment',
    p_assignment_id::text,
    'success',
    p_correlation_id,
    jsonb_build_object('status', v_target.status),
    jsonb_build_object('status', v_new_status),
    jsonb_build_object('reason', p_reason, 'target_user_profile_id', v_target.user_profile_id)
  );

  RETURN v_new_status;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_create_admin_invitation(
  p_actor_user_id uuid,
  p_email_normalized text,
  p_display_name text,
  p_first_name text,
  p_last_name text,
  p_token_hash text,
  p_message text,
  p_expires_at timestamptz,
  p_correlation_id text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_email text := lower(btrim(p_email_normalized));
  v_inv_id uuid;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  UPDATE app.platform_invitations pi
  SET status = 'expired', updated_at = now()
  WHERE pi.email_normalized = v_email
    AND pi.status = 'pending'
    AND pi.expires_at <= now();

  IF EXISTS (
    SELECT 1
    FROM app.platform_invitations pi
    WHERE pi.email_normalized = v_email
      AND pi.status = 'pending'
      AND pi.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_PENDING_INVITATION: An active pending platform invitation already exists for this email'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO app.platform_invitations (
    email_normalized,
    invited_display_name,
    invited_first_name,
    invited_last_name,
    platform_role,
    token_hash,
    status,
    delivery_status,
    invitation_message,
    invited_by_user_id,
    expires_at
  ) VALUES (
    v_email,
    NULLIF(btrim(p_display_name), ''),
    NULLIF(btrim(p_first_name), ''),
    NULLIF(btrim(p_last_name), ''),
    'platform_super_admin',
    p_token_hash,
    'pending',
    'pending',
    NULLIF(btrim(p_message), ''),
    p_actor_user_id,
    p_expires_at
  )
  RETURNING id INTO v_inv_id;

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
    NULL,
    p_actor_user_id,
    'platform_admin',
    'platform.admin.invited',
    'platform_invitation',
    v_inv_id::text,
    'success',
    p_correlation_id,
    jsonb_build_object('platform_role', 'platform_super_admin', 'recipient_domain', split_part(v_email, '@', 2))
  );

  RETURN v_inv_id;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_create_tenant_admin_invitation(
  p_actor_user_id uuid,
  p_tenant_id uuid,
  p_email_normalized text,
  p_display_name text,
  p_token_hash text,
  p_message text,
  p_expires_at timestamptz,
  p_correlation_id text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_email text := lower(btrim(p_email_normalized));
  v_tenant_status text;
  v_tenant_admin_role_id uuid;
  v_inv_id uuid;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  SELECT t.status INTO v_tenant_status
  FROM app.tenants t
  WHERE t.id = p_tenant_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_tenant_status NOT IN ('active', 'provisioning') THEN
    RAISE EXCEPTION 'Cannot invite tenant administrator for % tenant', v_tenant_status USING ERRCODE = '42501';
  END IF;

  SELECT r.id INTO v_tenant_admin_role_id
  FROM app.roles r
  WHERE r.tenant_id = p_tenant_id
    AND r.code = 'tenant_admin'
    AND r.status = 'active'
  LIMIT 1;

  IF v_tenant_admin_role_id IS NULL THEN
    RAISE EXCEPTION 'Tenant administrator role template not provisioned for tenant' USING ERRCODE = 'P0002';
  END IF;

  UPDATE app.invitations inv
  SET status = 'expired', updated_at = now()
  WHERE inv.tenant_id = p_tenant_id
    AND inv.email_normalized = v_email
    AND inv.status = 'pending'
    AND inv.expires_at <= now();

  IF EXISTS (
    SELECT 1
    FROM app.invitations inv
    WHERE inv.tenant_id = p_tenant_id
      AND inv.email_normalized = v_email
      AND inv.status = 'pending'
      AND inv.expires_at > now()
  ) THEN
    RAISE EXCEPTION 'DUPLICATE_PENDING_INVITATION: An active pending tenant invitation already exists for this email'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO app.invitations (
    tenant_id,
    email_normalized,
    invited_display_name,
    membership_type,
    token_hash,
    status,
    delivery_status,
    invitation_message,
    invited_by_user_id,
    expires_at
  ) VALUES (
    p_tenant_id,
    v_email,
    NULLIF(btrim(p_display_name), ''),
    'employee',
    p_token_hash,
    'pending',
    'pending',
    NULLIF(btrim(p_message), ''),
    p_actor_user_id,
    p_expires_at
  )
  RETURNING id INTO v_inv_id;

  INSERT INTO app.invitation_role_assignments (
    tenant_id,
    invitation_id,
    role_id,
    scope_type
  ) VALUES (
    p_tenant_id,
    v_inv_id,
    v_tenant_admin_role_id,
    'tenant'
  );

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
    'platform_admin',
    'platform.tenant_admin.invited',
    'invitation',
    v_inv_id::text,
    'success',
    p_correlation_id,
    jsonb_build_object('role_code', 'tenant_admin', 'recipient_domain', split_part(v_email, '@', 2))
  );

  RETURN v_inv_id;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_update_invitation_delivery(
  p_actor_user_id uuid,
  p_scope text,
  p_invitation_id uuid,
  p_delivery_status text,
  p_provider_ref text DEFAULT NULL,
  p_delivery_error text DEFAULT NULL,
  p_correlation_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_tenant_id uuid := NULL;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  IF p_scope = 'platform' THEN
    UPDATE app.platform_invitations pi
    SET
      delivery_status = p_delivery_status,
      provider_invitation_ref = COALESCE(NULLIF(btrim(p_provider_ref), ''), pi.provider_invitation_ref),
      delivery_error = NULLIF(btrim(p_delivery_error), ''),
      delivery_attempts = pi.delivery_attempts + 1,
      last_delivery_attempt_at = now(),
      updated_at = now()
    WHERE pi.id = p_invitation_id;
  ELSE
    UPDATE app.invitations inv
    SET
      delivery_status = p_delivery_status,
      provider_invitation_ref = COALESCE(NULLIF(btrim(p_provider_ref), ''), inv.provider_invitation_ref),
      delivery_error = NULLIF(btrim(p_delivery_error), ''),
      delivery_attempts = inv.delivery_attempts + 1,
      last_delivery_attempt_at = now(),
      updated_at = now()
    WHERE inv.id = p_invitation_id
    RETURNING inv.tenant_id INTO v_tenant_id;
  END IF;

  IF p_delivery_status = 'failed' THEN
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
      v_tenant_id,
      p_actor_user_id,
      'platform_admin',
      'platform.email.delivery_failed',
      CASE WHEN p_scope = 'platform' THEN 'platform_invitation' ELSE 'invitation' END,
      p_invitation_id::text,
      'failure',
      p_correlation_id,
      jsonb_build_object('error', left(COALESCE(p_delivery_error, 'Delivery failed'), 240))
    );
  END IF;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_list_invitations(
  p_actor_user_id uuid,
  p_scope text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_tenant_id uuid DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  scope text,
  tenant_id uuid,
  tenant_name text,
  email_normalized text,
  invited_display_name text,
  intended_role text,
  status text,
  delivery_status text,
  delivery_error text,
  delivery_attempts integer,
  invited_by_display_name text,
  expires_at timestamptz,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
DECLARE
  v_search text := NULLIF(btrim(p_search), '');
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  WITH combined AS (
    SELECT
      pi.id,
      'platform'::text AS scope,
      NULL::uuid AS tenant_id,
      NULL::text AS tenant_name,
      pi.email_normalized,
      pi.invited_display_name,
      pi.platform_role AS intended_role,
      CASE WHEN pi.status = 'pending' AND pi.expires_at <= now() THEN 'expired' ELSE pi.status END AS status,
      pi.delivery_status,
      pi.delivery_error,
      pi.delivery_attempts,
      up.display_name AS invited_by_display_name,
      pi.expires_at,
      pi.accepted_at,
      pi.revoked_at,
      pi.created_at
    FROM app.platform_invitations pi
    INNER JOIN app.user_profiles up ON up.id = pi.invited_by_user_id

    UNION ALL

    SELECT
      inv.id,
      'tenant'::text AS scope,
      inv.tenant_id,
      t.display_name AS tenant_name,
      inv.email_normalized,
      inv.invited_display_name,
      COALESCE(
        (SELECT r.code FROM app.invitation_role_assignments ira INNER JOIN app.roles r ON r.id = ira.role_id WHERE ira.invitation_id = inv.id LIMIT 1),
        'tenant_admin'
      ) AS intended_role,
      CASE WHEN inv.status = 'pending' AND inv.expires_at <= now() THEN 'expired' ELSE inv.status END AS status,
      inv.delivery_status,
      inv.delivery_error,
      inv.delivery_attempts,
      up.display_name AS invited_by_display_name,
      inv.expires_at,
      inv.accepted_at,
      inv.revoked_at,
      inv.created_at
    FROM app.invitations inv
    INNER JOIN app.tenants t ON t.id = inv.tenant_id
    INNER JOIN app.user_profiles up ON up.id = inv.invited_by_user_id
  ),
  filtered AS (
    SELECT c.*
    FROM combined c
    WHERE (p_scope IS NULL OR c.scope = p_scope)
      AND (p_status IS NULL OR c.status = p_status)
      AND (p_tenant_id IS NULL OR c.tenant_id = p_tenant_id)
      AND (
        v_search IS NULL
        OR c.email_normalized ILIKE '%' || v_search || '%'
        OR COALESCE(c.invited_display_name, '') ILIKE '%' || v_search || '%'
      )
  )
  SELECT f.*, count(*) OVER () AS total_count
  FROM filtered f
  ORDER BY f.created_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_prepare_resend_invitation(
  p_actor_user_id uuid,
  p_invitation_id uuid,
  p_new_token_hash text,
  p_new_expires_at timestamptz,
  p_correlation_id text DEFAULT NULL
)
RETURNS TABLE (
  scope text,
  tenant_id uuid,
  tenant_name text,
  email_normalized text,
  invited_display_name text,
  intended_role text,
  invitation_message text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_pi app.platform_invitations%ROWTYPE;
  v_ti app.invitations%ROWTYPE;
  v_t_name text;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  SELECT * INTO v_pi
  FROM app.platform_invitations pi
  WHERE pi.id = p_invitation_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_pi.status IN ('accepted', 'revoked') THEN
      RAISE EXCEPTION 'Cannot resend % invitation', v_pi.status USING ERRCODE = '42501';
    END IF;

    UPDATE app.platform_invitations pi
    SET
      status = 'pending',
      token_hash = p_new_token_hash,
      expires_at = p_new_expires_at,
      updated_at = now()
    WHERE pi.id = p_invitation_id;

    INSERT INTO audit.events (
      tenant_id, actor_user_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, correlation_id, metadata
    ) VALUES (
      NULL, p_actor_user_id, 'platform_admin', 'platform.invitation.resent', 'platform_invitation', p_invitation_id::text, 'success', p_correlation_id, '{}'::jsonb
    );

    scope := 'platform';
    tenant_id := NULL;
    tenant_name := NULL;
    email_normalized := v_pi.email_normalized;
    invited_display_name := v_pi.invited_display_name;
    intended_role := v_pi.platform_role;
    invitation_message := v_pi.invitation_message;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT * INTO v_ti
  FROM app.invitations inv
  WHERE inv.id = p_invitation_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_ti.status IN ('accepted', 'revoked') THEN
    RAISE EXCEPTION 'Cannot resend % invitation', v_ti.status USING ERRCODE = '42501';
  END IF;

  SELECT t.display_name INTO v_t_name FROM app.tenants t WHERE t.id = v_ti.tenant_id;

  UPDATE app.invitations inv
  SET
    status = 'pending',
    token_hash = p_new_token_hash,
    expires_at = p_new_expires_at,
    updated_at = now()
  WHERE inv.id = p_invitation_id;

  INSERT INTO audit.events (
    tenant_id, actor_user_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, correlation_id, metadata
  ) VALUES (
    v_ti.tenant_id, p_actor_user_id, 'platform_admin', 'platform.invitation.resent', 'invitation', p_invitation_id::text, 'success', p_correlation_id, '{}'::jsonb
  );

  scope := 'tenant';
  tenant_id := v_ti.tenant_id;
  tenant_name := v_t_name;
  email_normalized := v_ti.email_normalized;
  invited_display_name := v_ti.invited_display_name;
  intended_role := 'tenant_admin';
  invitation_message := v_ti.invitation_message;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_revoke_invitation(
  p_actor_user_id uuid,
  p_invitation_id uuid,
  p_reason text,
  p_correlation_id text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_pi app.platform_invitations%ROWTYPE;
  v_ti app.invitations%ROWTYPE;
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  SELECT * INTO v_pi FROM app.platform_invitations pi WHERE pi.id = p_invitation_id FOR UPDATE;
  IF FOUND THEN
    IF v_pi.status <> 'pending' THEN
      RAISE EXCEPTION 'Only pending invitations can be revoked' USING ERRCODE = '42501';
    END IF;
    UPDATE app.platform_invitations pi
    SET status = 'revoked', revoked_at = now(), revoked_by_user_id = p_actor_user_id, revocation_reason = p_reason, updated_at = now()
    WHERE pi.id = p_invitation_id;

    INSERT INTO audit.events (
      tenant_id, actor_user_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, correlation_id, metadata
    ) VALUES (
      NULL, p_actor_user_id, 'platform_admin', 'platform.invitation.revoked', 'platform_invitation', p_invitation_id::text, 'success', p_correlation_id, jsonb_build_object('reason', p_reason)
    );
    RETURN 'platform';
  END IF;

  SELECT * INTO v_ti FROM app.invitations inv WHERE inv.id = p_invitation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = 'P0002';
  END IF;
  IF v_ti.status <> 'pending' THEN
    RAISE EXCEPTION 'Only pending invitations can be revoked' USING ERRCODE = '42501';
  END IF;

  UPDATE app.invitations inv
  SET status = 'revoked', revoked_at = now(), revoked_by_user_id = p_actor_user_id, revocation_reason = p_reason, updated_at = now()
  WHERE inv.id = p_invitation_id;

  INSERT INTO audit.events (
    tenant_id, actor_user_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, correlation_id, metadata
  ) VALUES (
    v_ti.tenant_id, p_actor_user_id, 'platform_admin', 'platform.invitation.revoked', 'invitation', p_invitation_id::text, 'success', p_correlation_id, jsonb_build_object('reason', p_reason)
  );
  RETURN 'tenant';
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.accept_platform_invitation(
  p_auth_user_id uuid,
  p_email_normalized text,
  p_display_name text DEFAULT NULL,
  p_first_name text DEFAULT NULL,
  p_last_name text DEFAULT NULL,
  p_invitation_id uuid DEFAULT NULL
)
RETURNS TABLE (
  user_profile_id uuid,
  assignment_id uuid,
  invitation_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
DECLARE
  v_email text := lower(btrim(p_email_normalized));
  v_inv app.platform_invitations%ROWTYPE;
  v_profile app.user_profiles%ROWTYPE;
  v_assignment_id uuid;
  v_effective_display_name text;
BEGIN
  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Authenticated user ID is required for platform invitation acceptance' USING ERRCODE = '22023';
  END IF;
  IF v_email IS NULL OR length(v_email) <= 3 THEN
    RAISE EXCEPTION 'Valid normalised email is required' USING ERRCODE = '22023';
  END IF;

  SELECT pi.* INTO v_inv
  FROM app.platform_invitations pi
  WHERE pi.email_normalized = v_email
    AND pi.status = 'pending'
    AND pi.revoked_at IS NULL
    AND pi.accepted_at IS NULL
    AND pi.expires_at > now()
    AND (p_invitation_id IS NULL OR pi.id = p_invitation_id)
  ORDER BY pi.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No valid pending platform invitation found for this account' USING ERRCODE = 'P0002';
  END IF;

  -- Revalidate that the inviting operator still holds active platform_super_admin authority.
  IF NOT EXISTS (
    SELECT 1
    FROM app.user_profiles issuer_up
    INNER JOIN app.platform_admin_assignments issuer_paa ON issuer_paa.user_profile_id = issuer_up.id
    WHERE issuer_up.id = v_inv.invited_by_user_id
      AND issuer_up.status = 'active'
      AND issuer_paa.status = 'active'
      AND issuer_paa.platform_role = 'platform_super_admin'
      AND (issuer_paa.expires_at IS NULL OR issuer_paa.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'Invitation issuer no longer holds active platform administrator authority' USING ERRCODE = '42501';
  END IF;

  v_effective_display_name := COALESCE(
    NULLIF(btrim(p_display_name), ''),
    NULLIF(btrim(v_inv.invited_display_name), ''),
    split_part(v_email, '@', 1)
  );

  SELECT up.* INTO v_profile
  FROM app.user_profiles up
  WHERE up.auth_user_id = p_auth_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_profile.status IN ('suspended', 'deactivated') THEN
      RAISE EXCEPTION 'Account is % and cannot accept platform invitations', v_profile.status USING ERRCODE = '42501';
    END IF;
    UPDATE app.user_profiles up
    SET
      status = 'active',
      display_name = COALESCE(NULLIF(btrim(p_display_name), ''), v_profile.display_name),
      first_name = COALESCE(NULLIF(btrim(p_first_name), ''), v_profile.first_name),
      last_name = COALESCE(NULLIF(btrim(p_last_name), ''), v_profile.last_name),
      last_login_at = now(),
      updated_at = now()
    WHERE up.id = v_profile.id;
  ELSE
    INSERT INTO app.user_profiles (
      auth_user_id, display_name, first_name, last_name, status, last_login_at
    ) VALUES (
      p_auth_user_id, v_effective_display_name, NULLIF(btrim(p_first_name), ''), NULLIF(btrim(p_last_name), ''), 'active', now()
    )
    RETURNING * INTO v_profile;
  END IF;

  SELECT paa.id INTO v_assignment_id
  FROM app.platform_admin_assignments paa
  WHERE paa.user_profile_id = v_profile.id
    AND paa.platform_role = v_inv.platform_role
    AND paa.status = 'active'
  LIMIT 1;

  IF v_assignment_id IS NULL THEN
    INSERT INTO app.platform_admin_assignments (
      user_profile_id, platform_role, status, granted_by_user_id
    ) VALUES (
      v_profile.id, v_inv.platform_role, 'active', v_inv.invited_by_user_id
    )
    RETURNING id INTO v_assignment_id;
  END IF;

  UPDATE app.platform_invitations pi
  SET status = 'accepted', accepted_at = now(), accepted_by_user_id = v_profile.id, updated_at = now()
  WHERE pi.id = v_inv.id;

  INSERT INTO audit.events (
    tenant_id, actor_user_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, metadata
  ) VALUES (
    NULL, v_profile.id, 'platform_admin', 'platform.invitation.accepted', 'platform_invitation', v_inv.id::text, 'success',
    jsonb_build_object('assignment_id', v_assignment_id, 'platform_role', v_inv.platform_role)
  );

  user_profile_id := v_profile.id;
  assignment_id := v_assignment_id;
  invitation_id := v_inv.id;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_list_audit_events(
  p_actor_user_id uuid,
  p_event_type text DEFAULT NULL,
  p_outcome text DEFAULT NULL,
  p_tenant_id uuid DEFAULT NULL,
  p_from_date timestamptz DEFAULT NULL,
  p_to_date timestamptz DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  tenant_name text,
  actor_user_id uuid,
  actor_display_name text,
  actor_type text,
  event_type text,
  target_entity_type text,
  target_entity_id text,
  outcome text,
  correlation_id text,
  metadata jsonb,
  occurred_at timestamptz,
  total_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
DECLARE
  v_search text := NULLIF(btrim(p_search), '');
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  WITH scoped AS (
    SELECT
      ae.id,
      ae.tenant_id,
      t.display_name AS tenant_name,
      ae.actor_user_id,
      up.display_name AS actor_display_name,
      ae.actor_type,
      ae.event_type,
      ae.target_entity_type,
      ae.target_entity_id,
      ae.outcome,
      ae.correlation_id,
      ae.metadata,
      ae.occurred_at
    FROM audit.events ae
    LEFT JOIN app.tenants t ON t.id = ae.tenant_id
    LEFT JOIN app.user_profiles up ON up.id = ae.actor_user_id
    WHERE ae.target_entity_type NOT IN ('document', 'document_revision', 'folder', 'retention_policy', 'legal_hold')
      AND (ae.tenant_id IS NULL OR ae.event_type LIKE 'platform.%' OR ae.event_type LIKE 'auth.%')
      AND (p_event_type IS NULL OR ae.event_type = p_event_type)
      AND (p_outcome IS NULL OR ae.outcome = p_outcome)
      AND (p_tenant_id IS NULL OR ae.tenant_id = p_tenant_id)
      AND (p_from_date IS NULL OR ae.occurred_at >= p_from_date)
      AND (p_to_date IS NULL OR ae.occurred_at <= p_to_date)
      AND (
        v_search IS NULL
        OR ae.event_type ILIKE '%' || v_search || '%'
        OR COALESCE(up.display_name, '') ILIKE '%' || v_search || '%'
        OR COALESCE(t.display_name, '') ILIKE '%' || v_search || '%'
      )
  )
  SELECT s.*, count(*) OVER () AS total_count
  FROM scoped s
  ORDER BY s.occurred_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 100))
  OFFSET GREATEST(0, p_offset);
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_get_settings(p_actor_user_id uuid)
RETURNS TABLE (
  default_tenant_quota_gb integer,
  invitation_expiry_hours integer,
  privileged_idle_timeout_minutes integer,
  privileged_max_session_hours integer,
  step_up_max_age_minutes integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  RETURN QUERY
  SELECT
    ps.default_tenant_quota_gb,
    ps.invitation_expiry_hours,
    ps.privileged_idle_timeout_minutes,
    ps.privileged_max_session_hours,
    ps.step_up_max_age_minutes,
    ps.updated_at
  FROM app.platform_settings ps
  WHERE ps.singleton_key = true
  LIMIT 1;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.platform_update_settings(
  p_actor_user_id uuid,
  p_default_tenant_quota_gb integer DEFAULT NULL,
  p_invitation_expiry_hours integer DEFAULT NULL,
  p_privileged_idle_timeout_minutes integer DEFAULT NULL,
  p_privileged_max_session_hours integer DEFAULT NULL,
  p_step_up_max_age_minutes integer DEFAULT NULL,
  p_correlation_id text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app, audit
AS $$
#variable_conflict use_column
BEGIN
  PERFORM app._assert_platform_super_admin(p_actor_user_id);

  INSERT INTO app.platform_settings (singleton_key) VALUES (true) ON CONFLICT DO NOTHING;

  UPDATE app.platform_settings ps
  SET
    default_tenant_quota_gb = COALESCE(p_default_tenant_quota_gb, ps.default_tenant_quota_gb),
    invitation_expiry_hours = COALESCE(p_invitation_expiry_hours, ps.invitation_expiry_hours),
    privileged_idle_timeout_minutes = COALESCE(p_privileged_idle_timeout_minutes, ps.privileged_idle_timeout_minutes),
    privileged_max_session_hours = COALESCE(p_privileged_max_session_hours, ps.privileged_max_session_hours),
    step_up_max_age_minutes = COALESCE(p_step_up_max_age_minutes, ps.step_up_max_age_minutes),
    updated_by_user_id = p_actor_user_id,
    updated_at = now()
  WHERE ps.singleton_key = true;

  INSERT INTO audit.events (
    tenant_id, actor_user_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, correlation_id, metadata
  ) VALUES (
    NULL, p_actor_user_id, 'platform_admin', 'platform.settings.updated', 'platform_settings', 'singleton', 'success', p_correlation_id,
    jsonb_build_object(
      'default_tenant_quota_gb', p_default_tenant_quota_gb,
      'invitation_expiry_hours', p_invitation_expiry_hours,
      'privileged_idle_timeout_minutes', p_privileged_idle_timeout_minutes,
      'privileged_max_session_hours', p_privileged_max_session_hours,
      'step_up_max_age_minutes', p_step_up_max_age_minutes
    )
  );
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app._assert_platform_super_admin(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_get_overview(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_list_tenants(uuid, text, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_get_tenant(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_create_tenant(uuid, text, text, text, text, text, text, text, bigint, boolean, integer, integer, jsonb, jsonb, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_update_tenant(uuid, uuid, text, text, text, text, text, bigint, integer, integer, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_transition_tenant_status(uuid, uuid, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_list_administrators(uuid, text, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_get_administrator(uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_transition_admin_assignment(uuid, uuid, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_create_admin_invitation(uuid, text, text, text, text, text, text, timestamptz, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_create_tenant_admin_invitation(uuid, uuid, text, text, text, text, timestamptz, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_update_invitation_delivery(uuid, text, uuid, text, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_list_invitations(uuid, text, text, uuid, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_prepare_resend_invitation(uuid, uuid, text, timestamptz, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_revoke_invitation(uuid, uuid, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.accept_platform_invitation(uuid, text, text, text, text, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_list_audit_events(uuid, text, text, uuid, timestamptz, timestamptz, text, integer, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_get_settings(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.platform_update_settings(uuid, integer, integer, integer, integer, integer, text) FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION app._assert_platform_super_admin(uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_get_overview(uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_list_tenants(uuid, text, text, integer, integer) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_get_tenant(uuid, uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_create_tenant(uuid, text, text, text, text, text, text, text, bigint, boolean, integer, integer, jsonb, jsonb, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_update_tenant(uuid, uuid, text, text, text, text, text, bigint, integer, integer, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_transition_tenant_status(uuid, uuid, text, text, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_list_administrators(uuid, text, text, integer, integer) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_get_administrator(uuid, uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_transition_admin_assignment(uuid, uuid, text, text, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_create_admin_invitation(uuid, text, text, text, text, text, text, timestamptz, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_create_tenant_admin_invitation(uuid, uuid, text, text, text, text, timestamptz, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_update_invitation_delivery(uuid, text, uuid, text, text, text, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_list_invitations(uuid, text, text, uuid, text, integer, integer) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_prepare_resend_invitation(uuid, uuid, text, timestamptz, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_revoke_invitation(uuid, uuid, text, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.accept_platform_invitation(uuid, text, text, text, text, uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_list_audit_events(uuid, text, text, uuid, timestamptz, timestamptz, text, integer, integer) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_get_settings(uuid) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.platform_update_settings(uuid, integer, integer, integer, integer, integer, text) FROM %I', api_role);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.platform_get_overview(uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_list_tenants(uuid, text, text, integer, integer) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_get_tenant(uuid, uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_create_tenant(uuid, text, text, text, text, text, text, text, bigint, boolean, integer, integer, jsonb, jsonb, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_update_tenant(uuid, uuid, text, text, text, text, text, bigint, integer, integer, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_transition_tenant_status(uuid, uuid, text, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_list_administrators(uuid, text, text, integer, integer) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_get_administrator(uuid, uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_transition_admin_assignment(uuid, uuid, text, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_create_admin_invitation(uuid, text, text, text, text, text, text, timestamptz, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_create_tenant_admin_invitation(uuid, uuid, text, text, text, text, timestamptz, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_update_invitation_delivery(uuid, text, uuid, text, text, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_list_invitations(uuid, text, text, uuid, text, integer, integer) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_prepare_resend_invitation(uuid, uuid, text, timestamptz, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_revoke_invitation(uuid, uuid, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.accept_platform_invitation(uuid, text, text, text, text, uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_list_audit_events(uuid, text, text, uuid, timestamptz, timestamptz, text, integer, integer) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_get_settings(uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.platform_update_settings(uuid, integer, integer, integer, integer, integer, text) TO v1_docstor_app;
  END IF;
END
$$;