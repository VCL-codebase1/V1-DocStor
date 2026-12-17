import { sql } from 'drizzle-orm';
import { check, index, jsonb, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { userProfiles } from './identity.js';
import { auditSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const auditEvents = auditSchema.table(
  'events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'restrict' }),
    actorUserId: uuid('actor_user_id').references(() => userProfiles.id, { onDelete: 'restrict' }),
    actorType: text('actor_type').notNull().default('user'),
    eventType: text('event_type').notNull(),
    targetEntityType: text('target_entity_type').notNull(),
    targetEntityId: text('target_entity_id'),
    outcome: text('outcome').notNull().default('success'),
    correlationId: text('correlation_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    beforeState: jsonb('before_state').$type<Record<string, unknown> | null>(),
    afterState: jsonb('after_state').$type<Record<string, unknown> | null>(),
    occurredAt: timestamp('occurred_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    index('audit_events_tenant_occurred_idx').on(t.tenantId, t.occurredAt),
    index('audit_events_actor_occurred_idx').on(t.actorUserId, t.occurredAt),
    index('audit_events_target_idx').on(t.targetEntityType, t.targetEntityId),
    check(
      'audit_events_actor_type_chk',
      sql`${t.actorType} IN ('user', 'platform_admin', 'system')`,
    ),
    check('audit_events_outcome_chk', sql`${t.outcome} IN ('success', 'denied', 'failure')`),
  ],
);
