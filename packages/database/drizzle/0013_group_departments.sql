-- Group departments have a tenant owner. Service coverage is never an access grant.
ALTER TABLE app.departments
 ALTER COLUMN company_id DROP NOT NULL,
 ADD COLUMN coverage text,
 ADD CONSTRAINT departments_scope_chk CHECK (
   (company_id IS NOT NULL AND coverage IS NULL) OR
   (company_id IS NULL AND coverage IS NOT NULL AND coverage IN ('all','selected'))),
 ADD CONSTRAINT departments_tenant_id_id_uq UNIQUE (tenant_id,id),
 ADD CONSTRAINT departments_tenant_fk FOREIGN KEY (tenant_id) REFERENCES app.tenants(id) ON DELETE RESTRICT,
 ADD CONSTRAINT departments_parent_tenant_fk FOREIGN KEY (tenant_id,parent_department_id)
   REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX departments_group_code_uq ON app.departments(tenant_id,code) WHERE company_id IS NULL;
--> statement-breakpoint

CREATE TABLE app.department_coverage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL,
 department_id uuid NOT NULL,
 company_id uuid NOT NULL,
 CONSTRAINT department_coverage_uq UNIQUE(tenant_id,department_id,company_id),
 CONSTRAINT department_coverage_company_fk FOREIGN KEY(tenant_id,company_id) REFERENCES app.companies(tenant_id,id) ON DELETE RESTRICT,
 CONSTRAINT department_coverage_department_fk FOREIGN KEY(tenant_id,department_id) REFERENCES app.departments(tenant_id,id) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE app.department_coverage ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.department_coverage FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY department_coverage_scope ON app.department_coverage
 USING(tenant_id=app.current_tenant_id()) WITH CHECK(tenant_id=app.current_tenant_id());
--> statement-breakpoint
REVOKE ALL ON app.department_coverage FROM PUBLIC,anon,authenticated,v1_docstor_app;
--> statement-breakpoint
GRANT SELECT,INSERT,DELETE ON app.department_coverage TO v1_docstor_app;
--> statement-breakpoint

ALTER TABLE app.department_memberships
 ALTER COLUMN company_id DROP NOT NULL,
 ALTER COLUMN company_membership_id DROP NOT NULL,
 ADD COLUMN tenant_membership_id uuid,
 ADD CONSTRAINT department_memberships_scope_chk CHECK (
   (company_id IS NULL AND company_membership_id IS NULL AND tenant_membership_id IS NOT NULL) OR
   (company_id IS NOT NULL AND company_membership_id IS NOT NULL AND tenant_membership_id IS NULL)),
 ADD CONSTRAINT department_memberships_group_uq UNIQUE (tenant_id,tenant_membership_id,department_id),
 ADD CONSTRAINT department_memberships_tenant_member_fk FOREIGN KEY (tenant_id,tenant_membership_id)
   REFERENCES app.tenant_memberships(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint

ALTER TABLE app.invitation_company_assignments
 ALTER COLUMN company_id DROP NOT NULL,
 ADD CONSTRAINT inv_group_assignment_chk CHECK (company_id IS NOT NULL OR (department_id IS NOT NULL AND NOT is_primary AND job_title IS NULL));
--> statement-breakpoint
CREATE UNIQUE INDEX inv_group_assignment_uq ON app.invitation_company_assignments(tenant_id,invitation_id,department_id) WHERE company_id IS NULL;
--> statement-breakpoint

ALTER TABLE app.documents
 DROP CONSTRAINT documents_department_fk,
 ADD CONSTRAINT documents_department_tenant_fk FOREIGN KEY (tenant_id,department_id)
   REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT,
 DROP CONSTRAINT documents_scope_company_chk,
 ADD CONSTRAINT documents_scope_company_chk CHECK (
   (ownership_scope='tenant' AND company_id IS NULL AND branch_id IS NULL) OR
   (ownership_scope='company' AND company_id IS NOT NULL));
--> statement-breakpoint

ALTER TABLE app.role_assignments
 DROP CONSTRAINT role_assignments_valid_scope_chk,
 ADD CONSTRAINT role_assignments_valid_scope_chk CHECK (
   (scope_type='tenant' AND company_id IS NULL AND department_id IS NULL) OR
   (scope_type='company' AND company_id IS NOT NULL AND department_id IS NULL) OR
   (scope_type='department' AND department_id IS NOT NULL));
--> statement-breakpoint
ALTER TABLE app.invitation_role_assignments
 DROP CONSTRAINT inv_role_assignments_valid_scope_chk,
 ADD CONSTRAINT inv_role_assignments_valid_scope_chk CHECK (
   (scope_type='tenant' AND company_id IS NULL AND department_id IS NULL) OR
   (scope_type='company' AND company_id IS NOT NULL AND department_id IS NULL) OR
   (scope_type='department' AND department_id IS NOT NULL));
--> statement-breakpoint
ALTER TABLE app.membership_clearances
 DROP CONSTRAINT membership_clearances_scope_refs_chk,
 ADD CONSTRAINT membership_clearances_scope_refs_chk CHECK (
   (scope_type='tenant' AND company_id IS NULL AND department_id IS NULL) OR
   (scope_type='company' AND company_id IS NOT NULL AND department_id IS NULL) OR
   (scope_type='department' AND department_id IS NOT NULL));
--> statement-breakpoint

-- The original three-column foreign keys skip NULLs. Also require the same tenant
-- and an exact owner match, including for a group role or clearance.
CREATE FUNCTION app.check_department_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
 IF NEW.department_id IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM app.departments d WHERE d.tenant_id=NEW.tenant_id AND d.id=NEW.department_id
   AND d.company_id IS NOT DISTINCT FROM NEW.company_id
 ) THEN RAISE EXCEPTION 'Department owner mismatch' USING ERRCODE='23503'; END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
