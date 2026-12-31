-- PROMPT-008F: Additive migration for Records & Archives:
-- retention policies, legal holds (with DB-level guard trigger),
-- immutable disposal certificates, and expanded notification event types.

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'app'
      AND t.relname = 'notifications'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%event_type%'
  LOOP
    EXECUTE format('ALTER TABLE app.notifications DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;
--> statement-breakpoint

ALTER TABLE app.notifications
  ADD CONSTRAINT notifications_event_type_chk CHECK (event_type IN (
    'approval.assigned',
    'approval.forwarded',
    'approval.reassigned',
    'approval.recommended',
    'approval.returned',
    'approval.rejected',
    'approval.approved',
    'approval.published',
    'approval.withdrawn',
    'review.assigned',
    'review.reminder',
    'review.overdue',
    'review.escalated',
    'expiry.reminder',
    'expiry.expired',
    'records.hold_applied',
    'records.hold_released',
    'records.disposal_queued'
  ));
--> statement-breakpoint

UPDATE app.permissions
SET module_available = true,
    description = 'Configure retention policies, apply or release legal holds, and oversee controlled record disposition.'
WHERE code = 'record:manage';
--> statement-breakpoint

CREATE TABLE app.retention_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  description text,
  company_id uuid,
  category_id uuid,
  retention_years integer NOT NULL DEFAULT 7 CHECK (retention_years BETWEEN 0 AND 100),
  retention_months integer NOT NULL DEFAULT 0 CHECK (retention_months BETWEEN 0 AND 11),
  trigger_event text NOT NULL DEFAULT 'archived' CHECK (trigger_event IN ('created', 'effective', 'expired', 'archived')),
  disposition_action text NOT NULL DEFAULT 'review_before_disposal' CHECK (disposition_action IN ('review_before_disposal', 'permanent_archive')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_by_user_id uuid NOT NULL REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  updated_by_user_id uuid NOT NULL REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT retention_policies_tenant_id_uq UNIQUE (tenant_id, id),
  CONSTRAINT retention_policies_company_fk FOREIGN KEY (tenant_id, company_id)
    REFERENCES app.companies(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT retention_policies_category_fk FOREIGN KEY (tenant_id, category_id)
    REFERENCES app.document_categories(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT retention_policies_duration_chk CHECK (
    disposition_action = 'permanent_archive' OR retention_years > 0 OR retention_months > 0
  )
);
--> statement-breakpoint

CREATE UNIQUE INDEX retention_policies_active_scope_uq
  ON app.retention_policies (tenant_id, company_id, category_id) NULLS NOT DISTINCT
  WHERE status = 'active';
--> statement-breakpoint

CREATE INDEX retention_policies_lookup_idx
  ON app.retention_policies (tenant_id, status, company_id, category_id);
--> statement-breakpoint

CREATE TABLE app.legal_holds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  title text NOT NULL,
  reference_code text NOT NULL,
  reason text NOT NULL,
  scope_type text NOT NULL CHECK (scope_type IN ('tenant', 'company', 'document')),
  company_id uuid,
  document_id uuid,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'released')),
  placed_by_user_id uuid NOT NULL REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  placed_at timestamptz NOT NULL DEFAULT now(),
  released_by_user_id uuid REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  released_at timestamptz,
  release_reason text,
  CONSTRAINT legal_holds_tenant_ref_uq UNIQUE (tenant_id, reference_code),
  CONSTRAINT legal_holds_company_fk FOREIGN KEY (tenant_id, company_id)
    REFERENCES app.companies(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT legal_holds_document_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT legal_holds_scope_refs_chk CHECK (
    (scope_type = 'tenant' AND company_id IS NULL AND document_id IS NULL)
    OR (scope_type = 'company' AND company_id IS NOT NULL AND document_id IS NULL)
    OR (scope_type = 'document' AND document_id IS NOT NULL)
  )
);
--> statement-breakpoint

CREATE INDEX legal_holds_active_lookup_idx
  ON app.legal_holds (tenant_id, status, scope_type);
--> statement-breakpoint

CREATE INDEX legal_holds_active_doc_idx
  ON app.legal_holds (tenant_id, document_id)
  WHERE status = 'active' AND document_id IS NOT NULL;
--> statement-breakpoint

CREATE INDEX legal_holds_active_company_idx
  ON app.legal_holds (tenant_id, company_id)
  WHERE status = 'active' AND company_id IS NOT NULL;
--> statement-breakpoint

CREATE TABLE app.disposal_certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  certificate_number text NOT NULL,
  document_id uuid NOT NULL,
  document_reference text NOT NULL,
  document_title text NOT NULL,
  company_id uuid,
  policy_id uuid,
  policy_name text,
  disposed_by_user_id uuid NOT NULL REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  disposal_reason text NOT NULL,
  files_deleted_count integer NOT NULL DEFAULT 0 CHECK (files_deleted_count >= 0),
  bytes_freed bigint NOT NULL DEFAULT 0 CHECK (bytes_freed >= 0),
  file_checksums jsonb NOT NULL DEFAULT '[]'::jsonb,
  disposed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT disposal_certs_document_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT disposal_certs_policy_fk FOREIGN KEY (tenant_id, policy_id)
    REFERENCES app.retention_policies(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE UNIQUE INDEX disposal_certs_tenant_number_uq
  ON app.disposal_certificates (tenant_id, certificate_number);
--> statement-breakpoint

CREATE UNIQUE INDEX disposal_certs_tenant_doc_uq
  ON app.disposal_certificates (tenant_id, document_id);
--> statement-breakpoint

ALTER TABLE app.retention_policies ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.retention_policies FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.retention_policies
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.legal_holds ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.legal_holds FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.legal_holds
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.disposal_certificates ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.disposal_certificates FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.disposal_certificates
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

REVOKE ALL ON app.retention_policies, app.legal_holds, app.disposal_certificates
  FROM PUBLIC, anon, authenticated, v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app.retention_policies, app.legal_holds
  TO v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON app.disposal_certificates
  TO v1_docstor_app;
--> statement-breakpoint

-- DB-level legal hold enforcement: prevents disposal or content mutation while held.
CREATE OR REPLACE FUNCTION app.guard_legal_hold()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, app
AS $$
DECLARE
  v_is_disposal boolean := (
    NEW.lifecycle_status IN ('pending_disposal', 'disposed')
    AND OLD.lifecycle_status IS DISTINCT FROM NEW.lifecycle_status
  );
  v_metadata_changed boolean := (
    ROW(OLD.category_id, OLD.title, OLD.description, OLD.owner_membership_id, OLD.classification_id, OLD.keywords)
    IS DISTINCT FROM
    ROW(NEW.category_id, NEW.title, NEW.description, NEW.owner_membership_id, NEW.classification_id, NEW.keywords)
  );
BEGIN
  IF NOT v_is_disposal AND NOT v_metadata_changed THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM app.legal_holds lh
    WHERE lh.tenant_id = NEW.tenant_id
      AND lh.status = 'active'
      AND (
        lh.scope_type = 'tenant'
        OR (lh.scope_type = 'company' AND lh.company_id = OLD.company_id)
        OR (lh.scope_type = 'document' AND lh.document_id = OLD.id)
      )
  ) THEN
    RAISE EXCEPTION 'Document is protected by an active legal hold' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.guard_legal_hold() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint

CREATE TRIGGER legal_hold_guard_document
  BEFORE UPDATE ON app.documents
  FOR EACH ROW
  EXECUTE FUNCTION app.guard_legal_hold();
