import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { approvalRequests } from './approvals.js';
import { documents } from './documents.js';
import { userProfiles } from './identity.js';
import { tenantMemberships } from './memberships.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const notifications = appSchema.table(
  'notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    recipientMembershipId: uuid('recipient_membership_id').notNull(),
    eventType: text('event_type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    actionUrl: text('action_url').notNull(),
    documentId: uuid('document_id'),
    approvalRequestId: uuid('approval_request_id'),
    isSensitive: boolean('is_sensitive').notNull().default(false),
    dedupeKey: text('dedupe_key').notNull(),
    readAt: timestamp('read_at', { withTimezone: true, mode: 'date' }),
    emailStatus: text('email_status').notNull().default('pending'),
    emailSentAt: timestamp('email_sent_at', { withTimezone: true, mode: 'date' }),
    emailError: text('email_error'),
    pushStatus: text('push_status').notNull().default('pending'),
    pushSentAt: timestamp('push_sent_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('notifications_tenant_id_uq').on(t.tenantId, t.id),
    unique('notifications_tenant_recipient_dedupe_uq').on(
      t.tenantId,
      t.recipientMembershipId,
      t.dedupeKey,
    ),
    index('notifications_recipient_created_idx').on(
      t.tenantId,
      t.recipientMembershipId,
      t.createdAt,
    ),
    foreignKey({
      name: 'notifications_recipient_fk',
      columns: [t.tenantId, t.recipientMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'notifications_document_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'notifications_approval_request_fk',
      columns: [t.tenantId, t.approvalRequestId],
      foreignColumns: [approvalRequests.tenantId, approvalRequests.id],
    }).onDelete('restrict'),
    check('notifications_action_url_chk', sql`${t.actionUrl} LIKE '/%'`),
    check(
      'notifications_event_type_chk',
      sql`${t.eventType} IN ('approval.assigned', 'approval.forwarded', 'approval.reassigned', 'approval.recommended', 'approval.returned', 'approval.rejected', 'approval.approved', 'approval.published', 'approval.withdrawn', 'review.assigned', 'review.reminder', 'review.overdue', 'review.escalated', 'expiry.reminder', 'expiry.expired', 'records.hold_applied', 'records.hold_released', 'records.disposal_queued')`,
    ),
  ],
);

export const notificationPreferences = appSchema.table(
  'notification_preferences',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    membershipId: uuid('membership_id').notNull(),
    inAppEnabled: boolean('in_app_enabled').notNull().default(true),
    emailEnabled: boolean('email_enabled').notNull().default(true),
    pushEnabled: boolean('push_enabled').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({
      name: 'notification_preferences_pk',
      columns: [t.tenantId, t.membershipId],
    }),
    foreignKey({
      name: 'notification_preferences_membership_fk',
      columns: [t.tenantId, t.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
  ],
);

export const pushSubscriptions = appSchema.table(
  'push_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    membershipId: uuid('membership_id').notNull(),
    userProfileId: uuid('user_profile_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    unique('push_subscriptions_tenant_member_endpoint_uq').on(
      t.tenantId,
      t.membershipId,
      t.endpoint,
    ),
    foreignKey({
      name: 'push_subscriptions_membership_fk',
      columns: [t.tenantId, t.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    check('push_subscriptions_endpoint_https_chk', sql`${t.endpoint} LIKE 'https://%'`),
  ],
);