ALTER TABLE app.department_memberships ADD CONSTRAINT department_memberships_dept_tenant_fk FOREIGN KEY (tenant_id,department_id)
 REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER check_department_owner BEFORE INSERT OR UPDATE OF tenant_id,company_id,department_id ON app.department_memberships
 FOR EACH ROW EXECUTE FUNCTION app.check_department_owner();
--> statement-breakpoint
ALTER TABLE app.invitation_company_assignments ADD CONSTRAINT invitation_company_assignments_dept_tenant_fk FOREIGN KEY (tenant_id,department_id)
 REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER check_department_owner BEFORE INSERT OR UPDATE OF tenant_id,company_id,department_id ON app.invitation_company_assignments
 FOR EACH ROW EXECUTE FUNCTION app.check_department_owner();
--> statement-breakpoint
ALTER TABLE app.role_assignments ADD CONSTRAINT role_assignments_dept_tenant_fk FOREIGN KEY (tenant_id,department_id)
 REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER check_department_owner BEFORE INSERT OR UPDATE OF tenant_id,company_id,department_id ON app.role_assignments
 FOR EACH ROW EXECUTE FUNCTION app.check_department_owner();
--> statement-breakpoint
ALTER TABLE app.invitation_role_assignments ADD CONSTRAINT invitation_role_assignments_dept_tenant_fk FOREIGN KEY (tenant_id,department_id)
 REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER check_department_owner BEFORE INSERT OR UPDATE OF tenant_id,company_id,department_id ON app.invitation_role_assignments
 FOR EACH ROW EXECUTE FUNCTION app.check_department_owner();
--> statement-breakpoint
ALTER TABLE app.membership_clearances ADD CONSTRAINT membership_clearances_dept_tenant_fk FOREIGN KEY (tenant_id,department_id)
 REFERENCES app.departments(tenant_id,id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE TRIGGER check_department_owner BEFORE INSERT OR UPDATE OF tenant_id,company_id,department_id ON app.membership_clearances
 FOR EACH ROW EXECUTE FUNCTION app.check_department_owner();
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.prevent_department_hierarchy_cycle() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND (OLD.tenant_id<>NEW.tenant_id OR OLD.company_id IS DISTINCT FROM NEW.company_id) THEN
   RAISE EXCEPTION 'Department ownership cannot change' USING ERRCODE='23514';
 END IF;
 IF NEW.parent_department_id IS NULL THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('department_hierarchy:' || coalesce(NEW.company_id,NEW.tenant_id)::text));
 IF NEW.parent_department_id=NEW.id THEN
   RAISE EXCEPTION 'Department hierarchy cycle detected' USING ERRCODE='23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM app.departments d WHERE d.tenant_id=NEW.tenant_id AND d.id=NEW.parent_department_id
   AND d.company_id IS NOT DISTINCT FROM NEW.company_id) THEN
   RAISE EXCEPTION 'Invalid department parent' USING ERRCODE='23503';
 END IF;
 IF EXISTS (WITH RECURSIVE ancestors AS (
   SELECT id,parent_department_id FROM app.departments WHERE tenant_id=NEW.tenant_id AND id=NEW.parent_department_id
   UNION
   SELECT d.id,d.parent_department_id FROM app.departments d JOIN ancestors a ON d.id=a.parent_department_id
   WHERE d.tenant_id=NEW.tenant_id
 ) SELECT 1 FROM ancestors WHERE id=NEW.id) THEN
   RAISE EXCEPTION 'Department hierarchy cycle detected' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Serialize document assignment with edits to the department's coverage.
CREATE FUNCTION app.check_document_department() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE dep app.departments%ROWTYPE;
BEGIN
 IF NEW.department_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO dep FROM app.departments WHERE tenant_id=NEW.tenant_id AND id=NEW.department_id FOR SHARE;
 IF NOT FOUND OR dep.status<>'active' OR
    (dep.company_id IS NOT NULL AND dep.company_id IS DISTINCT FROM NEW.company_id) OR
    (dep.coverage='selected' AND NEW.company_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM app.department_coverage WHERE tenant_id=NEW.tenant_id AND department_id=dep.id AND company_id=NEW.company_id
    )) THEN
   RAISE EXCEPTION 'Department does not serve the document owner' USING ERRCODE='23503';
 END IF;
 RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER validate_document_department BEFORE INSERT OR UPDATE OF department_id,tenant_id,company_id ON app.documents
 FOR EACH ROW EXECUTE FUNCTION app.check_document_department();
