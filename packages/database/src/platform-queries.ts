import { sql } from 'drizzle-orm';
import type { DatabaseClient } from './client.js';
import { DEFAULT_ROLE_TEMPLATES } from './permissions-catalogue.js';

export async function dbInvitationEmailAvailable(
  db: DatabaseClient,
  email: string,
): Promise<boolean> {
  const result = await db.execute(
    sql`SELECT app.invitation_email_available(${email}::text) AS available`,
  );
  return result.rows[0]?.available === true;
}

export interface DbPlatformOverviewRow {
  bootstrap_completed: boolean;
  tenant_count: string;
  active_tenants: string;
  suspended_tenants: string;
  active_platform_admins: string;
  pending_invitations: string;
  total_allocated_bytes: string;
  total_used_bytes: string;
  lifecycle_breakdown: Array<{ status: string; count: number }>;
}

export interface DbPlatformTenantRow {
  id: string;
  display_name: string;
  legal_name: string;
  slug: string;
  tenant_type: string;
  status: string;
  country_code: string;
  timezone: string;
  locale: string;
  allocated_quota_bytes: string;
  used_bytes: string;
  active_member_count: string;
  pending_admin_invitations: string;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbPlatformTenantDetailRow extends Omit<DbPlatformTenantRow, 'total_count'> {
  session_timeout_minutes: number;
  mfa_required: boolean;
  default_review_cycle_days: number;
  branding_config: Record<string, unknown>;
}

export interface DbPlatformAdminRow {
  assignment_id: string;
  user_profile_id: string;
  auth_user_id: string;
  display_name: string;
  account_status: string;
  platform_role: string;
  assignment_status: string;
  granted_at: Date | string;
  last_login_at: Date | string | null;
  revoked_at: Date | string | null;
  revocation_reason: string | null;
  total_count?: string;
}

export interface DbPlatformInvitationRow {
  id: string;
  scope: 'platform' | 'tenant';
  tenant_id: string | null;
  tenant_name: string | null;
  email_normalized: string;
  invited_display_name: string | null;
  intended_role: string;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  delivery_status: 'pending' | 'sent' | 'failed' | 'not_configured' | 'reconciled_existing_user';
  delivery_error: string | null;
  delivery_attempts: number;
  invited_by_display_name: string;
  expires_at: Date | string;
  accepted_at: Date | string | null;
  revoked_at: Date | string | null;
  created_at: Date | string;
  total_count: string;
}

export interface DbResendInvitationRow {
  scope: 'platform' | 'tenant';
  tenant_id: string | null;
  tenant_name: string | null;
  email_normalized: string;
  invited_display_name: string | null;
  intended_role: string;
  invitation_message: string | null;
}

export interface DbPlatformAuditRow {
  id: string;
  tenant_id: string | null;
  tenant_name: string | null;
  actor_user_id: string | null;
  actor_display_name: string | null;
  actor_type: 'user' | 'platform_admin' | 'system';
  event_type: string;
  target_entity_type: string;
  target_entity_id: string | null;
  outcome: 'success' | 'denied' | 'failure';
  correlation_id: string | null;
  metadata: Record<string, unknown>;
  occurred_at: Date | string;
  total_count: string;
}

export interface DbPlatformSettingsRow {
  default_tenant_quota_gb: number;
  invitation_expiry_hours: number;
  privileged_idle_timeout_minutes: number;
  privileged_max_session_hours: number;
  step_up_max_age_minutes: number;
  updated_at: Date | string;
}

export async function dbPlatformGetOverview(
  db: DatabaseClient,
  actorUserId: string,
): Promise<DbPlatformOverviewRow> {
  const result = await db.execute(
    sql`SELECT * FROM app.platform_get_overview(${actorUserId}::uuid)`,
  );
  return result.rows[0] as unknown as DbPlatformOverviewRow;
}

export async function dbPlatformListTenants(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    search?: string;
    status?: string;
    limit: number;
    offset: number;
  },
): Promise<DbPlatformTenantRow[]> {
  const result = await db.execute(sql`
    SELECT * FROM app.platform_list_tenants(
      ${params.actorUserId}::uuid,
      ${params.search ?? null}::text,
      ${params.status ?? null}::text,
      ${params.limit}::integer,
      ${params.offset}::integer
    )
  `);
  return result.rows as unknown as DbPlatformTenantRow[];
}

