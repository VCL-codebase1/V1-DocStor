import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { userProfiles } from './identity.js';
import { appSchema } from './schemas.js';

export const platformInvitations = appSchema.table(
  'platform_invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    emailNormalized: text('email_normalized').notNull(),
    invitedDisplayName: text('invited_display_name'),
    invitedFirstName: text('invited_first_name'),
    invitedLastName: text('invited_last_name'),
    platformRole: text('platform_role').notNull().default('platform_super_admin'),
    tokenHash: text('token_hash').notNull(),
    providerInvitationRef: text('provider_invitation_ref'),
    status: text('status').notNull().default('pending'),
    deliveryStatus: text('delivery_status').notNull().default('pending'),
    deliveryError: text('delivery_error'),
    deliveryAttempts: integer('delivery_attempts').notNull().default(0),
    lastDeliveryAttemptAt: timestamp('last_delivery_attempt_at', {
      withTimezone: true,
      mode: 'date',
    }),
    invitationMessage: text('invitation_message'),
    invitedByUserId: uuid('invited_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'date' }),
    acceptedByUserId: uuid('accepted_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    revocationReason: text('revocation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('platform_invitations_token_hash_uq').on(t.tokenHash),
    uniqueIndex('platform_invitations_pending_email_uq')
      .on(t.emailNormalized)
      .where(sql`${t.status} = 'pending'`),
    index('platform_invitations_status_idx').on(t.status, t.createdAt),
    check(
      'platform_invitations_email_normalized_chk',
      sql`${t.emailNormalized} = lower(btrim(${t.emailNormalized})) AND length(${t.emailNormalized}) > 3`,
    ),
    check('platform_invitations_role_chk', sql`${t.platformRole} = 'platform_super_admin'`),
    check(
      'platform_invitations_status_chk',
      sql`${t.status} IN ('pending', 'accepted', 'expired', 'revoked')`,
    ),
    check(
      'platform_invitations_delivery_chk',
      sql`${t.deliveryStatus} IN ('pending', 'sent', 'failed', 'not_configured', 'reconciled_existing_user')`,
    ),
    check('platform_invitations_expiry_after_create_chk', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

export const platformSettings = appSchema.table(
  'platform_settings',
  {
    singletonKey: boolean('singleton_key').primaryKey().default(true),
    defaultTenantQuotaGb: integer('default_tenant_quota_gb').notNull().default(50),
    invitationExpiryHours: integer('invitation_expiry_hours').notNull().default(72),
    privilegedIdleTimeoutMinutes: integer('privileged_idle_timeout_minutes').notNull().default(30),
    privilegedMaxSessionHours: integer('privileged_max_session_hours').notNull().default(12),
    stepUpMaxAgeMinutes: integer('step_up_max_age_minutes').notNull().default(15),
    updatedByUserId: uuid('updated_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    check('platform_settings_singleton_chk', sql`${t.singletonKey} = true`),
    check('platform_settings_quota_chk', sql`${t.defaultTenantQuotaGb} BETWEEN 1 AND 100000`),
    check('platform_settings_expiry_chk', sql`${t.invitationExpiryHours} BETWEEN 1 AND 336`),
    check('platform_settings_idle_chk', sql`${t.privilegedIdleTimeoutMinutes} BETWEEN 5 AND 1440`),
    check(
      'platform_settings_max_session_chk',
      sql`${t.privilegedMaxSessionHours} BETWEEN 1 AND 72`,
    ),
    check('platform_settings_step_up_chk', sql`${t.stepUpMaxAgeMinutes} BETWEEN 1 AND 60`),
  ],
);

export const privilegedSessions = appSchema.table(
  'privileged_sessions',
  {
    sessionKey: text('session_key').primaryKey(),
    userProfileId: uuid('user_profile_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    authSessionId: text('auth_session_id').notNull(),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('privileged_sessions_user_last_seen_idx').on(t.userProfileId, t.lastSeenAt),
    check('privileged_sessions_key_len_chk', sql`length(btrim(${t.sessionKey})) BETWEEN 1 AND 255`),
    check(
      'privileged_sessions_auth_id_len_chk',
      sql`length(btrim(${t.authSessionId})) BETWEEN 1 AND 255`,
    ),
    check('privileged_sessions_last_after_first_chk', sql`${t.lastSeenAt} >= ${t.firstSeenAt}`),
  ],
);
