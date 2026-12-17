-- Corrective additive migration resolving PL/pgSQL output-parameter vs
-- column-name ambiguity (#variable_conflict use_column) in 0003 SECURITY DEFINER functions.
-- Preserves 0000, 0001, 0002, and 0003 without rewriting applied history.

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
#variable_conflict use_column
DECLARE
  v_profile app.user_profiles%ROWTYPE;
BEGIN
  IF p_auth_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication identity UUID is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT up.* INTO v_profile
  FROM app.user_profiles up
  WHERE up.auth_user_id = p_auth_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Application profile not provisioned for authentication identity'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_profile.status IN ('suspended', 'deactivated') THEN
    RAISE EXCEPTION 'Account is % and cannot be activated', v_profile.status
      USING ERRCODE = '42501';
  END IF;

  IF v_profile.status = 'active' THEN
    id := v_profile.id;
    status := v_profile.status;
    display_name := v_profile.display_name;
    RETURN NEXT;
    RETURN;
  END IF;

  UPDATE app.user_profiles up
  SET
    status = 'active',
    display_name = COALESCE(NULLIF(btrim(p_display_name), ''), v_profile.display_name),
    first_name = COALESCE(NULLIF(btrim(p_first_name), ''), v_profile.first_name),
    last_name = COALESCE(NULLIF(btrim(p_last_name), ''), v_profile.last_name),
    last_login_at = now(),
    updated_at = now()
  WHERE up.id = v_profile.id
    AND up.status = 'pending_activation'
  RETURNING up.id, up.status, up.display_name
  INTO id, status, display_name;

  RETURN NEXT;
END;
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
#variable_conflict use_column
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

  SELECT up.* INTO v_profile
  FROM app.user_profiles up
  WHERE up.auth_user_id = p_auth_user_id
  FOR UPDATE;

  IF FOUND THEN
    IF v_profile.status IN ('suspended', 'deactivated') THEN
      RAISE EXCEPTION 'Account is % and cannot accept invitations', v_profile.status
        USING ERRCODE = '42501';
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

  INSERT INTO app.tenant_memberships AS tm (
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
        WHEN tm.status IN ('suspended', 'revoked') THEN tm.status
        ELSE 'active'
      END,
      joined_at = COALESCE(tm.joined_at, now()),
      updated_at = now()
  RETURNING tm.id INTO v_membership_id;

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

  UPDATE app.invitations inv_upd
  SET
    status = 'accepted',
    accepted_at = now(),
    accepted_by_user_id = v_profile.id,
    updated_at = now()
  WHERE inv_upd.id = v_inv.id;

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

REVOKE ALL ON FUNCTION app.activate_user_profile(uuid, text, text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) FROM PUBLIC;
--> statement-breakpoint

DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'authenticator'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION app.activate_user_profile(uuid, text, text, text) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) FROM %I', api_role);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.activate_user_profile(uuid, text, text, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.accept_pending_invitation(uuid, text, text, text, text, uuid) TO v1_docstor_app;
  END IF;
END
$$;
