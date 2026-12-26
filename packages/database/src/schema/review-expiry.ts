import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { documents, documentVersions } from './documents.js';
import { userProfiles } from './identity.js';
import { tenantMemberships } from './memberships.js';
import { notifications } from './notifications.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const documentReviewSchedules = appSchema.table(
  'document_review_schedules',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    reviewerMembershipId: uuid('reviewer_membership_id'),
    escalationMembershipId: uuid('escalation_membership_id'),
    reviewCycleDays: integer('review_cycle_days'),
    reminderDaysBefore: integer('reminder_days_before')
      .array()
      .notNull()
      .default(sql`ARRAY[30, 14, 7, 1]::integer[]`),
    escalationGraceDays: integer('escalation_grace_days').notNull().default(7),
    remindersEnabled: boolean('reminders_enabled').notNull().default(true),
    scheduleGeneration: integer('schedule_generation').notNull().default(1),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true, mode: 'date' }),
    lastReviewedByMembershipId: uuid('last_reviewed_by_membership_id'),
    lastReviewOutcome: text('last_review_outcome'),
    lastReviewNotes: text('last_review_notes'),
    lastEscalatedAt: timestamp('last_escalated_at', { withTimezone: true, mode: 'date' }),
    updatedByUserId: uuid('updated_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('doc_review_schedules_tenant_doc_uq').on(t.tenantId, t.documentId),
    index('doc_review_schedules_reviewer_idx').on(t.tenantId, t.reviewerMembershipId),
    foreignKey({
      name: 'doc_review_schedules_doc_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_review_schedules_reviewer_fk',
      columns: [t.tenantId, t.reviewerMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_review_schedules_escalation_fk',
      columns: [t.tenantId, t.escalationMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_review_schedules_last_reviewer_fk',
      columns: [t.tenantId, t.lastReviewedByMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    check(
      'doc_review_schedules_cycle_chk',
      sql`${t.reviewCycleDays} IS NULL OR ${t.reviewCycleDays} BETWEEN 1 AND 3650`,
    ),
    check('doc_review_schedules_grace_chk', sql`${t.escalationGraceDays} BETWEEN 0 AND 365`),
    check('doc_review_schedules_generation_chk', sql`${t.scheduleGeneration} >= 1`),
    check(
      'doc_review_schedules_outcome_chk',
      sql`${t.lastReviewOutcome} IS NULL OR ${t.lastReviewOutcome} IN ('confirmed_current', 'revision_initiated', 'marked_for_retirement')`,
    ),
  ],
);

export const documentReviewLogs = appSchema.table(
  'document_review_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id'),
    action: text('action').notNull(),
    outcome: text('outcome'),
    actorMembershipId: uuid('actor_membership_id'),
    targetMembershipId: uuid('target_membership_id'),
    previousReviewDate: timestamp('previous_review_date', { withTimezone: true, mode: 'date' }),
    nextReviewDate: timestamp('next_review_date', { withTimezone: true, mode: 'date' }),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('doc_review_logs_doc_created_idx').on(t.tenantId, t.documentId, t.createdAt),
    foreignKey({
      name: 'doc_review_logs_doc_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_review_logs_version_fk',
      columns: [t.tenantId, t.documentId, t.versionId],
      foreignColumns: [documentVersions.tenantId, documentVersions.documentId, documentVersions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_review_logs_actor_fk',
      columns: [t.tenantId, t.actorMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_review_logs_target_fk',
      columns: [t.tenantId, t.targetMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    check(
      'doc_review_logs_action_chk',
      sql`${t.action} IN ('review_completed', 'schedule_updated', 'reviewer_assigned', 'escalated', 'expired_marked')`,
    ),
    check(
      'doc_review_logs_outcome_chk',
      sql`${t.outcome} IS NULL OR ${t.outcome} IN ('confirmed_current', 'revision_initiated', 'marked_for_retirement')`,
    ),
  ],
);

export const documentReminderDispatches = appSchema.table(
  'document_reminder_dispatches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id'),
    scheduleGeneration: integer('schedule_generation').notNull().default(1),
    kind: text('kind').notNull(),
    offsetDays: integer('offset_days').notNull().default(0),
    targetDate: date('target_date').notNull(),
    recipientMembershipId: uuid('recipient_membership_id').notNull(),
    status: text('status').notNull().default('sent'),
    notificationId: uuid('notification_id'),
    cancelReason: text('cancel_reason'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true, mode: 'date' }),
  },
  (t) => [
    index('doc_reminder_dispatches_doc_idx').on(t.tenantId, t.documentId, t.status),
    uniqueIndex('document_reminder_active_uq')
      .on(
        t.tenantId,
        t.documentId,
        sql`COALESCE(${t.versionId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
        t.scheduleGeneration,
        t.kind,
        t.offsetDays,
        t.targetDate,
        t.recipientMembershipId,
      )
      .where(sql`${t.status} = 'sent'`),
    foreignKey({
      name: 'doc_reminder_dispatches_doc_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_reminder_dispatches_recipient_fk',
      columns: [t.tenantId, t.recipientMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_reminder_dispatches_notification_fk',
      columns: [t.tenantId, t.notificationId],
      foreignColumns: [notifications.tenantId, notifications.id],
    }).onDelete('restrict'),
    check(
      'doc_reminder_dispatches_kind_chk',
      sql`${t.kind} IN ('review_upcoming', 'review_overdue', 'review_escalation', 'expiry_upcoming', 'expiry_expired')`,
    ),
    check(
      'doc_reminder_dispatches_status_chk',
      sql`${t.status} IN ('sent', 'cancelled', 'skipped')`,
    ),
    check('doc_reminder_dispatches_generation_chk', sql`${t.scheduleGeneration} >= 1`),
  ],
);