--> statement-breakpoint

CREATE FUNCTION app.check_department_coverage() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE dep app.departments%ROWTYPE; did uuid;
BEGIN
 IF TG_TABLE_NAME='departments' THEN did:=NEW.id;
 ELSIF TG_OP='DELETE' THEN did:=OLD.department_id;
 ELSE did:=NEW.department_id; END IF;
 SELECT * INTO dep FROM app.departments WHERE id=did FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF (dep.coverage IS NOT DISTINCT FROM 'selected') <> EXISTS (
   SELECT 1 FROM app.department_coverage dc WHERE dc.tenant_id=dep.tenant_id AND dc.department_id=did
 ) THEN RAISE EXCEPTION 'Invalid department coverage' USING ERRCODE='23514'; END IF;
 IF dep.coverage='selected' AND EXISTS (
   SELECT 1 FROM app.documents doc WHERE doc.tenant_id=dep.tenant_id AND doc.department_id=did AND doc.company_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM app.department_coverage dc WHERE dc.tenant_id=dep.tenant_id AND dc.department_id=did AND dc.company_id=doc.company_id)
 ) THEN RAISE EXCEPTION 'Department still manages company documents' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER validate_department_coverage AFTER INSERT OR UPDATE OF coverage ON app.departments
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_department_coverage();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER validate_coverage_rows AFTER INSERT OR DELETE ON app.department_coverage
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION app.check_department_coverage();
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.check_department_coverage() FROM PUBLIC,anon,authenticated,v1_docstor_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.check_document_department() FROM PUBLIC,anon,authenticated,v1_docstor_app;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.check_department_owner() FROM PUBLIC,anon,authenticated,v1_docstor_app;--> statement-breakpoint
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

  -- Group placements and roles require a tenant-authorised issuer even at acceptance.
  IF EXISTS (
    SELECT 1 FROM app.invitation_company_assignments WHERE tenant_id=v_inv.tenant_id AND invitation_id=v_inv.id AND company_id IS NULL
    UNION ALL
    SELECT 1 FROM app.invitation_role_assignments WHERE tenant_id=v_inv.tenant_id AND invitation_id=v_inv.id AND scope_type='department' AND company_id IS NULL
  ) AND NOT EXISTS (
    SELECT 1 FROM app.user_profiles ip
    JOIN app.tenant_memberships tm ON tm.user_profile_id=ip.id
    JOIN app.role_assignments ra ON ra.tenant_id=tm.tenant_id AND ra.tenant_membership_id=tm.id
    JOIN app.roles r ON r.tenant_id=ra.tenant_id AND r.id=ra.role_id
    JOIN app.role_permissions rp ON rp.tenant_id=r.tenant_id AND rp.role_id=r.id
    WHERE ip.id=v_inv.invited_by_user_id AND ip.status='active' AND tm.tenant_id=v_inv.tenant_id AND tm.status='active'
    AND (tm.expires_at IS NULL OR tm.expires_at>now()) AND ra.scope_type='tenant' AND ra.status='active'
    AND (ra.expires_at IS NULL OR ra.expires_at>now()) AND r.status='active' AND rp.permission_code IN ('membership:invite','membership:manage')
  ) THEN RAISE EXCEPTION 'Group assignment requires tenant invitation authority' USING ERRCODE='42501'; END IF;
  IF EXISTS (
    SELECT 1 FROM (
      SELECT department_id FROM app.invitation_company_assignments WHERE tenant_id=v_inv.tenant_id AND invitation_id=v_inv.id AND company_id IS NULL
      UNION SELECT department_id FROM app.invitation_role_assignments WHERE tenant_id=v_inv.tenant_id AND invitation_id=v_inv.id AND scope_type='department' AND company_id IS NULL
    ) targets WHERE NOT EXISTS (SELECT 1 FROM app.departments WHERE tenant_id=v_inv.tenant_id AND id=targets.department_id AND company_id IS NULL AND status='active')
  ) THEN RAISE EXCEPTION 'Group department is unavailable' USING ERRCODE='42501'; END IF;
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

  INSERT INTO app.department_memberships (tenant_id,tenant_membership_id,department_id,status)
  SELECT ica.tenant_id,v_membership_id,ica.department_id,'active' FROM app.invitation_company_assignments ica
  WHERE ica.tenant_id=v_inv.tenant_id AND ica.invitation_id=v_inv.id AND ica.company_id IS NULL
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
    AND d.company_id IS NOT DISTINCT FROM ira.company_id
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
  WHERE app.invitations.id = v_inv.id;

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
