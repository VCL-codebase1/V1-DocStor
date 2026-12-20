-- PROMPT-007A: Additive hardening migration
-- 1. Immutable, non-repeatable per-tenant initial clearance bootstrap guard.
-- 2. Durable cross-tenant background worker claim & expired-upload discovery functions.

CREATE UNIQUE INDEX IF NOT EXISTS "membership_clearances_tenant_id_uq"
  ON "app"."membership_clearances" ("tenant_id", "id");
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "app"."tenant_clearance_bootstrap" (
  "tenant_id" uuid PRIMARY KEY NOT NULL REFERENCES "app"."tenants"("id") ON DELETE restrict,
  "bootstrapped_by_user_id" uuid NOT NULL REFERENCES "app"."user_profiles"("id") ON DELETE restrict,
  "bootstrapped_membership_id" uuid NOT NULL,
  "target_membership_id" uuid NOT NULL,
  "clearance_id" uuid NOT NULL,
  "classification_code" text NOT NULL,
  "bootstrapped_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tcb_actor_membership_fk"
    FOREIGN KEY ("tenant_id", "bootstrapped_membership_id")
    REFERENCES "app"."tenant_memberships"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "tcb_target_membership_fk"
    FOREIGN KEY ("tenant_id", "target_membership_id")
    REFERENCES "app"."tenant_memberships"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "tcb_clearance_fk"
    FOREIGN KEY ("tenant_id", "clearance_id")
    REFERENCES "app"."membership_clearances"("tenant_id", "id") ON DELETE restrict,
  CONSTRAINT "tcb_classification_code_chk"
    CHECK ("classification_code" IN ('public', 'internal', 'restricted', 'confidential', 'highly_restricted'))
);
--> statement-breakpoint

ALTER TABLE "app"."tenant_clearance_bootstrap" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "app"."tenant_clearance_bootstrap" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS "tcb_tenant_select_policy" ON "app"."tenant_clearance_bootstrap";
--> statement-breakpoint
DROP POLICY IF EXISTS "tcb_tenant_insert_policy" ON "app"."tenant_clearance_bootstrap";
--> statement-breakpoint
CREATE POLICY "tcb_tenant_select_policy"
  ON "app"."tenant_clearance_bootstrap"
  FOR SELECT
  USING (tenant_id = app.current_tenant_id());
--> statement-breakpoint
CREATE POLICY "tcb_tenant_insert_policy"
  ON "app"."tenant_clearance_bootstrap"
  FOR INSERT
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

REVOKE ALL ON TABLE "app"."tenant_clearance_bootstrap" FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "app"."tenant_clearance_bootstrap" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "app"."tenant_clearance_bootstrap" FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    REVOKE ALL ON TABLE "app"."tenant_clearance_bootstrap" FROM v1_docstor_app;
    GRANT SELECT, INSERT ON TABLE "app"."tenant_clearance_bootstrap" TO v1_docstor_app;
  END IF;
END $$;
--> statement-breakpoint

-- =============================================================================
-- Durable cross-tenant processing job claim & stale-lock recovery
-- =============================================================================
CREATE OR REPLACE FUNCTION app.claim_next_document_processing_job(
  p_worker_id text,
  p_stale_after_seconds integer DEFAULT 300
)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  job_type text,
  idempotency_key text,
  payload jsonb,
  attempts integer,
  max_attempts integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
#variable_conflict use_column
DECLARE
  v_stale_seconds integer := GREATEST(COALESCE(p_stale_after_seconds, 300), 30);
  v_worker text := left(COALESCE(NULLIF(trim(p_worker_id), ''), 'docstor-worker'), 120);
BEGIN
  -- Fail stale jobs that have already exhausted max_attempts so they cannot loop forever.
  UPDATE app.document_processing_jobs j
  SET status = 'failed',
      locked_at = NULL,
      locked_by = NULL,
      last_error = COALESCE(j.last_error, 'Job exceeded maximum attempts after stale lock recovery.'),
      updated_at = now()
  WHERE j.status = 'processing'
    AND j.locked_at IS NOT NULL
    AND j.locked_at < (now() - make_interval(secs => v_stale_seconds))
    AND j.attempts >= j.max_attempts;

  RETURN QUERY
  WITH candidate AS (
    SELECT j.id
    FROM app.document_processing_jobs j
    WHERE (
      (j.status = 'pending' AND j.run_after <= now())
      OR (
        j.status = 'processing'
        AND j.locked_at IS NOT NULL
        AND j.locked_at < (now() - make_interval(secs => v_stale_seconds))
      )
    )
      AND j.attempts < j.max_attempts
    ORDER BY j.run_after ASC, j.created_at ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED
  )
  UPDATE app.document_processing_jobs target
  SET status = 'processing',
      attempts = target.attempts + 1,
      locked_at = now(),
      locked_by = v_worker,
      updated_at = now()
  FROM candidate
  WHERE target.id = candidate.id
  RETURNING
    target.id,
    target.tenant_id,
    target.job_type,
    target.idempotency_key,
    target.payload,
    target.attempts,
    target.max_attempts;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.list_tenants_with_expired_uploads(
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  tenant_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = app, pg_catalog
AS $$
#variable_conflict use_column
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100);
BEGIN
  RETURN QUERY
  SELECT DISTINCT us.tenant_id
  FROM app.upload_sessions us
  WHERE us.status = 'initiated'
    AND us.expires_at < now()
  LIMIT v_limit;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.claim_next_document_processing_job(text, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.list_tenants_with_expired_uploads(integer) FROM PUBLIC;
--> statement-breakpoint

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION app.claim_next_document_processing_job(text, integer) FROM anon;
    REVOKE ALL ON FUNCTION app.list_tenants_with_expired_uploads(integer) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION app.claim_next_document_processing_job(text, integer) FROM authenticated;
    REVOKE ALL ON FUNCTION app.list_tenants_with_expired_uploads(integer) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.claim_next_document_processing_job(text, integer) TO v1_docstor_app;
    GRANT EXECUTE ON FUNCTION app.list_tenants_with_expired_uploads(integer) TO v1_docstor_app;
  END IF;
END $$;
