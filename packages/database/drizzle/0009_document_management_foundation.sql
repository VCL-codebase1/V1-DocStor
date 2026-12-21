-- =============================================================================
-- PROMPT-007: Document Management, Private Storage Metadata, Reservations,
-- Versioning, Confidentiality Clearance, Explicit Access Grants & Jobs
-- =============================================================================

-- 1. Classifications (5 ordered confidentiality levels per tenant)
CREATE TABLE IF NOT EXISTS "app"."document_classifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "code" text NOT NULL,
  "label" text NOT NULL,
  "security_rank" integer NOT NULL,
  "description" text NOT NULL,
  "default_allowed" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_classifications_code_chk" CHECK ("code" IN ('public', 'internal', 'restricted', 'confidential', 'highly_restricted')),
  CONSTRAINT "doc_classifications_rank_chk" CHECK ("security_rank" BETWEEN 1 AND 5)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_classifications_tenant_code_uq" ON "app"."document_classifications" ("tenant_id", "code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_classifications_tenant_rank_uq" ON "app"."document_classifications" ("tenant_id", "security_rank");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_classifications_tenant_id_uq" ON "app"."document_classifications" ("tenant_id", "id");
--> statement-breakpoint

-- 2. Configurable Document Categories
CREATE TABLE IF NOT EXISTS "app"."document_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "default_document_type" text DEFAULT 'controlled' NOT NULL,
  "is_system_template" boolean DEFAULT false NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "created_by_user_id" uuid REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_categories_status_chk" CHECK ("status" IN ('active', 'archived')),
  CONSTRAINT "doc_categories_default_type_chk" CHECK ("default_document_type" IN ('controlled', 'general'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_categories_tenant_code_uq" ON "app"."document_categories" ("tenant_id", "code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_categories_tenant_id_uq" ON "app"."document_categories" ("tenant_id", "id");
--> statement-breakpoint

-- 3. Document Numbering Configuration & Atomic Sequences
CREATE TABLE IF NOT EXISTS "app"."document_numbering_configs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "pattern_template" text DEFAULT '{PREFIX}-{CATEGORY}-{SEQUENCE}' NOT NULL,
  "tenant_prefix" text DEFAULT 'DOC' NOT NULL,
  "include_department_component" boolean DEFAULT true NOT NULL,
  "sequence_length" integer DEFAULT 4 NOT NULL,
  "sequence_scope" text DEFAULT 'company_category' NOT NULL,
  "allow_manual_legacy_reference" boolean DEFAULT false NOT NULL,
  "updated_by_user_id" uuid REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_numbering_configs_seq_len_chk" CHECK ("sequence_length" BETWEEN 3 AND 8),
  CONSTRAINT "doc_numbering_configs_scope_chk" CHECK ("sequence_scope" IN ('tenant', 'company', 'company_category'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_numbering_configs_tenant_uq" ON "app"."document_numbering_configs" ("tenant_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app"."numbering_sequences" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "scope_key" text NOT NULL,
  "last_value" bigint DEFAULT 0 NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "numbering_sequences_nonneg_chk" CHECK ("last_value" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "numbering_sequences_tenant_scope_uq" ON "app"."numbering_sequences" ("tenant_id", "scope_key");
--> statement-breakpoint

-- 4. Document Libraries (tenant-owned or company-owned)
CREATE TABLE IF NOT EXISTS "app"."document_libraries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "ownership_scope" text NOT NULL,
  "company_id" uuid,
  "name" text NOT NULL,
  "description" text,
  "status" text DEFAULT 'active' NOT NULL,
  "created_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_libraries_company_fk" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "app"."companies"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "doc_libraries_scope_chk" CHECK ("ownership_scope" IN ('tenant', 'company')),
  CONSTRAINT "doc_libraries_scope_company_chk" CHECK (("ownership_scope" = 'tenant' AND "company_id" IS NULL) OR ("ownership_scope" = 'company' AND "company_id" IS NOT NULL)),
  CONSTRAINT "doc_libraries_status_chk" CHECK ("status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_libraries_tenant_id_uq" ON "app"."document_libraries" ("tenant_id", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "doc_libraries_tenant_company_idx" ON "app"."document_libraries" ("tenant_id", "company_id");
--> statement-breakpoint

-- 5. Hierarchical Folders (same library, same tenant, cycle-protected)
CREATE TABLE IF NOT EXISTS "app"."folders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "library_id" uuid NOT NULL,
  "parent_folder_id" uuid,
  "name" text NOT NULL,
  "description" text,
  "status" text DEFAULT 'active' NOT NULL,
  "created_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "folders_library_fk" FOREIGN KEY ("tenant_id", "library_id") REFERENCES "app"."document_libraries"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "folders_no_self_parent_chk" CHECK ("parent_folder_id" IS DISTINCT FROM "id"),
  CONSTRAINT "folders_status_chk" CHECK ("status" IN ('active', 'archived'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "folders_tenant_id_uq" ON "app"."folders" ("tenant_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "folders_tenant_lib_id_uq" ON "app"."folders" ("tenant_id", "library_id", "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "folders_tenant_lib_parent_idx" ON "app"."folders" ("tenant_id", "library_id", "parent_folder_id");
--> statement-breakpoint
ALTER TABLE "app"."folders"
  ADD CONSTRAINT "folders_parent_same_library_fk"
  FOREIGN KEY ("tenant_id", "library_id", "parent_folder_id")
  REFERENCES "app"."folders"("tenant_id", "library_id", "id") ON DELETE restrict;
--> statement-breakpoint

-- 6. Documents
CREATE TABLE IF NOT EXISTS "app"."documents" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "ownership_scope" text NOT NULL,
  "company_id" uuid,
  "department_id" uuid,
  "branch_id" uuid,
  "library_id" uuid NOT NULL,
  "folder_id" uuid,
  "category_id" uuid NOT NULL,
  "classification_id" uuid NOT NULL,
  "owner_membership_id" uuid NOT NULL,
  "reference" text NOT NULL,
  "is_legacy_reference" boolean DEFAULT false NOT NULL,
  "title" text NOT NULL,
  "description" text,
  "document_type" text DEFAULT 'controlled' NOT NULL,
  "lifecycle_status" text DEFAULT 'draft' NOT NULL,
  "effective_version_id" uuid,
  "keywords" text[] DEFAULT ARRAY[]::text[] NOT NULL,
  "review_date" timestamp with time zone,
  "expiry_date" timestamp with time zone,
  "created_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "updated_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "documents_company_fk" FOREIGN KEY ("tenant_id", "company_id") REFERENCES "app"."companies"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_department_fk" FOREIGN KEY ("tenant_id", "company_id", "department_id") REFERENCES "app"."departments"("tenant_id", "company_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_branch_fk" FOREIGN KEY ("tenant_id", "company_id", "branch_id") REFERENCES "app"."branches"("tenant_id", "company_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_library_fk" FOREIGN KEY ("tenant_id", "library_id") REFERENCES "app"."document_libraries"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_folder_same_lib_fk" FOREIGN KEY ("tenant_id", "library_id", "folder_id") REFERENCES "app"."folders"("tenant_id", "library_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_category_fk" FOREIGN KEY ("tenant_id", "category_id") REFERENCES "app"."document_categories"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_classification_fk" FOREIGN KEY ("tenant_id", "classification_id") REFERENCES "app"."document_classifications"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_owner_membership_fk" FOREIGN KEY ("tenant_id", "owner_membership_id") REFERENCES "app"."tenant_memberships"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "documents_scope_chk" CHECK ("ownership_scope" IN ('tenant', 'company')),
  CONSTRAINT "documents_scope_company_chk" CHECK (("ownership_scope" = 'tenant' AND "company_id" IS NULL AND "department_id" IS NULL AND "branch_id" IS NULL) OR ("ownership_scope" = 'company' AND "company_id" IS NOT NULL)),
  CONSTRAINT "documents_type_chk" CHECK ("document_type" IN ('controlled', 'general')),
  CONSTRAINT "documents_lifecycle_chk" CHECK ("lifecycle_status" IN ('draft', 'submitted', 'under_review', 'revision_required', 'pending_approval', 'rejected', 'approved', 'effective', 'superseded', 'withdrawn', 'expired', 'archived', 'pending_disposal', 'disposed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "documents_tenant_id_uq" ON "app"."documents" ("tenant_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "documents_tenant_reference_uq" ON "app"."documents" ("tenant_id", "reference");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_tenant_library_idx" ON "app"."documents" ("tenant_id", "library_id", "folder_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "documents_tenant_company_idx" ON "app"."documents" ("tenant_id", "company_id", "lifecycle_status");
--> statement-breakpoint

-- 7. Document Versions (immutable version identity)
CREATE TABLE IF NOT EXISTS "app"."document_versions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "document_id" uuid NOT NULL,
  "major_version" integer NOT NULL,
  "minor_version" integer NOT NULL,
  "revision_reason" text NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "metadata_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_versions_document_fk" FOREIGN KEY ("tenant_id", "document_id") REFERENCES "app"."documents"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "doc_versions_major_chk" CHECK ("major_version" >= 0),
  CONSTRAINT "doc_versions_minor_chk" CHECK ("minor_version" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_versions_tenant_id_uq" ON "app"."document_versions" ("tenant_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_versions_tenant_doc_id_uq" ON "app"."document_versions" ("tenant_id", "document_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_versions_doc_number_uq" ON "app"."document_versions" ("tenant_id", "document_id", "major_version", "minor_version");
--> statement-breakpoint
ALTER TABLE "app"."documents"
  ADD CONSTRAINT "documents_effective_version_fk"
  FOREIGN KEY ("tenant_id", "id", "effective_version_id")
  REFERENCES "app"."document_versions"("tenant_id", "document_id", "id") ON DELETE restrict;
--> statement-breakpoint

-- 8. Document Files (immutable storage key metadata)
CREATE TABLE IF NOT EXISTS "app"."document_files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "document_id" uuid NOT NULL,
  "version_id" uuid NOT NULL,
  "bucket_name" text NOT NULL,
  "object_key" text NOT NULL,
  "original_filename" text NOT NULL,
  "file_extension" text NOT NULL,
  "declared_mime_type" text NOT NULL,
  "detected_mime_type" text,
  "declared_size_bytes" bigint NOT NULL,
  "actual_size_bytes" bigint,
  "sha256_checksum" text,
  "processing_status" text DEFAULT 'pending' NOT NULL,
  "scan_status" text DEFAULT 'pending' NOT NULL,
  "scan_engine" text,
  "scan_message" text,
  "is_promoted" boolean DEFAULT false NOT NULL,
  "uploaded_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "uploaded_at" timestamp with time zone,
  "processed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_files_version_fk" FOREIGN KEY ("tenant_id", "document_id", "version_id") REFERENCES "app"."document_versions"("tenant_id", "document_id", "id") ON DELETE restrict,
  CONSTRAINT "doc_files_declared_size_chk" CHECK ("declared_size_bytes" BETWEEN 1 AND 104857600),
  CONSTRAINT "doc_files_processing_status_chk" CHECK ("processing_status" IN ('pending', 'uploaded', 'validating', 'scanning', 'available', 'quarantined', 'failed')),
  CONSTRAINT "doc_files_scan_status_chk" CHECK ("scan_status" IN ('pending', 'clean', 'infected', 'scanner_unavailable', 'error', 'synthetic_fixture_verified'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_files_tenant_id_uq" ON "app"."document_files" ("tenant_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_files_object_key_uq" ON "app"."document_files" ("bucket_name", "object_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "doc_files_tenant_doc_ver_idx" ON "app"."document_files" ("tenant_id", "document_id", "version_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "doc_files_tenant_status_idx" ON "app"."document_files" ("tenant_id", "processing_status");
--> statement-breakpoint

-- 9. Upload Sessions & Atomic Storage Reservations
CREATE TABLE IF NOT EXISTS "app"."upload_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "document_id" uuid NOT NULL,
  "version_id" uuid NOT NULL,
  "file_id" uuid NOT NULL,
  "bucket_name" text NOT NULL,
  "object_key" text NOT NULL,
  "declared_size_bytes" bigint NOT NULL,
  "status" text DEFAULT 'initiated' NOT NULL,
  "failure_reason" text,
  "initiated_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "expires_at" timestamp with time zone NOT NULL,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "upload_sessions_file_fk" FOREIGN KEY ("tenant_id", "file_id") REFERENCES "app"."document_files"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "upload_sessions_status_chk" CHECK ("status" IN ('initiated', 'uploaded', 'processing', 'completed', 'cancelled', 'expired', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "upload_sessions_tenant_id_uq" ON "app"."upload_sessions" ("tenant_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "upload_sessions_file_uq" ON "app"."upload_sessions" ("tenant_id", "file_id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app"."storage_reservations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "upload_session_id" uuid NOT NULL,
  "file_id" uuid NOT NULL,
  "reserved_bytes" bigint NOT NULL,
  "committed_bytes" bigint,
  "status" text DEFAULT 'active' NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "settled_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "storage_reservations_session_fk" FOREIGN KEY ("tenant_id", "upload_session_id") REFERENCES "app"."upload_sessions"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "storage_reservations_bytes_pos_chk" CHECK ("reserved_bytes" > 0),
  CONSTRAINT "storage_reservations_status_chk" CHECK ("status" IN ('active', 'committed', 'released', 'expired'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "storage_reservations_session_uq" ON "app"."storage_reservations" ("tenant_id", "upload_session_id");
--> statement-breakpoint

-- 10. Membership Confidentiality Clearances
CREATE TABLE IF NOT EXISTS "app"."membership_clearances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "membership_id" uuid NOT NULL,
  "classification_id" uuid NOT NULL,
  "scope_type" text NOT NULL,
  "company_id" uuid,
  "department_id" uuid,
  "status" text DEFAULT 'active' NOT NULL,
  "reason" text,
  "granted_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "granted_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone,
  "revoked_by_user_id" uuid REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "revoked_at" timestamp with time zone,
  "revocation_reason" text,
  CONSTRAINT "membership_clearances_membership_fk" FOREIGN KEY ("tenant_id", "membership_id") REFERENCES "app"."tenant_memberships"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "membership_clearances_classification_fk" FOREIGN KEY ("tenant_id", "classification_id") REFERENCES "app"."document_classifications"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "membership_clearances_scope_chk" CHECK ("scope_type" IN ('tenant', 'company', 'department')),
  CONSTRAINT "membership_clearances_scope_refs_chk" CHECK (("scope_type" = 'tenant' AND "company_id" IS NULL AND "department_id" IS NULL) OR ("scope_type" = 'company' AND "company_id" IS NOT NULL AND "department_id" IS NULL) OR ("scope_type" = 'department' AND "company_id" IS NOT NULL AND "department_id" IS NOT NULL)),
  CONSTRAINT "membership_clearances_status_chk" CHECK ("status" IN ('active', 'revoked'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "membership_clearances_lookup_idx" ON "app"."membership_clearances" ("tenant_id", "membership_id", "status");
--> statement-breakpoint

-- 11. Explicit Individual Document Access Grants
CREATE TABLE IF NOT EXISTS "app"."document_access_grants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "document_id" uuid NOT NULL,
  "grantee_membership_id" uuid NOT NULL,
  "can_read_metadata" boolean DEFAULT true NOT NULL,
  "can_preview" boolean DEFAULT false NOT NULL,
  "can_download" boolean DEFAULT false NOT NULL,
  "reason" text,
  "status" text DEFAULT 'active' NOT NULL,
  "granted_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "granted_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone,
  "revoked_by_user_id" uuid REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "revoked_at" timestamp with time zone,
  "revocation_reason" text,
  CONSTRAINT "doc_access_grants_document_fk" FOREIGN KEY ("tenant_id", "document_id") REFERENCES "app"."documents"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "doc_access_grants_grantee_fk" FOREIGN KEY ("tenant_id", "grantee_membership_id") REFERENCES "app"."tenant_memberships"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "doc_access_grants_action_chk" CHECK ("can_read_metadata" OR "can_preview" OR "can_download"),
  CONSTRAINT "doc_access_grants_status_chk" CHECK ("status" IN ('active', 'revoked'))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "doc_access_grants_lookup_idx" ON "app"."document_access_grants" ("tenant_id", "document_id", "grantee_membership_id", "status");
--> statement-breakpoint

-- 12. Durable PostgreSQL Processing Jobs
CREATE TABLE IF NOT EXISTS "app"."document_processing_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "job_type" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 3 NOT NULL,
  "last_error" text,
  "locked_at" timestamp with time zone,
  "locked_by" text,
  "run_after" timestamp with time zone DEFAULT now() NOT NULL,
  "completed_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "doc_jobs_status_chk" CHECK ("status" IN ('pending', 'processing', 'completed', 'failed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "doc_jobs_idempotency_uq" ON "app"."document_processing_jobs" ("tenant_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "doc_jobs_claim_idx" ON "app"."document_processing_jobs" ("status", "run_after");
--> statement-breakpoint

-- =============================================================================
-- Concurrency-safe folder cycle prevention trigger
-- =============================================================================
CREATE OR REPLACE FUNCTION app.prevent_folder_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_catalog
AS $$
DECLARE
  v_cycle_found boolean;
BEGIN
  IF NEW.parent_folder_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_folder_id = NEW.id THEN
    RAISE EXCEPTION 'folder hierarchy cycle detected';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtext('folder_hierarchy:' || NEW.tenant_id::text || ':' || NEW.library_id::text)
  );

  WITH RECURSIVE ancestors AS (
    SELECT f.id, f.parent_folder_id
    FROM app.folders f
    WHERE f.tenant_id = NEW.tenant_id
      AND f.library_id = NEW.library_id
      AND f.id = NEW.parent_folder_id
    UNION ALL
    SELECT p.id, p.parent_folder_id
    FROM app.folders p
    INNER JOIN ancestors a ON p.id = a.parent_folder_id
    WHERE p.tenant_id = NEW.tenant_id
      AND p.library_id = NEW.library_id
  )
  SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = NEW.id)
  INTO v_cycle_found;

  IF v_cycle_found THEN
    RAISE EXCEPTION 'folder hierarchy cycle detected';
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS trg_prevent_folder_cycle ON app.folders;
--> statement-breakpoint
CREATE TRIGGER trg_prevent_folder_cycle
  BEFORE INSERT OR UPDATE OF parent_folder_id, library_id ON app.folders
  FOR EACH ROW EXECUTE FUNCTION app.prevent_folder_cycle();
--> statement-breakpoint

-- =============================================================================
-- Atomic Document Numbering Sequence Allocation
-- =============================================================================
CREATE OR REPLACE FUNCTION app.allocate_document_number(
  p_tenant_id uuid,
  p_scope_key text
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
DECLARE
  v_next bigint;
BEGIN
  IF p_tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'Cross-tenant numbering allocation denied' USING ERRCODE = '42501';
  END IF;

  INSERT INTO app.numbering_sequences (tenant_id, scope_key, last_value, updated_at)
  VALUES (p_tenant_id, p_scope_key, 1, now())
  ON CONFLICT (tenant_id, scope_key)
  DO UPDATE SET
    last_value = app.numbering_sequences.last_value + 1,
    updated_at = now()
  RETURNING last_value INTO v_next;

  RETURN v_next;
END;
$$;
--> statement-breakpoint

-- =============================================================================
-- Atomic Storage Quota Reservation, Commit, Release & Reconciliation
-- =============================================================================
CREATE OR REPLACE FUNCTION app.reserve_tenant_storage(
  p_tenant_id uuid,
  p_upload_session_id uuid,
  p_file_id uuid,
  p_bytes bigint,
  p_expires_at timestamp with time zone
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
DECLARE
  v_allocated bigint;
  v_used bigint;
  v_reserved bigint;
  v_res_id uuid;
BEGIN
  IF p_tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'Cross-tenant storage reservation denied' USING ERRCODE = '42501';
  END IF;

  IF p_bytes <= 0 THEN
    RAISE EXCEPTION 'Reservation bytes must be positive' USING ERRCODE = '22023';
  END IF;

  SELECT allocated_quota_bytes, used_bytes, reserved_bytes
  INTO v_allocated, v_used, v_reserved
  FROM app.tenant_storage_usage
  WHERE tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant storage record not found' USING ERRCODE = 'P0002';
  END IF;

  IF (v_used + v_reserved + p_bytes) > v_allocated THEN
    RAISE EXCEPTION 'STORAGE_QUOTA_EXCEEDED' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO app.storage_reservations (
    tenant_id, upload_session_id, file_id, reserved_bytes, status, expires_at
  )
  VALUES (
    p_tenant_id, p_upload_session_id, p_file_id, p_bytes, 'active', p_expires_at
  )
  RETURNING id INTO v_res_id;

  UPDATE app.tenant_storage_usage
  SET reserved_bytes = reserved_bytes + p_bytes,
      version = version + 1,
      updated_at = now()
  WHERE tenant_id = p_tenant_id;

  RETURN v_res_id;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.commit_storage_reservation(
  p_tenant_id uuid,
  p_upload_session_id uuid,
  p_actual_bytes bigint
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
DECLARE
  v_res app.storage_reservations%ROWTYPE;
  v_allocated bigint;
  v_used bigint;
  v_reserved bigint;
BEGIN
  IF p_tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'Cross-tenant storage commit denied' USING ERRCODE = '42501';
  END IF;

  SELECT allocated_quota_bytes, used_bytes, reserved_bytes
  INTO v_allocated, v_used, v_reserved
  FROM app.tenant_storage_usage
  WHERE tenant_id = p_tenant_id
  FOR UPDATE;

  SELECT *
  INTO v_res
  FROM app.storage_reservations
  WHERE tenant_id = p_tenant_id
    AND upload_session_id = p_upload_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_res.status <> 'active' THEN
    RETURN;
  END IF;

  IF (v_used + p_actual_bytes) > v_allocated THEN
    RAISE EXCEPTION 'STORAGE_QUOTA_EXCEEDED' USING ERRCODE = 'P0001';
  END IF;

  UPDATE app.storage_reservations
  SET status = 'committed',
      committed_bytes = p_actual_bytes,
      settled_at = now(),
      updated_at = now()
  WHERE id = v_res.id;

  UPDATE app.tenant_storage_usage
  SET reserved_bytes = GREATEST(0, reserved_bytes - v_res.reserved_bytes),
      used_bytes = used_bytes + p_actual_bytes,
      version = version + 1,
      updated_at = now()
  WHERE tenant_id = p_tenant_id;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.release_storage_reservation(
  p_tenant_id uuid,
  p_upload_session_id uuid,
  p_target_status text DEFAULT 'released'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
DECLARE
  v_res app.storage_reservations%ROWTYPE;
BEGIN
  IF p_tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'Cross-tenant storage release denied' USING ERRCODE = '42501';
  END IF;

  IF p_target_status NOT IN ('released', 'expired') THEN
    RAISE EXCEPTION 'Invalid reservation release status' USING ERRCODE = '22023';
  END IF;

  PERFORM 1 FROM app.tenant_storage_usage WHERE tenant_id = p_tenant_id FOR UPDATE;

  SELECT *
  INTO v_res
  FROM app.storage_reservations
  WHERE tenant_id = p_tenant_id
    AND upload_session_id = p_upload_session_id
  FOR UPDATE;

  IF NOT FOUND OR v_res.status <> 'active' THEN
    RETURN;
  END IF;

  UPDATE app.storage_reservations
  SET status = p_target_status,
      settled_at = now(),
      updated_at = now()
  WHERE id = v_res.id;

  UPDATE app.tenant_storage_usage
  SET reserved_bytes = GREATEST(0, reserved_bytes - v_res.reserved_bytes),
      version = version + 1,
      updated_at = now()
  WHERE tenant_id = p_tenant_id;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.reconcile_tenant_storage_usage(p_tenant_id uuid)
RETURNS TABLE (
  used_bytes bigint,
  reserved_bytes bigint,
  allocated_quota_bytes bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
#variable_conflict use_column
DECLARE
  v_used bigint;
  v_reserved bigint;
  v_allocated bigint;
BEGIN
  IF p_tenant_id IS DISTINCT FROM app.current_tenant_id() THEN
    RAISE EXCEPTION 'Cross-tenant storage reconciliation denied' USING ERRCODE = '42501';
  END IF;

  SELECT tsu.allocated_quota_bytes
  INTO v_allocated
  FROM app.tenant_storage_usage tsu
  WHERE tsu.tenant_id = p_tenant_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tenant storage record not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT COALESCE(SUM(COALESCE(df.actual_size_bytes, 0)), 0)::bigint
  INTO v_used
  FROM app.document_files df
  WHERE df.tenant_id = p_tenant_id
    AND df.processing_status IN ('available', 'quarantined')
    AND df.actual_size_bytes IS NOT NULL;

  SELECT COALESCE(SUM(sr.reserved_bytes), 0)::bigint
  INTO v_reserved
  FROM app.storage_reservations sr
  WHERE sr.tenant_id = p_tenant_id
    AND sr.status = 'active';

  UPDATE app.tenant_storage_usage
  SET used_bytes = v_used,
      reserved_bytes = v_reserved,
      last_reconciled_at = now(),
      version = version + 1,
      updated_at = now()
  WHERE tenant_id = p_tenant_id;

  RETURN QUERY SELECT v_used, v_reserved, v_allocated;
END;
$$;
--> statement-breakpoint

-- =============================================================================
-- Tenant Document Defaults Seeder (Classifications, 21 Categories, Numbering)
-- =============================================================================
CREATE OR REPLACE FUNCTION app.seed_tenant_document_defaults(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
DECLARE
  v_prefix text;
BEGIN
  INSERT INTO app.document_classifications (tenant_id, code, label, security_rank, description, default_allowed)
  VALUES
    (p_tenant_id, 'public', 'Public (Internal Distribution)', 1, 'Eligible for broad internal tenant distribution. Never grants anonymous internet access.', true),
    (p_tenant_id, 'internal', 'Internal', 2, 'Routine organisational documents accessible to authorised tenant members.', true),
    (p_tenant_id, 'restricted', 'Restricted', 3, 'Controlled distribution requiring explicit Restricted clearance or higher in scope.', false),
    (p_tenant_id, 'confidential', 'Confidential', 4, 'Sensitive business, legal or HR material requiring explicit Confidential clearance or higher.', false),
    (p_tenant_id, 'highly_restricted', 'Highly Restricted', 5, 'Executive, board or regulated material requiring explicit Highly Restricted clearance and strict delivery controls.', false)
  ON CONFLICT (tenant_id, code) DO NOTHING;

  INSERT INTO app.document_categories (tenant_id, code, name, description, default_document_type, is_system_template, status)
  VALUES
    (p_tenant_id, 'POL', 'Policy', 'Enterprise and company governance policies.', 'controlled', true, 'active'),
    (p_tenant_id, 'PRO', 'Procedure', 'Operational and compliance procedures.', 'controlled', true, 'active'),
    (p_tenant_id, 'SOP', 'Standard Operating Procedure', 'Step-by-step operational instructions.', 'controlled', true, 'active'),
    (p_tenant_id, 'MAN', 'Manual', 'Comprehensive quality, safety or operational manuals.', 'controlled', true, 'active'),
    (p_tenant_id, 'CON', 'Contract', 'Executed or draft commercial contracts.', 'controlled', true, 'active'),
    (p_tenant_id, 'AGR', 'Agreement', 'Formal agreements, SLAs and MOUs.', 'controlled', true, 'active'),
    (p_tenant_id, 'EMP', 'Employment Record', 'Employee and HR records.', 'controlled', true, 'active'),
    (p_tenant_id, 'LTR', 'Letter', 'Official inbound and outbound correspondence.', 'general', true, 'active'),
    (p_tenant_id, 'MEM', 'Memorandum', 'Internal executive and departmental memoranda.', 'general', true, 'active'),
    (p_tenant_id, 'RPT', 'Report', 'Operational, technical and management reports.', 'general', true, 'active'),
    (p_tenant_id, 'FIN', 'Financial Document', 'Financial statements, budgets and accounting records.', 'controlled', true, 'active'),
    (p_tenant_id, 'QMS', 'Quality Management Document', 'Quality system documentation and records.', 'controlled', true, 'active'),
    (p_tenant_id, 'HSE', 'Health, Safety and Environment Document', 'HSE standards, risk assessments and safety records.', 'controlled', true, 'active'),
    (p_tenant_id, 'CRT', 'Certificate', 'Compliance, calibration and accreditation certificates.', 'controlled', true, 'active'),
    (p_tenant_id, 'LIC', 'Licence', 'Regulatory permits and operating licences.', 'controlled', true, 'active'),
    (p_tenant_id, 'REG', 'Register', 'Controlled logs, asset lists and compliance registers.', 'controlled', true, 'active'),
    (p_tenant_id, 'MIN', 'Meeting Minutes', 'Board, committee and management meeting minutes.', 'general', true, 'active'),
    (p_tenant_id, 'FRM', 'Form', 'Standardised blank and completed organisational forms.', 'controlled', true, 'active'),
    (p_tenant_id, 'TRN', 'Training Record', 'Training materials, attendance and competency records.', 'general', true, 'active'),
    (p_tenant_id, 'AUD', 'Audit Document', 'Internal and external audit plans, findings and evidence.', 'controlled', true, 'active'),
    (p_tenant_id, 'GEN', 'General Document', 'General business records not covered by specialised categories.', 'general', true, 'active')
  ON CONFLICT (tenant_id, code) DO NOTHING;

  SELECT upper(left(regexp_replace(t.slug, '[^a-zA-Z0-9]', '', 'g'), 4))
  INTO v_prefix
  FROM app.tenants t
  WHERE t.id = p_tenant_id;

  IF v_prefix IS NULL OR char_length(v_prefix) < 2 THEN
    v_prefix := 'DOC';
  END IF;

  INSERT INTO app.document_numbering_configs (
    tenant_id, pattern_template, tenant_prefix, include_department_component,
    sequence_length, sequence_scope, allow_manual_legacy_reference
  )
  VALUES (
    p_tenant_id, '{PREFIX}-{CATEGORY}-{SEQUENCE}', v_prefix, true, 4, 'company_category', false
  )
  ON CONFLICT (tenant_id) DO NOTHING;
END;
$$;
--> statement-breakpoint

-- Backfill document defaults for all existing tenants without modifying tenant data.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT id FROM app.tenants LOOP
    PERFORM app.seed_tenant_document_defaults(r.id);
  END LOOP;
END $$;
--> statement-breakpoint

-- =============================================================================
-- Reconcile Permission Catalogue (58 permissions) & System Role Templates
-- =============================================================================
INSERT INTO app.permissions (code, module, action_group, description, is_privileged, is_delegable, module_available, supported_scopes, status)
VALUES
  ('library:read', 'documents', 'read', 'View authorised tenant and company document libraries.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('library:create', 'documents', 'create', 'Create tenant-owned or company-owned document libraries within authorised scope.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('library:update', 'documents', 'update', 'Edit document library metadata within authorised scope.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('library:archive', 'documents', 'lifecycle', 'Archive document libraries without deleting contained records or files.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('folder:read', 'documents', 'read', 'Browse folder structures inside authorised document libraries.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('folder:create', 'documents', 'create', 'Create folders and subfolders inside authorised document libraries.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('folder:update', 'documents', 'update', 'Rename or update folder metadata inside authorised document libraries.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('folder:move', 'documents', 'update', 'Move folders within the same authorised document library.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('folder:archive', 'documents', 'lifecycle', 'Archive folders without cascade-deleting contained documents or files.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('document_category:manage', 'documents', 'update', 'Create, edit and archive configurable tenant document categories.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('document_numbering:manage', 'documents', 'update', 'Configure tenant document reference numbering patterns and sequence scope.', true, true, true, ARRAY['tenant']::text[], 'active'),
  ('document:read', 'documents', 'read', 'View permitted controlled and general document metadata within authorised scope.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:create', 'documents', 'create', 'Register new documents and allocate references within authorised scope.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:update', 'documents', 'update', 'Update document metadata and move documents between folders in the same library.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:upload', 'documents', 'create', 'Initiate secure file uploads into quarantine for authorised document versions.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:preview', 'documents', 'read', 'Preview validated available document files subject to confidentiality clearance.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:download', 'documents', 'read', 'Download validated available document files subject to confidentiality clearance.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:version_create', 'documents', 'create', 'Create new draft revisions for authorised documents without overwriting history.', false, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:access_grant', 'documents', 'assign', 'Grant explicit per-document access exceptions to eligible tenant memberships.', true, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:access_revoke', 'documents', 'assign', 'Revoke explicit per-document access grants.', true, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active'),
  ('document:classification_manage', 'documents', 'update', 'Change or downgrade document confidentiality classification with fresh MFA.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('document:clearance_read', 'documents', 'read', 'View membership confidentiality clearance assignments within authorised scope.', false, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('document:clearance_manage', 'documents', 'assign', 'Grant or revoke scoped confidentiality clearances for eligible memberships.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('document:audit_read', 'documents', 'read', 'Inspect document activity, access denials and file processing audit events.', true, true, true, ARRAY['tenant', 'company']::text[], 'active'),
  ('document:archive', 'documents', 'lifecycle', 'Archive documents while preserving identity, versions, files and audit history.', true, true, true, ARRAY['tenant', 'company', 'department']::text[], 'active')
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

-- Backfill new permissions ONLY onto system role templates (never touching custom roles).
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
SELECT r.tenant_id, r.id, v.code
FROM app.roles r
CROSS JOIN (VALUES
  ('library:read'), ('library:create'), ('library:update'), ('library:archive'),
  ('folder:read'), ('folder:create'), ('folder:update'), ('folder:move'), ('folder:archive'),
  ('document:clearance_read'), ('document:audit_read')
) AS v(code)
WHERE r.code = 'company_admin' AND r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, v.code
FROM app.roles r
CROSS JOIN (VALUES
  ('library:read'), ('library:create'), ('library:update'),
  ('folder:read'), ('folder:create'), ('folder:update'), ('folder:move'), ('folder:archive'),
  ('document:upload'), ('document:preview'), ('document:download'), ('document:version_create'),
  ('document:access_grant'), ('document:access_revoke'), ('document:classification_manage'),
  ('document:audit_read')
) AS v(code)
WHERE r.code = 'document_controller' AND r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, v.code
FROM app.roles r
CROSS JOIN (VALUES
  ('library:read'), ('folder:read'), ('folder:create'), ('folder:update'),
  ('document:upload'), ('document:preview'), ('document:download'), ('document:version_create')
) AS v(code)
WHERE r.code = 'company_manager' AND r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, v.code
FROM app.roles r
CROSS JOIN (VALUES
  ('library:read'), ('folder:read'),
  ('document:upload'), ('document:preview'), ('document:download'), ('document:version_create')
) AS v(code)
WHERE r.code = 'standard_contributor' AND r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO app.role_permissions (tenant_id, role_id, permission_code)
SELECT r.tenant_id, r.id, v.code
FROM app.roles r
CROSS JOIN (VALUES
  ('library:read'), ('folder:read'), ('document:preview'), ('document:audit_read')
) AS v(code)
WHERE r.code = 'read_only_auditor' AND r.is_system_template = true
ON CONFLICT DO NOTHING;
--> statement-breakpoint

-- =============================================================================
-- ENABLE & FORCE RLS on all 14 new tables (fail-closed tenant isolation)
-- =============================================================================
DO $$
DECLARE
  tbl text;
  tbls text[] := ARRAY[
    'document_classifications',
    'document_categories',
    'document_numbering_configs',
    'numbering_sequences',
    'document_libraries',
    'folders',
    'documents',
    'document_versions',
    'document_files',
    'upload_sessions',
    'storage_reservations',
    'membership_clearances',
    'document_access_grants',
    'document_processing_jobs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tbls LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', tbl || '_tenant_select_policy', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', tbl || '_tenant_insert_policy', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', tbl || '_tenant_update_policy', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON app.%I', tbl || '_tenant_delete_policy', tbl);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR SELECT USING (tenant_id = app.current_tenant_id())', tbl || '_tenant_select_policy', tbl);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR INSERT WITH CHECK (tenant_id = app.current_tenant_id())', tbl || '_tenant_insert_policy', tbl);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR UPDATE USING (tenant_id = app.current_tenant_id()) WITH CHECK (tenant_id = app.current_tenant_id())', tbl || '_tenant_update_policy', tbl);
    EXECUTE format('CREATE POLICY %I ON app.%I FOR DELETE USING (tenant_id = app.current_tenant_id())', tbl || '_tenant_delete_policy', tbl);
  END LOOP;
END $$;
--> statement-breakpoint

-- =============================================================================
-- Least-privilege runtime grants for v1_docstor_app & Data API revocations
-- =============================================================================
DO $$
DECLARE
  tbl text;
  tbls text[] := ARRAY[
    'document_classifications',
    'document_categories',
    'document_numbering_configs',
    'numbering_sequences',
    'document_libraries',
    'folders',
    'documents',
    'document_versions',
    'document_files',
    'upload_sessions',
    'storage_reservations',
    'membership_clearances',
    'document_access_grants',
    'document_processing_jobs'
  ];
BEGIN
  FOREACH tbl IN ARRAY tbls LOOP
    EXECUTE format('REVOKE ALL ON TABLE app.%I FROM PUBLIC', tbl);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE app.%I FROM anon', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE app.%I FROM authenticated', tbl);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE app.%I TO v1_docstor_app', tbl);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.prevent_folder_cycle() FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.allocate_document_number(uuid, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.reserve_tenant_storage(uuid, uuid, uuid, bigint, timestamp with time zone) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.commit_storage_reservation(uuid, uuid, bigint) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.release_storage_reservation(uuid, uuid, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.reconcile_tenant_storage_usage(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.seed_tenant_document_defaults(uuid) FROM PUBLIC;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.allocate_document_number(uuid, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.reserve_tenant_storage(uuid, uuid, uuid, bigint, timestamp with time zone) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.commit_storage_reservation(uuid, uuid, bigint) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.release_storage_reservation(uuid, uuid, text) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.reconcile_tenant_storage_usage(uuid) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.seed_tenant_document_defaults(uuid) TO v1_docstor_app;
  END IF;
END $$;
