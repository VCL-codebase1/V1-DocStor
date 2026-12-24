import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { userProfiles } from './identity.js';
import { companies, departments } from './organisation.js';
import { roles } from './rbac.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const invitations = appSchema.table(
  'invitations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    emailNormalized: text('email_normalized').notNull(),
    invitedDisplayName: text('invited_display_name'),
    membershipType: text('membership_type').notNull().default('employee'),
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
    unique('invitations_tenant_id_id_uq').on(t.tenantId, t.id),
    uniqueIndex('invitations_token_hash_uq').on(t.tokenHash),
    index('invitations_tenant_email_idx').on(t.tenantId, t.emailNormalized),
    check(
      'invitations_email_normalized_chk',
      sql`${t.emailNormalized} = lower(btrim(${t.emailNormalized})) AND length(${t.emailNormalized}) > 3`,
    ),
    check(
      'invitations_membership_type_chk',
      sql`${t.membershipType} IN ('employee', 'contractor', 'external_auditor', 'partner', 'service')`,
    ),
    check(
      'invitations_status_chk',
      sql`${t.status} IN ('pending', 'accepted', 'expired', 'revoked')`,
    ),
    check(
      'invitations_delivery_chk',
      sql`${t.deliveryStatus} IN ('pending', 'sent', 'failed', 'not_configured', 'reconciled_existing_user')`,
    ),
    check('invitations_expiry_after_create_chk', sql`${t.expiresAt} > ${t.createdAt}`),
  ],
);

export const invitationCompanyAssignments = appSchema.table(
  'invitation_company_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    invitationId: uuid('invitation_id').notNull(),
    companyId: uuid('company_id'),
    departmentId: uuid('department_id'),
    jobTitle: text('job_title'),
    isPrimary: boolean('is_primary').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: 'invitation_company_assignments_dept_tenant_fk',
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('restrict'),
    uniqueIndex('inv_group_assignment_uq')
      .on(t.tenantId, t.invitationId, t.departmentId)
      .where(sql`${t.companyId} IS NULL`),
    check(
      'inv_group_assignment_chk',
      sql`${t.companyId} IS NOT NULL OR (${t.departmentId} IS NOT NULL AND NOT ${t.isPrimary} AND ${t.jobTitle} IS NULL)`,
    ),
    uniqueIndex('invitation_company_assignments_uq').on(
      t.tenantId,
      t.invitationId,
      t.companyId,
      sql`COALESCE(${t.departmentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    foreignKey({
      name: 'inv_company_assignments_invitation_fk',
      columns: [t.tenantId, t.invitationId],
      foreignColumns: [invitations.tenantId, invitations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'inv_company_assignments_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'inv_company_assignments_department_fk',
      columns: [t.tenantId, t.companyId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.companyId, departments.id],
    }).onDelete('restrict'),
  ],
);

export const invitationRoleAssignments = appSchema.table(
  'invitation_role_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    invitationId: uuid('invitation_id').notNull(),
    roleId: uuid('role_id').notNull(),
    scopeType: text('scope_type').notNull(),
    companyId: uuid('company_id'),
    departmentId: uuid('department_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: 'invitation_role_assignments_dept_tenant_fk',
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('restrict'),
    uniqueIndex('invitation_role_assignments_uq').on(
      t.tenantId,
      t.invitationId,
      t.roleId,
      t.scopeType,
      sql`COALESCE(${t.companyId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      sql`COALESCE(${t.departmentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
    ),
    foreignKey({
      name: 'inv_role_assignments_invitation_fk',
      columns: [t.tenantId, t.invitationId],
      foreignColumns: [invitations.tenantId, invitations.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'inv_role_assignments_role_fk',
      columns: [t.tenantId, t.roleId],
      foreignColumns: [roles.tenantId, roles.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'inv_role_assignments_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'inv_role_assignments_department_fk',
      columns: [t.tenantId, t.companyId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.companyId, departments.id],
    }).onDelete('restrict'),
    check(
      'inv_role_assignments_scope_type_chk',
      sql`${t.scopeType} IN ('tenant', 'company', 'department')`,
    ),
    check(
      'inv_role_assignments_valid_scope_chk',
      sql`(
        (${t.scopeType} = 'tenant' AND ${t.companyId} IS NULL AND ${t.departmentId} IS NULL) OR
        (${t.scopeType} = 'company' AND ${t.companyId} IS NOT NULL AND ${t.departmentId} IS NULL) OR
        (${t.scopeType} = 'department' AND ${t.departmentId} IS NOT NULL)
      )`,
    ),
  ],
);