export async function dbPlatformGetTenant(
  db: DatabaseClient,
  actorUserId: string,
  tenantId: string,
): Promise<DbPlatformTenantDetailRow | null> {
  const result = await db.execute(
    sql`SELECT * FROM app.platform_get_tenant(${actorUserId}::uuid, ${tenantId}::uuid)`,
  );
  return (result.rows[0] as unknown as DbPlatformTenantDetailRow | undefined) ?? null;
}

export async function dbPlatformCreateTenant(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    displayName: string;
    legalName: string;
    slug: string;
    tenantType: string;
    countryCode: string;
    timezone: string;
    locale: string;
    allocatedQuotaBytes: string;
    mfaRequired: boolean;
    sessionTimeoutMinutes: number;
    defaultReviewCycleDays: number;
    brandingConfig: Record<string, unknown>;
    correlationId?: string;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.platform_create_tenant(
      ${params.actorUserId}::uuid,
      ${params.displayName}::text,
      ${params.legalName}::text,
      ${params.slug}::text,
      ${params.tenantType}::text,
      ${params.countryCode}::text,
      ${params.timezone}::text,
      ${params.locale}::text,
      ${params.allocatedQuotaBytes}::bigint,
      ${params.mfaRequired}::boolean,
      ${params.sessionTimeoutMinutes}::integer,
      ${params.defaultReviewCycleDays}::integer,
      ${JSON.stringify(params.brandingConfig)}::jsonb,
      ${JSON.stringify(DEFAULT_ROLE_TEMPLATES)}::jsonb,
      ${params.correlationId ?? null}::text
    ) AS id
  `);
  const createdTenantId = (result.rows[0] as { id: string }).id;
  await db.execute(sql`SELECT app.seed_tenant_document_defaults(${createdTenantId}::uuid)`);
  return createdTenantId;
}

export async function dbPlatformUpdateTenant(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    tenantId: string;
    displayName?: string;
    legalName?: string;
    countryCode?: string;
    timezone?: string;
    locale?: string;
    allocatedQuotaBytes?: string;
    sessionTimeoutMinutes?: number;
    defaultReviewCycleDays?: number;
    correlationId?: string;
  },
): Promise<void> {
  await db.execute(sql`
    SELECT app.platform_update_tenant(
      ${params.actorUserId}::uuid,
      ${params.tenantId}::uuid,
      ${params.displayName ?? null}::text,
      ${params.legalName ?? null}::text,
      ${params.countryCode ?? null}::text,
      ${params.timezone ?? null}::text,
      ${params.locale ?? null}::text,
      ${params.allocatedQuotaBytes ?? null}::bigint,
      ${params.sessionTimeoutMinutes ?? null}::integer,
      ${params.defaultReviewCycleDays ?? null}::integer,
      ${params.correlationId ?? null}::text
    )
  `);
}

export async function dbPlatformTransitionTenantStatus(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    tenantId: string;
    targetStatus: 'active' | 'suspended' | 'archived';
    reason: string;
    correlationId?: string;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.platform_transition_tenant_status(
      ${params.actorUserId}::uuid,
      ${params.tenantId}::uuid,
      ${params.targetStatus}::text,
      ${params.reason}::text,
      ${params.correlationId ?? null}::text
    ) AS status
  `);
  return (result.rows[0] as { status: string }).status;
}

