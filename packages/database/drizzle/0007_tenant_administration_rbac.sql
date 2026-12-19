-- =============================================================================
-- PROMPT-006: Tenant Administration, Organisation Management, Dynamic RBAC,
-- Delegation Metadata, Last Tenant Admin Safeguard, and Issuer Revalidation
-- =============================================================================

ALTER TABLE "app"."companies" ADD COLUMN IF NOT EXISTS "description" text;
--> statement-breakpoint
ALTER TABLE "app"."companies" DROP CONSTRAINT IF EXISTS "companies_status_chk";
--> statement-breakpoint
ALTER TABLE "app"."companies" ADD CONSTRAINT "companies_status_chk"
  CHECK ("app"."companies"."status" IN ('active', 'suspended', 'inactive', 'archived'));
--> statement-breakpoint

ALTER TABLE "app"."departments" DROP CONSTRAINT IF EXISTS "departments_status_chk";
--> statement-breakpoint
ALTER TABLE "app"."departments" ADD CONSTRAINT "departments_status_chk"
  CHECK ("app"."departments"."status" IN ('active', 'suspended', 'inactive', 'archived'));
--> statement-breakpoint

ALTER TABLE "app"."branches" DROP CONSTRAINT IF EXISTS "branches_status_chk";
--> statement-breakpoint
ALTER TABLE "app"."branches" ADD CONSTRAINT "branches_status_chk"
  CHECK ("app"."branches"."status" IN ('active', 'suspended', 'inactive', 'archived'));
--> statement-breakpoint

ALTER TABLE "app"."tenant_settings"
  ADD COLUMN IF NOT EXISTS "invitation_expiry_hours" integer NOT NULL DEFAULT 72;
--> statement-breakpoint
ALTER TABLE "app"."tenant_settings"
  ADD COLUMN IF NOT EXISTS "settings_reviewed_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "app"."tenant_settings" DROP CONSTRAINT IF EXISTS "tenant_settings_invitation_expiry_chk";
--> statement-breakpoint
ALTER TABLE "app"."tenant_settings" ADD CONSTRAINT "tenant_settings_invitation_expiry_chk"
  CHECK ("app"."tenant_settings"."invitation_expiry_hours" BETWEEN 1 AND 336);
--> statement-breakpoint

ALTER TABLE "app"."permissions"
  ADD COLUMN IF NOT EXISTS "action_group" text NOT NULL DEFAULT 'other';
--> statement-breakpoint
ALTER TABLE "app"."permissions"
  ADD COLUMN IF NOT EXISTS "is_delegable" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE "app"."permissions"
  ADD COLUMN IF NOT EXISTS "module_available" boolean NOT NULL DEFAULT true;
--> statement-breakpoint
ALTER TABLE "app"."permissions"
  ADD COLUMN IF NOT EXISTS "supported_scopes" text[] NOT NULL DEFAULT ARRAY['tenant', 'company', 'department']::text[];
--> statement-breakpoint

ALTER TABLE "app"."roles"
  ADD COLUMN IF NOT EXISTS "allowed_scopes" text[] NOT NULL DEFAULT ARRAY['tenant', 'company', 'department']::text[];
--> statement-breakpoint

ALTER TABLE "app"."invitation_role_assignments"
  ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
--> statement-breakpoint

