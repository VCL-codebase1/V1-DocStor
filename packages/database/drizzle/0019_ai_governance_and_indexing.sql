-- PROMPT-008G: Additive migration for tenant AI governance, document content
-- full-text indexing (tsvector + GIN), cached AI artifacts, and immutable usage metering.

CREATE TABLE app.tenant_ai_settings (
  tenant_id uuid PRIMARY KEY REFERENCES app.tenants(id) ON DELETE RESTRICT,
  ai_enabled boolean NOT NULL DEFAULT false,
  max_classification_rank integer NOT NULL DEFAULT 3 CHECK (max_classification_rank BETWEEN 1 AND 5),
  auto_index_on_upload boolean NOT NULL DEFAULT true,
  daily_request_limit integer NOT NULL DEFAULT 200 CHECK (daily_request_limit BETWEEN 10 AND 5000),
  updated_by_user_id uuid REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE TABLE app.document_content_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  version_id uuid NOT NULL,
  file_id uuid NOT NULL,
  chunk_index integer NOT NULL CHECK (chunk_index >= 0),
  content text NOT NULL,
  token_estimate integer NOT NULL DEFAULT 0 CHECK (token_estimate >= 0),
  search_vector tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doc_content_chunks_doc_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_content_chunks_ver_fk FOREIGN KEY (tenant_id, document_id, version_id)
    REFERENCES app.document_versions(tenant_id, document_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_content_chunks_file_fk FOREIGN KEY (tenant_id, file_id)
    REFERENCES app.document_files(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE INDEX doc_content_chunks_doc_ver_idx
  ON app.document_content_chunks (tenant_id, document_id, version_id);
--> statement-breakpoint

CREATE INDEX doc_content_chunks_search_gin_idx
  ON app.document_content_chunks USING GIN (search_vector);
--> statement-breakpoint

CREATE TABLE app.document_ai_artifacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  version_id uuid,
  compared_version_id uuid,
  file_sha256 text NOT NULL,
  artifact_kind text NOT NULL CHECK (artifact_kind IN ('summary', 'metadata_suggestion', 'revision_diff')),
  model_name text NOT NULL,
  payload jsonb NOT NULL,
  created_by_user_id uuid REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doc_ai_artifacts_doc_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE UNIQUE INDEX doc_ai_artifacts_cache_uq
  ON app.document_ai_artifacts (
    tenant_id,
    document_id,
    COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(compared_version_id, '00000000-0000-0000-0000-000000000000'::uuid),
    artifact_kind,
    file_sha256
  );
--> statement-breakpoint

CREATE INDEX doc_ai_artifacts_lookup_idx
  ON app.document_ai_artifacts (tenant_id, document_id, artifact_kind);
--> statement-breakpoint

CREATE TABLE app.ai_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  actor_user_id uuid REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  feature text NOT NULL CHECK (feature IN ('index', 'suggest_metadata', 'summary', 'diff', 'ask')),
  model_name text NOT NULL,
  document_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cached boolean NOT NULL DEFAULT false,
  outcome text NOT NULL CHECK (outcome IN ('success', 'denied', 'failed', 'not_configured')),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint

CREATE INDEX ai_usage_logs_tenant_created_idx
  ON app.ai_usage_logs (tenant_id, created_at DESC);
--> statement-breakpoint

ALTER TABLE app.tenant_ai_settings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.tenant_ai_settings FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.tenant_ai_settings
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.document_content_chunks ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.document_content_chunks FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.document_content_chunks
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.document_ai_artifacts ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.document_ai_artifacts FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.document_ai_artifacts
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.ai_usage_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.ai_usage_logs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.ai_usage_logs
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

REVOKE ALL ON app.tenant_ai_settings, app.document_content_chunks, app.document_ai_artifacts, app.ai_usage_logs
  FROM PUBLIC, anon, authenticated, v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app.tenant_ai_settings TO v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON app.document_content_chunks, app.document_ai_artifacts TO v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON app.ai_usage_logs TO v1_docstor_app;