export async function dbPlatformListAdministrators(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    search?: string;
    status?: string;
    limit: number;
    offset: number;
  },
): Promise<DbPlatformAdminRow[]> {
  const result = await db.execute(sql`
    SELECT * FROM app.platform_list_administrators(
      ${params.actorUserId}::uuid,
      ${params.search ?? null}::text,
      ${params.status ?? null}::text,
      ${params.limit}::integer,
      ${params.offset}::integer
    )
  `);
  return result.rows as unknown as DbPlatformAdminRow[];
}

export async function dbPlatformGetAdministrator(
  db: DatabaseClient,
  actorUserId: string,
  assignmentId: string,
): Promise<DbPlatformAdminRow | null> {
  const result = await db.execute(
    sql`SELECT * FROM app.platform_get_administrator(${actorUserId}::uuid, ${assignmentId}::uuid)`,
  );
  return (result.rows[0] as unknown as DbPlatformAdminRow | undefined) ?? null;
}

export async function dbPlatformTransitionAdminAssignment(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    assignmentId: string;
    action: 'suspend' | 'reactivate' | 'revoke';
    reason: string;
    correlationId?: string;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.platform_transition_admin_assignment(
      ${params.actorUserId}::uuid,
      ${params.assignmentId}::uuid,
      ${params.action}::text,
      ${params.reason}::text,
      ${params.correlationId ?? null}::text
    ) AS status
  `);
  return (result.rows[0] as { status: string }).status;
}

export async function dbPlatformCreateAdminInvitation(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    emailNormalized: string;
    displayName: string;
    firstName?: string;
    lastName?: string;
    tokenHash: string;
    message?: string;
    expiresAt: Date;
    correlationId?: string;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.platform_create_admin_invitation(
      ${params.actorUserId}::uuid,
      ${params.emailNormalized}::text,
      ${params.displayName}::text,
      ${params.firstName ?? null}::text,
      ${params.lastName ?? null}::text,
      ${params.tokenHash}::text,
      ${params.message ?? null}::text,
      ${params.expiresAt.toISOString()}::timestamptz,
      ${params.correlationId ?? null}::text
    ) AS id
  `);
  return (result.rows[0] as { id: string }).id;
}

export async function dbPlatformCreateTenantAdminInvitation(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    tenantId: string;
    emailNormalized: string;
    displayName: string;
    tokenHash: string;
    message?: string;
    expiresAt: Date;
    correlationId?: string;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.platform_create_tenant_admin_invitation(
      ${params.actorUserId}::uuid,
      ${params.tenantId}::uuid,
      ${params.emailNormalized}::text,
      ${params.displayName}::text,
      ${params.tokenHash}::text,
      ${params.message ?? null}::text,
      ${params.expiresAt.toISOString()}::timestamptz,
      ${params.correlationId ?? null}::text
    ) AS id
  `);
  return (result.rows[0] as { id: string }).id;
}

export async function dbPlatformUpdateInvitationDelivery(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    scope: 'platform' | 'tenant';
    invitationId: string;
    deliveryStatus: 'pending' | 'sent' | 'failed' | 'not_configured' | 'reconciled_existing_user';
    providerRef?: string;
    deliveryError?: string;
    correlationId?: string;
  },
): Promise<void> {
  await db.execute(sql`
    SELECT app.platform_update_invitation_delivery(
      ${params.actorUserId}::uuid,
      ${params.scope}::text,
      ${params.invitationId}::uuid,
      ${params.deliveryStatus}::text,
      ${params.providerRef ?? null}::text,
      ${params.deliveryError ?? null}::text,
      ${params.correlationId ?? null}::text
    )
  `);
}

export async function dbPlatformListInvitations(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    scope?: 'platform' | 'tenant';
    status?: string;
    tenantId?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbPlatformInvitationRow[]> {
  const result = await db.execute(sql`
    SELECT * FROM app.platform_list_invitations(
      ${params.actorUserId}::uuid,
      ${params.scope ?? null}::text,
      ${params.status ?? null}::text,
      ${params.tenantId ?? null}::uuid,
      ${params.search ?? null}::text,
      ${params.limit}::integer,
      ${params.offset}::integer
    )
  `);
  return result.rows as unknown as DbPlatformInvitationRow[];
}

export async function dbPlatformPrepareResendInvitation(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    invitationId: string;
    newTokenHash: string;
    newExpiresAt: Date;
    correlationId?: string;
  },
): Promise<DbResendInvitationRow | null> {
  const result = await db.execute(sql`
    SELECT * FROM app.platform_prepare_resend_invitation(
      ${params.actorUserId}::uuid,
      ${params.invitationId}::uuid,
      ${params.newTokenHash}::text,
      ${params.newExpiresAt.toISOString()}::timestamptz,
      ${params.correlationId ?? null}::text
    )
  `);
  return (result.rows[0] as unknown as DbResendInvitationRow | undefined) ?? null;
}

export async function dbPlatformRevokeInvitation(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    invitationId: string;
    reason: string;
    correlationId?: string;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.platform_revoke_invitation(
      ${params.actorUserId}::uuid,
      ${params.invitationId}::uuid,
      ${params.reason}::text,
      ${params.correlationId ?? null}::text
    ) AS scope
  `);
  return (result.rows[0] as { scope: string }).scope;
}

