-- Additive migration: In-app notifications, email/push delivery state,
-- notification preferences, and browser Web Push subscriptions (VAPID).

CREATE TABLE app.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  recipient_membership_id uuid NOT NULL,
  event_type text NOT NULL CHECK (event_type IN (
    'approval.assigned',
    'approval.forwarded',
    'approval.reassigned',
    'approval.recommended',
    'approval.returned',
    'approval.rejected',
    'approval.approved',
    'approval.published',
    'approval.withdrawn'
  )),
  title text NOT NULL,
  body text NOT NULL,
  action_url text NOT NULL CHECK (action_url LIKE '/%'),
  document_id uuid,
  approval_request_id uuid,
  is_sensitive boolean NOT NULL DEFAULT false,
  dedupe_key text NOT NULL,
  read_at timestamptz,
  email_status text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending', 'sent', 'skipped', 'failed')),
  email_sent_at timestamptz,
  email_error text,
  push_status text NOT NULL DEFAULT 'pending' CHECK (push_status IN ('pending', 'sent', 'skipped', 'failed')),
  push_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, recipient_membership_id, dedupe_key),
  FOREIGN KEY (tenant_id, recipient_membership_id) REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, document_id) REFERENCES app.documents(tenant_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (tenant_id, approval_request_id) REFERENCES app.approval_requests(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX notifications_recipient_created_idx
  ON app.notifications (tenant_id, recipient_membership_id, created_at DESC);
--> statement-breakpoint
CREATE INDEX notifications_recipient_unread_idx
  ON app.notifications (tenant_id, recipient_membership_id, created_at DESC)
  WHERE read_at IS NULL;
--> statement-breakpoint
CREATE TABLE app.notification_preferences (
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL,
  in_app_enabled boolean NOT NULL DEFAULT true,
  email_enabled boolean NOT NULL DEFAULT true,
  push_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, membership_id),
  FOREIGN KEY (tenant_id, membership_id) REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE app.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES app.tenants(id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL,
  user_profile_id uuid NOT NULL REFERENCES app.user_profiles(id) ON DELETE RESTRICT,
  endpoint text NOT NULL CHECK (endpoint LIKE 'https://%'),
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  UNIQUE (tenant_id, membership_id, endpoint),
  FOREIGN KEY (tenant_id, membership_id) REFERENCES app.tenant_memberships(tenant_id, id) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE INDEX push_subscriptions_member_idx
  ON app.push_subscriptions (tenant_id, membership_id);
--> statement-breakpoint
ALTER TABLE app.notifications ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.notifications FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.notifications
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint
ALTER TABLE app.notification_preferences ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.notification_preferences FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.notification_preferences
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint
ALTER TABLE app.push_subscriptions ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.push_subscriptions FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_only ON app.push_subscriptions
  USING (tenant_id = app.current_tenant_id())
  WITH CHECK (tenant_id = app.current_tenant_id());
--> statement-breakpoint
REVOKE ALL ON app.notifications, app.notification_preferences, app.push_subscriptions FROM PUBLIC, anon, authenticated, v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON app.notifications, app.notification_preferences TO v1_docstor_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON app.push_subscriptions TO v1_docstor_app;
