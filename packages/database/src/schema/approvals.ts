import { sql } from 'drizzle-orm';
import {
  boolean,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';
import { companies, departments } from './organisation.js';
import { tenantMemberships } from './memberships.js';
import { documentCategories, documentVersions } from './documents.js';

const identity = () => ({
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id')
    .notNull()
    .references(() => tenants.id),
});
const scope = () => ({ companyId: uuid('company_id'), categoryId: uuid('category_id') });
const routing = () => ({ mode: text('mode').notNull(), policy: text('policy').notNull() });

export const approvalAuthorities = appSchema.table(
  'approval_authorities',
  {
    ...identity(),
    ...scope(),
    membershipId: uuid('membership_id').notNull(),
    departmentId: uuid('department_id'),
    level: integer('level').notNull(),
    canPublish: boolean('can_publish').notNull(),
    oversight: boolean('oversight').notNull(),
    active: boolean('active').notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.membershipId),
    foreignKey({
      columns: [t.tenantId, t.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [documentCategories.tenantId, documentCategories.id],
    }),
  ],
);

// The partial unique index for active scopes uses NULLS NOT DISTINCT in migration 0014.
export const approvalRules = appSchema.table(
  'approval_rules',
  {
    ...identity(),
    ...scope(),
    mode: text('mode').notNull(),
    policy: text('policy').notNull().default('strict'),
    steps: jsonb('steps').notNull(),
    active: boolean('active').notNull().default(true),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    foreignKey({
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [documentCategories.tenantId, documentCategories.id],
    }),
  ],
);

export const approvalRequests = appSchema.table(
  'approval_requests',
  {
    ...identity(),
    ...routing(),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id').notNull(),
    ruleId: uuid('rule_id'),
    submitterId: uuid('submitter_id').notNull(),
    assigneeId: uuid('assignee_id').notNull(),
    state: text('state').notNull(),
    route: jsonb('route').notNull(),
    positionIndex: integer('position_index').default(0).notNull(),
    turn: integer('turn').default(1).notNull(),
    selfApproval: boolean('self_approval').default(false).notNull(),
    message: text('message').notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }),
    effectiveAt: timestamp('effective_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.id),
    unique().on(t.tenantId, t.documentId, t.versionId),
    uniqueIndex('approval_one_live')
      .on(t.tenantId, t.documentId)
      .where(sql`${t.state} IN ('under_review','pending_approval','approved')`),
    index('approval_due')
      .on(t.effectiveAt, t.tenantId)
      .where(sql`${t.state}='approved'`),
    index('approval_tasks').on(t.tenantId, t.assigneeId, t.state),
    foreignKey({
      columns: [t.tenantId, t.documentId, t.versionId],
      foreignColumns: [documentVersions.tenantId, documentVersions.documentId, documentVersions.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.ruleId],
      foreignColumns: [approvalRules.tenantId, approvalRules.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.submitterId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.assigneeId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
  ],
);

export const approvalEvents = appSchema.table(
  'approval_events',
  {
    ...identity(),
    requestId: uuid('request_id').notNull(),
    turn: integer('turn').notNull(),
    actorId: uuid('actor_id'),
    recipientId: uuid('recipient_id'),
    action: text('action').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .default(sql`clock_timestamp()`)
      .notNull(),
  },
  (t) => [
    unique().on(t.tenantId, t.requestId, t.turn),
    foreignKey({
      columns: [t.tenantId, t.requestId],
      foreignColumns: [approvalRequests.tenantId, approvalRequests.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.actorId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
    foreignKey({
      columns: [t.tenantId, t.recipientId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }),
  ],
);
