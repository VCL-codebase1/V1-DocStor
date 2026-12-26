-- PROMPT-008E: Additive migration for periodic review schedules, review logs,
-- idempotent reminder dispatch tracking, expiry sweep discovery, and expanded
-- notification event types.

CREATE UNIQUE INDEX IF NOT EXISTS notifications_tenant_id_uq
  ON app.notifications (tenant_id, id);
--> statement-breakpoint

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
    'expiry.expired'
  ));
--> statement-breakpoint

UPDATE app.permissions
SET module_available = true,
    description = 'Manage periodic review schedules, reminders, reviewer assignments and expiry tracking.'
WHERE code = 'governance:review';
--> statement-breakpoint

CREATE TABLE app.document_review_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  reviewer_membership_id uuid,
  escalation_membership_id uuid,
  review_cycle_days integer CHECK (review_cycle_days IS NULL OR review_cycle_days BETWEEN 1 AND 3650),
  reminder_days_before integer[] NOT NULL DEFAULT ARRAY[30, 14, 7, 1]::integer[],
  escalation_grace_days integer NOT NULL DEFAULT 7 CHECK (escalation_grace_days BETWEEN 0 AND 365),
  reminders_enabled boolean NOT NULL DEFAULT true,
  schedule_generation integer NOT NULL DEFAULT 1 CHECK (schedule_generation >= 1),
  last_reviewed_at timestamptz,
  last_reviewed_by_membership_id uuid,
  last_review_outcome text CHECK (last_review_outcome IS NULL OR last_review_outcome IN ('confirmed_current', 'revision_initiated', 'marked_for_retirement')),
  last_review_notes text,
  last_escalated_at timestamptz,
  updated_by_user_id uuid REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doc_review_schedules_tenant_doc_uq UNIQUE (tenant_id, document_id),
  CONSTRAINT doc_review_schedules_doc_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_review_schedules_reviewer_fk FOREIGN KEY (tenant_id, reviewer_membership_id)
    REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_review_schedules_escalation_fk FOREIGN KEY (tenant_id, escalation_membership_id)
    REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_review_schedules_last_reviewer_fk FOREIGN KEY (tenant_id, last_reviewed_by_membership_id)
    REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE INDEX doc_review_schedules_reviewer_idx
  ON app.document_review_schedules (tenant_id, reviewer_membership_id);
--> statement-breakpoint

CREATE TABLE app.document_review_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  version_id uuid,
  action text NOT NULL CHECK (action IN ('review_completed', 'schedule_updated', 'reviewer_assigned', 'escalated', 'expired_marked')),
  outcome text CHECK (outcome IS NULL OR outcome IN ('confirmed_current', 'revision_initiated', 'marked_for_retirement')),
  actor_membership_id uuid,
  target_membership_id uuid,
  previous_review_date timestamptz,
  next_review_date timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT doc_review_logs_doc_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_review_logs_version_fk FOREIGN KEY (tenant_id, document_id, version_id)
    REFERENCES app.document_versions(tenant_id, document_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_review_logs_actor_fk FOREIGN KEY (tenant_id, actor_membership_id)
    REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_review_logs_target_fk FOREIGN KEY (tenant_id, target_membership_id)
    REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE INDEX doc_review_logs_doc_created_idx
  ON app.document_review_logs (tenant_id, document_id, created_at DESC);
--> statement-breakpoint

CREATE TABLE app.document_reminder_dispatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL,
  version_id uuid,
  schedule_generation integer NOT NULL DEFAULT 1 CHECK (schedule_generation >= 1),
  kind text NOT NULL CHECK (kind IN ('review_upcoming', 'review_overdue', 'review_escalation', 'expiry_upcoming', 'expiry_expired')),
  offset_days integer NOT NULL DEFAULT 0,
  target_date date NOT NULL,
  recipient_membership_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'cancelled', 'skipped')),
  notification_id uuid,
  cancel_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  CONSTRAINT doc_reminder_dispatches_doc_fk FOREIGN KEY (tenant_id, document_id)
    REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_reminder_dispatches_recipient_fk FOREIGN KEY (tenant_id, recipient_membership_id)
    REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT,
  CONSTRAINT doc_reminder_dispatches_notification_fk FOREIGN KEY (tenant_id, notification_id)
    REFERENCES app.notifications(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint

CREATE INDEX doc_reminder_dispatches_doc_idx
  ON app.document_reminder_dispatches (tenant_id, document_id, status);
--> statement-breakpoint

CREATE UNIQUE INDEX document_reminder_active_uq
  ON app.document_reminder_dispatches (
    tenant_id,
    document_id,
    COALESCE(version_id, '00000000-0000-0000-0000-000000000000'::uuid),
    schedule_generation,
    kind,
    offset_days,
    target_date,
    recipient_membership_id
  )
  WHERE status = 'sent';
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS documents_tenant_review_date_idx
  ON app.documents (tenant_id, review_date)
  WHERE review_date IS NOT NULL AND lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded');
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS documents_tenant_expiry_date_idx
  ON app.documents (tenant_id, expiry_date)
  WHERE expiry_date IS NOT NULL AND lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded');
--> statement-breakpoint

ALTER TABLE app.document_review_schedules ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.document_review_schedules FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.document_review_schedules
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.document_review_logs ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.document_review_logs FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.document_review_logs
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

ALTER TABLE app.document_reminder_dispatches ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.document_reminder_dispatches FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.document_reminder_dispatches
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint

REVOKE ALL ON app.document_review_schedules, app.document_review_logs, app.document_reminder_dispatches
  FROM PUBLIC, anon, authenticated, v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app.document_review_schedules, app.document_reminder_dispatches
  TO v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON app.document_review_logs
  TO v1_docstor_app;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.list_tenants_for_review_expiry_sweep(
  p_limit integer DEFAULT 50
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
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
BEGIN
  RETURN QUERY
  SELECT DISTINCT d.tenant_id
  FROM app.documents d
  JOIN app.tenants t ON t.id = d.tenant_id
  WHERE t.status = 'active'
    AND d.lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded')
    AND (d.review_date IS NOT NULL OR d.expiry_date IS NOT NULL)
  LIMIT v_limit;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION app.list_tenants_for_review_expiry_sweep(integer) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION app.list_tenants_for_review_expiry_sweep(integer) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION app.list_tenants_for_review_expiry_sweep(integer) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'v1_docstor_app') THEN
    GRANT EXECUTE ON FUNCTION app.list_tenants_for_review_expiry_sweep(integer) TO v1_docstor_app;
  END IF;
END $$;
