import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { appSchema } from './schemas.js';

export const TENANT_TYPES = [
  'enterprise',
  'subsidiary_group',
  'single_entity',
  'trial',
  'internal_sandbox',
] as const;

export const TENANT_STATUSES = [
  'provisioning',
  'active',
  'suspended',
  'read_only',
  'archived',
] as const;

export const tenants = appSchema.table(
  'tenants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    displayName: text('display_name').notNull(),
    legalName: text('legal_name').notNull(),
    slug: text('slug').notNull(),
    tenantType: text('tenant_type').notNull().default('enterprise'),
    status: text('status').notNull().default('provisioning'),
    countryCode: text('country_code').notNull(),
    timezone: text('timezone').notNull().default('UTC'),
    locale: text('locale').notNull().default('en-GB'),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('tenants_slug_uq').on(t.slug),
    index('tenants_status_idx').on(t.status),
    check('tenants_slug_format_chk', sql`${t.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`),
    check(
      'tenants_type_chk',
      sql`${t.tenantType} IN ('enterprise', 'subsidiary_group', 'single_entity', 'trial', 'internal_sandbox')`,
    ),
    check(
      'tenants_status_chk',
      sql`${t.status} IN ('provisioning', 'active', 'suspended', 'read_only', 'archived')`,
    ),
    check('tenants_country_code_chk', sql`char_length(${t.countryCode}) = 2`),
    check('tenants_version_chk', sql`${t.version} >= 1`),
  ],
);

export const tenantSettings = appSchema.table(
  'tenant_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    brandingConfig: jsonb('branding_config').$type<Record<string, unknown>>().notNull().default({}),
    sessionTimeoutMinutes: integer('session_timeout_minutes').notNull().default(480),
    mfaRequired: boolean('mfa_required').notNull().default(true),
    allowCompanyBrandingOverride: boolean('allow_company_branding_override')
      .notNull()
      .default(false),
    allowCompanyReviewOverride: boolean('allow_company_review_override').notNull().default(true),
    defaultReviewCycleDays: integer('default_review_cycle_days').notNull().default(365),
    invitationExpiryHours: integer('invitation_expiry_hours').notNull().default(72),
    settingsReviewedAt: timestamp('settings_reviewed_at', { withTimezone: true, mode: 'date' }),
    notificationPreferences: jsonb('notification_preferences')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('tenant_settings_tenant_uq').on(t.tenantId),
    check(
      'tenant_settings_session_timeout_chk',
      sql`${t.sessionTimeoutMinutes} BETWEEN 15 AND 1440`,
    ),
    check('tenant_settings_review_cycle_chk', sql`${t.defaultReviewCycleDays} > 0`),
    check(
      'tenant_settings_invitation_expiry_chk',
      sql`${t.invitationExpiryHours} BETWEEN 1 AND 336`,
    ),
    check('tenant_settings_version_chk', sql`${t.version} >= 1`),
  ],
);

export const tenantStorageUsage = appSchema.table(
  'tenant_storage_usage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    allocatedQuotaBytes: bigint('allocated_quota_bytes', { mode: 'bigint' }).notNull(),
    usedBytes: bigint('used_bytes', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    reservedBytes: bigint('reserved_bytes', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    lastReconciledAt: timestamp('last_reconciled_at', { withTimezone: true, mode: 'date' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('tenant_storage_usage_tenant_uq').on(t.tenantId),
    check('tenant_storage_allocated_nonneg_chk', sql`${t.allocatedQuotaBytes} >= 0`),
    check('tenant_storage_used_nonneg_chk', sql`${t.usedBytes} >= 0`),
    check('tenant_storage_reserved_nonneg_chk', sql`${t.reservedBytes} >= 0`),
    check('tenant_storage_version_chk', sql`${t.version} >= 1`),
  ],
);