-- Reconcile all 37 authoritative system permissions.
INSERT INTO app.permissions (code, module, action_group, description, is_privileged, is_delegable, module_available, supported_scopes, status)
VALUES
  ('tenant:read', 'tenant', 'read', 'View workspace profile, settings and storage summary.', false, true, true, ARRAY['tenant']::text[], 'active'),
  ('tenant:configure', 'tenant', 'update', 'Modify tenant-controlled branding, retention defaults and security settings.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('dashboard:read', 'tenant', 'read', 'View the Master Tenant Dashboard filtered to authorised organisational scope.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('organisation:read', 'organisation', 'read', 'View authorised companies, departments and branch directories.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('organisation:manage', 'organisation', 'lifecycle', 'Legacy broad organisation management permission (retained for backward compatibility).', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('company:create', 'organisation', 'create', 'Create new operating companies or subsidiaries within the tenant.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('company:update', 'organisation', 'update', 'Update company profile metadata and parent-company relationships.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('company:manage_lifecycle', 'organisation', 'lifecycle', 'Suspend, reactivate or archive companies.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('department:create', 'organisation', 'create', 'Create departments inside authorised companies.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('department:update', 'organisation', 'update', 'Update department metadata and parent department hierarchy.', true, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('department:manage_lifecycle', 'organisation', 'lifecycle', 'Suspend, reactivate or archive departments.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('branch:create', 'organisation', 'create', 'Create operational branches within authorised companies.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('branch:update', 'organisation', 'update', 'Update branch profile and address metadata.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('branch:manage_lifecycle', 'organisation', 'lifecycle', 'Suspend, reactivate or archive branches.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('membership:read', 'identity', 'read', 'View workspace members and authorised organisational assignments.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('membership:invite', 'identity', 'create', 'Issue new employee and member invitations within authorised scope.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('membership:manage', 'identity', 'update', 'Update member profile assignments, job titles and membership types within authorised scope.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('membership:suspend', 'identity', 'lifecycle', 'Suspend, reactivate or revoke tenant memberships.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('membership:assign_scope', 'identity', 'assign', 'Assign or revoke company and department memberships for existing members.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('invitation:read', 'identity', 'read', 'View tenant invitations and delivery status within authorised scope.', false, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('invitation:manage', 'identity', 'lifecycle', 'Resend or revoke pending tenant invitations.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('rbac:read', 'rbac', 'read', 'View role definitions, permission matrix and user role assignments.', false, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('rbac:manage', 'rbac', 'lifecycle', 'Legacy broad RBAC management permission (retained for backward compatibility).', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('rbac:role_create', 'rbac', 'create', 'Create and duplicate custom business roles within the delegation ceiling.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('rbac:role_update', 'rbac', 'update', 'Update or archive custom business roles and their permissions.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('rbac:role_assign', 'rbac', 'assign', 'Assign or revoke scoped roles for tenant members within authorised scope.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('rbac:delegate', 'rbac', 'assign', 'Delegate held delegable permissions to custom roles or other members.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('audit:read', 'audit', 'read', 'Inspect immutable administrative and security audit logs within permitted scope.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('document:read', 'documents', 'read', 'View permitted controlled document metadata and download authorised files (upcoming).', false, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:create', 'documents', 'create', 'Register new controlled documents and upload initial file revisions (upcoming).', false, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:update', 'documents', 'update', 'Update controlled document metadata and upload draft revisions (upcoming).', false, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:approve', 'documents', 'lifecycle', 'Approve controlled revisions and publish effective documents (upcoming).', true, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:archive', 'documents', 'lifecycle', 'Supersede or archive controlled documents (upcoming).', true, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('governance:review', 'governance', 'update', 'Manage periodic review schedules and expiry tracking (upcoming).', false, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('record:manage', 'governance', 'lifecycle', 'Configure retention policies and apply legal holds (upcoming).', true, true, false, ARRAY['tenant', 'company']::text[], 'active'),
  ('task:read', 'workflow', 'read', 'View and act on assigned document tasks (upcoming).', false, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('report:read', 'reporting', 'read', 'View and export controlled document register and compliance reports (upcoming).', false, true, false, ARRAY['tenant', 'company', 'department']::text[], 'active')
ON CONFLICT (code) DO UPDATE SET
  module = EXCLUDED.module,
  action_group = EXCLUDED.action_group,
  description = EXCLUDED.description,
  is_privileged = EXCLUDED.is_privileged,
  is_delegable = EXCLUDED.is_delegable,
  module_available = EXCLUDED.module_available,
  supported_scopes = EXCLUDED.supported_scopes,
  updated_at = now();
--> statement-breakpoint

-- Backfill existing tenant_admin roles with all 37 permissions, dashboard:read on all system templates,
-- and allowed_scopes metadata, plus provision company_admin system role template where absent.
INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, p.code
FROM app.roles r
CROSS JOIN app.permissions p
WHERE r.code = 'tenant_admin'
  AND r.is_system_template = true
  AND p.status = 'active'
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, 'dashboard:read'
FROM app.roles r
WHERE r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

UPDATE app.roles SET allowed_scopes = ARRAY['tenant']::text[]
WHERE code = 'tenant_admin' AND is_system_template = true;
--> statement-breakpoint

UPDATE app.roles SET allowed_scopes = ARRAY['company']::text[]
WHERE code = 'company_manager' AND is_system_template = true;
--> statement-breakpoint

UPDATE app.roles SET allowed_scopes = ARRAY['tenant', 'company']::text[]
WHERE code = 'read_only_auditor' AND is_system_template = true;
--> statement-breakpoint

INSERT INTO app.roles (tenant_id, code, name, description, is_system_template, allowed_scopes, status)
SELECT
  t.id,
  'company_admin',
  'Company Administrator',
  'Administers departments, branches, members and delegated roles within an assigned company.',
  true,
  ARRAY['company']::text[],
  'active'
FROM app.tenants t
ON CONFLICT (tenant_id, code) DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, perm.code
FROM app.roles r
CROSS JOIN (
  VALUES
    ('tenant:read'),
    ('dashboard:read'),
    ('organisation:read'),
    ('company:update'),
    ('department:create'),
    ('department:update'),
    ('department:manage_lifecycle'),
    ('branch:create'),
    ('branch:update'),
    ('branch:manage_lifecycle'),
    ('membership:read'),
    ('membership:invite'),
    ('membership:manage'),
    ('membership:assign_scope'),
    ('invitation:read'),
    ('invitation:manage'),
    ('rbac:read'),
    ('rbac:role_assign'),
    ('audit:read')
) AS perm(code)
WHERE r.code = 'company_admin'
  AND r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

-- Concurrency-safe Last Tenant Administrator protection function.
-- Evaluates actual eligible active identities & effective administrative permissions,
-- never role names, under a tenant-scoped transaction advisory lock.
CREATE OR REPLACE FUNCTION app.assert_tenant_has_remaining_admin(
  p_tenant_id uuid,
  p_excluded_membership_id uuid DEFAULT NULL,
  p_excluded_assignment_id uuid DEFAULT NULL,
  p_excluded_role_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
DECLARE
  v_ctx_tenant_id uuid := app.current_tenant_id();
  v_remaining integer;
BEGIN
  IF p_tenant_id IS NULL OR v_ctx_tenant_id IS NULL OR v_ctx_tenant_id <> p_tenant_id THEN
    RAISE EXCEPTION 'Tenant context mismatch during administrator safeguard check'
      USING ERRCODE = '42501';
  END IF;

  -- Serialise concurrent admin-removal mutations inside the same tenant.
  PERFORM pg_advisory_xact_lock(hashtext('tenant_admin_guard:' || p_tenant_id::text));

  SELECT count(DISTINCT tm.id)::integer INTO v_remaining
  FROM app.tenant_memberships tm
  INNER JOIN app.user_profiles up
    ON up.id = tm.user_profile_id
   AND up.status = 'active'
  INNER JOIN app.role_assignments ra
    ON ra.tenant_id = tm.tenant_id
   AND ra.tenant_membership_id = tm.id
   AND ra.status = 'active'
   AND ra.scope_type = 'tenant'
   AND (ra.expires_at IS NULL OR ra.expires_at > now())
  INNER JOIN app.roles r
    ON r.tenant_id = ra.tenant_id
   AND r.id = ra.role_id
   AND r.status = 'active'
  WHERE tm.tenant_id = p_tenant_id
    AND tm.status = 'active'
    AND (tm.expires_at IS NULL OR tm.expires_at > now())
    AND (p_excluded_membership_id IS NULL OR tm.id <> p_excluded_membership_id)
    AND (p_excluded_assignment_id IS NULL OR ra.id <> p_excluded_assignment_id)
    AND (p_excluded_role_id IS NULL OR r.id <> p_excluded_role_id)
    AND EXISTS (
      SELECT 1
      FROM app.role_permissions rp
      WHERE rp.tenant_id = r.tenant_id
        AND rp.role_id = r.id
        AND rp.permission_code IN ('rbac:manage', 'rbac:role_assign')
    )
    AND EXISTS (
      SELECT 1
      FROM app.role_permissions rp
      WHERE rp.tenant_id = r.tenant_id
        AND rp.role_id = r.id
        AND rp.permission_code IN ('tenant:configure', 'membership:manage', 'membership:suspend')
    );

  IF v_remaining < 1 THEN
    RAISE EXCEPTION 'LAST_TENANT_ADMIN_PROTECTED: Cannot remove the last eligible active Tenant Administrator'
      USING ERRCODE = '42501';
  END IF;
END;
$$;
--> statement-breakpoint

-- Upgrade app.accept_pending_invitation to revalidate issuer authority, active org units, and role expiry.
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
  v_issuer_valid boolean;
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

  -- Revalidate issuer authority at acceptance time.
  SELECT (
    EXISTS (
      SELECT 1
      FROM app.user_profiles ip
      INNER JOIN app.platform_admin_assignments paa ON paa.user_profile_id = ip.id
      WHERE ip.id = v_inv.invited_by_user_id
        AND ip.status = 'active'
        AND paa.status = 'active'
        AND paa.platform_role = 'platform_super_admin'
        AND (paa.expires_at IS NULL OR paa.expires_at > now())
    )
    OR EXISTS (
      SELECT 1
      FROM app.user_profiles ip
      INNER JOIN app.tenant_memberships tm ON tm.user_profile_id = ip.id
      INNER JOIN app.role_assignments ra ON ra.tenant_id = tm.tenant_id AND ra.tenant_membership_id = tm.id
      INNER JOIN app.roles r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
      INNER JOIN app.role_permissions rp ON rp.tenant_id = r.tenant_id AND rp.role_id = r.id
      WHERE ip.id = v_inv.invited_by_user_id
        AND ip.status = 'active'
        AND tm.tenant_id = v_inv.tenant_id
        AND tm.status = 'active'
        AND (tm.expires_at IS NULL OR tm.expires_at > now())
        AND ra.status = 'active'
        AND (ra.expires_at IS NULL OR ra.expires_at > now())
        AND r.status = 'active'
        AND rp.permission_code IN ('membership:invite', 'membership:manage')
    )
  ) INTO v_issuer_valid;

  IF NOT v_issuer_valid THEN
    RAISE EXCEPTION 'Invitation issuer no longer holds active authority to invite members'
      USING ERRCODE = '42501';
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
  INNER JOIN app.companies c ON c.tenant_id = ica.tenant_id AND c.id = ica.company_id AND c.status = 'active'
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
  INNER JOIN app.departments d ON d.tenant_id = ica.tenant_id AND d.company_id = ica.company_id AND d.id = ica.department_id AND d.status = 'active'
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
    granted_by_user_id,
    expires_at
  )
  SELECT
    ira.tenant_id,
    v_membership_id,
    ira.role_id,
    ira.scope_type,
    ira.company_id,
    ira.department_id,
    'active',
    v_inv.invited_by_user_id,
    ira.expires_at
  FROM app.invitation_role_assignments ira
  INNER JOIN app.roles r
    ON r.tenant_id = ira.tenant_id
    AND r.id = ira.role_id
    AND r.status = 'active'
  LEFT JOIN app.companies c
    ON c.tenant_id = ira.tenant_id
    AND c.id = ira.company_id
  LEFT JOIN app.departments d
    ON d.tenant_id = ira.tenant_id
    AND d.company_id = ira.company_id
    AND d.id = ira.department_id
  WHERE ira.tenant_id = v_inv.tenant_id
    AND ira.invitation_id = v_inv.id
    AND (ira.company_id IS NULL OR c.status = 'active')
    AND (ira.department_id IS NULL OR d.status = 'active')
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

  RETURN QUERY SELECT v_profile.id, v_inv.tenant_id, v_membership_id, v_inv.id;
END;
$$;
--> statement-breakpoint

-- Helper asserting the caller holds active platform super admin OR active privileged tenant admin authority.
CREATE OR REPLACE FUNCTION app._assert_privileged_session_actor(p_actor_user_id uuid)
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
BEGIN
  IF p_actor_user_id IS NULL THEN
    RAISE EXCEPTION 'Active privileged operator authority is required'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM app.user_profiles up
    INNER JOIN app.platform_admin_assignments paa ON paa.user_profile_id = up.id
    WHERE up.id = p_actor_user_id
      AND up.status = 'active'
      AND paa.status = 'active'
      AND paa.platform_role = 'platform_super_admin'
      AND (paa.expires_at IS NULL OR paa.expires_at > now())
  ) THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM app.user_profiles up
    INNER JOIN app.tenant_memberships tm ON tm.user_profile_id = up.id AND tm.status = 'active'
    INNER JOIN app.role_assignments ra ON ra.tenant_id = tm.tenant_id AND ra.tenant_membership_id = tm.id AND ra.status = 'active'
    INNER JOIN app.roles r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id AND r.status = 'active'
    INNER JOIN app.role_permissions rp ON rp.tenant_id = r.tenant_id AND rp.role_id = r.id
    INNER JOIN app.permissions p ON p.code = rp.permission_code AND p.is_privileged = true AND p.status = 'active'
    WHERE up.id = p_actor_user_id
      AND up.status = 'active'
      AND (tm.expires_at IS NULL OR tm.expires_at > now())
      AND (ra.expires_at IS NULL OR ra.expires_at > now())
  ) THEN
    RETURN;
  END IF;

  RAISE EXCEPTION 'Active privileged operator authority is required'
    USING ERRCODE = '42501';
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.touch_privileged_session(
  p_actor_user_id uuid,
  p_session_key text,
  p_auth_session_id text,
  p_idle_minutes integer,
  p_max_session_hours integer,
  p_claim_origin_at timestamptz DEFAULT NULL
)
RETURNS TABLE (
  allowed boolean,
  denial_reason text,
  first_seen_at timestamptz,
  last_seen_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
#variable_conflict use_column
DECLARE
  v_now timestamptz := now();
  v_row app.privileged_sessions%ROWTYPE;
  v_origin timestamptz;
BEGIN
  PERFORM app._assert_privileged_session_actor(p_actor_user_id);

  IF p_session_key IS NULL OR length(btrim(p_session_key)) < 1 OR length(btrim(p_session_key)) > 255 THEN
    RAISE EXCEPTION 'Invalid session key' USING ERRCODE = '22023';
  END IF;

  IF p_auth_session_id IS NULL OR length(btrim(p_auth_session_id)) < 1 OR length(btrim(p_auth_session_id)) > 255 THEN
    RAISE EXCEPTION 'Invalid auth session identifier' USING ERRCODE = '22023';
  END IF;

  IF p_idle_minutes IS NULL OR p_idle_minutes < 1 OR p_idle_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid privileged idle timeout minutes' USING ERRCODE = '22023';
  END IF;

  IF p_max_session_hours IS NULL OR p_max_session_hours < 1 OR p_max_session_hours > 72 THEN
    RAISE EXCEPTION 'Invalid privileged max session hours' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM app.privileged_sessions ps
  WHERE ps.session_key = p_session_key
  FOR UPDATE;

  IF NOT FOUND THEN
    IF p_claim_origin_at IS NOT NULL AND (v_now - p_claim_origin_at) > make_interval(hours => p_max_session_hours) THEN
      RETURN QUERY SELECT false, 'max_age_expired'::text, p_claim_origin_at, v_now;
      RETURN;
    END IF;

    INSERT INTO app.privileged_sessions (
      session_key,
      user_profile_id,
      auth_session_id,
      first_seen_at,
      last_seen_at,
      revoked_at,
      created_at,
      updated_at
    )
    VALUES (
      p_session_key,
      p_actor_user_id,
      p_auth_session_id,
      v_now,
      v_now,
      NULL,
      v_now,
      v_now
    )
    ON CONFLICT (session_key) DO NOTHING;

    IF FOUND THEN
      RETURN QUERY SELECT true, NULL::text, v_now, v_now;
      RETURN;
    END IF;

    SELECT * INTO v_row
    FROM app.privileged_sessions ps
    WHERE ps.session_key = p_session_key
    FOR UPDATE;
  END IF;

  IF v_row.user_profile_id <> p_actor_user_id THEN
    RAISE EXCEPTION 'Privileged session key belongs to another identity'
      USING ERRCODE = '42501';
  END IF;

  IF v_row.revoked_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'revoked'::text, v_row.first_seen_at, v_row.last_seen_at;
    RETURN;
  END IF;

  IF (v_now - v_row.last_seen_at) > make_interval(mins => p_idle_minutes) THEN
    UPDATE app.privileged_sessions ps
    SET revoked_at = v_now, updated_at = v_now
    WHERE ps.session_key = p_session_key;

    RETURN QUERY SELECT false, 'idle_expired'::text, v_row.first_seen_at, v_row.last_seen_at;
    RETURN;
  END IF;

  v_origin := LEAST(v_row.first_seen_at, COALESCE(p_claim_origin_at, v_row.first_seen_at));
  IF (v_now - v_origin) > make_interval(hours => p_max_session_hours) THEN
    UPDATE app.privileged_sessions ps
    SET revoked_at = v_now, updated_at = v_now
    WHERE ps.session_key = p_session_key;

    RETURN QUERY SELECT false, 'max_age_expired'::text, v_row.first_seen_at, v_row.last_seen_at;
    RETURN;
  END IF;

  UPDATE app.privileged_sessions ps
  SET last_seen_at = v_now, updated_at = v_now
  WHERE ps.session_key = p_session_key;

  RETURN QUERY SELECT true, NULL::text, v_row.first_seen_at, v_now;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.revoke_privileged_session(
  p_actor_user_id uuid,
  p_session_key text,
  p_auth_session_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, app
AS $$
#variable_conflict use_column
DECLARE
  v_now timestamptz := now();
  v_existing_owner uuid;
BEGIN
  PERFORM app._assert_privileged_session_actor(p_actor_user_id);

  IF p_session_key IS NULL OR length(btrim(p_session_key)) < 1 OR length(btrim(p_session_key)) > 255 THEN
    RAISE EXCEPTION 'Invalid session key' USING ERRCODE = '22023';
  END IF;

  IF p_auth_session_id IS NULL OR length(btrim(p_auth_session_id)) < 1 OR length(btrim(p_auth_session_id)) > 255 THEN
    RAISE EXCEPTION 'Invalid auth session identifier' USING ERRCODE = '22023';
  END IF;

  SELECT ps.user_profile_id INTO v_existing_owner
  FROM app.privileged_sessions ps
  WHERE ps.session_key = p_session_key
  FOR UPDATE;

  IF FOUND THEN
    IF v_existing_owner <> p_actor_user_id THEN
      RAISE EXCEPTION 'Privileged session key belongs to another identity'
        USING ERRCODE = '42501';
    END IF;

    UPDATE app.privileged_sessions ps
    SET
      revoked_at = COALESCE(ps.revoked_at, v_now),
      updated_at = v_now
    WHERE ps.session_key = p_session_key;
    RETURN;
  END IF;

  INSERT INTO app.privileged_sessions (
    session_key,
    user_profile_id,
    auth_session_id,
    first_seen_at,
    last_seen_at,
    revoked_at,
    created_at,
    updated_at
  )
  VALUES (
    p_session_key,
    p_actor_user_id,
    p_auth_session_id,
    v_now,
    v_now,
    v_now,
    v_now,
    v_now
  )
  ON CONFLICT (session_key) DO UPDATE
    SET
      revoked_at = COALESCE(app.privileged_sessions.revoked_at, v_now),
      updated_at = v_now
    WHERE app.privileged_sessions.user_profile_id = p_actor_user_id;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.assert_tenant_has_remaining_admin(uuid, uuid, uuid, uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app._assert_privileged_session_actor(uuid) FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app.assert_tenant_has_remaining_admin(uuid, uuid, uuid, uuid) FROM %I',
        api_role
      );
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app._assert_privileged_session_actor(uuid) FROM %I',
        api_role
      );
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app.touch_privileged_session(uuid, text, text, integer, integer, timestamptz) FROM %I',
        api_role
      );
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app.revoke_privileged_session(uuid, text, text) FROM %I',
        api_role
      );
      EXECUTE format(
        'REVOKE ALL ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) FROM %I',
        api_role
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.assert_tenant_has_remaining_admin(uuid, uuid, uuid, uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.touch_privileged_session(uuid, text, text, integer, integer, timestamptz) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.revoke_privileged_session(uuid, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) TO v1_docstor_app;
  END IF;
END
$$;
