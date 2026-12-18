import { sql } from 'drizzle-orm';
import { check, index, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { appSchema } from './schemas.js';

export const userProfiles = appSchema.table(
  'user_profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authUserId: uuid('auth_user_id').notNull(),
    displayName: text('display_name').notNull(),
    firstName: text('first_name'),
    lastName: text('last_name'),
    avatarReference: text('avatar_reference'),
    locale: text('locale').notNull().default('en-GB'),
    timezone: text('timezone').notNull().default('UTC'),
    status: text('status').notNull().default('pending_activation'),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('user_profiles_auth_user_uq').on(t.authUserId),
    index('user_profiles_status_idx').on(t.status),
    check(
      'user_profiles_status_chk',
      sql`${t.status} IN ('pending_activation', 'active', 'suspended', 'deactivated')`,
    ),
  ],
);

export const platformAdminAssignments = appSchema.table(
  'platform_admin_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userProfileId: uuid('user_profile_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    platformRole: text('platform_role').notNull(),
    status: text('status').notNull().default('active'),
    grantedByUserId: uuid('granted_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    grantedAt: timestamp('granted_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    revocationReason: text('revocation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('platform_admin_active_role_uq')
      .on(t.userProfileId, t.platformRole)
      .where(sql`${t.status} = 'active'`),
    index('platform_admin_user_idx').on(t.userProfileId),
    check(
      'platform_admin_role_chk',
      sql`${t.platformRole} IN ('platform_super_admin', 'platform_support_admin', 'platform_security_auditor')`,
    ),
    check(
      'platform_admin_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'revoked', 'expired')`,
    ),
  ],
);