export async function dbAcceptPlatformInvitation(
  db: DatabaseClient,
  params: {
    authUserId: string;
    emailNormalized: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
    invitationId?: string;
  },
): Promise<{ user_profile_id: string; assignment_id: string; invitation_id: string } | null> {
  const result = await db.execute(sql`
    SELECT * FROM app.accept_platform_invitation(
      ${params.authUserId}::uuid,
      ${params.emailNormalized}::text,
      ${params.displayName ?? null}::text,
      ${params.firstName ?? null}::text,
      ${params.lastName ?? null}::text,
      ${params.invitationId ?? null}::uuid
    )
  `);
  return (
    (result.rows[0] as
      { user_profile_id: string; assignment_id: string; invitation_id: string } | undefined) ?? null
  );
}

export async function dbPlatformListAuditEvents(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    eventType?: string;
    outcome?: string;
    tenantId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbPlatformAuditRow[]> {
  const result = await db.execute(sql`
    SELECT * FROM app.platform_list_audit_events(
      ${params.actorUserId}::uuid,
      ${params.eventType ?? null}::text,
      ${params.outcome ?? null}::text,
      ${params.tenantId ?? null}::uuid,
      ${params.fromDate ?? null}::timestamptz,
      ${params.toDate ?? null}::timestamptz,
      ${params.search ?? null}::text,
      ${params.limit}::integer,
      ${params.offset}::integer
    )
  `);
  return result.rows as unknown as DbPlatformAuditRow[];
}

export async function dbPlatformGetSettings(
  db: DatabaseClient,
  actorUserId: string,
): Promise<DbPlatformSettingsRow | null> {
  const result = await db.execute(
    sql`SELECT * FROM app.platform_get_settings(${actorUserId}::uuid)`,
  );
  return (result.rows[0] as unknown as DbPlatformSettingsRow | undefined) ?? null;
}

export async function dbPlatformUpdateSettings(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    defaultTenantQuotaGb?: number;
    invitationExpiryHours?: number;
    privilegedIdleTimeoutMinutes?: number;
    privilegedMaxSessionHours?: number;
    stepUpMaxAgeMinutes?: number;
    correlationId?: string;
  },
): Promise<void> {
  await db.execute(sql`
    SELECT app.platform_update_settings(
      ${params.actorUserId}::uuid,
      ${params.defaultTenantQuotaGb ?? null}::integer,
      ${params.invitationExpiryHours ?? null}::integer,
      ${params.privilegedIdleTimeoutMinutes ?? null}::integer,
      ${params.privilegedMaxSessionHours ?? null}::integer,
      ${params.stepUpMaxAgeMinutes ?? null}::integer,
      ${params.correlationId ?? null}::text
    )
  `);
}
