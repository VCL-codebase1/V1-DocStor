import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { userProfiles } from './identity.js';
import { companies, departments } from './organisation.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const tenantMemberships = appSchema.table(
  'tenant_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    userProfileId: uuid('user_profile_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    membershipType: text('membership_type').notNull().default('employee'),
    status: text('status').notNull().default('invited'),
    employeeReference: text('employee_reference'),
    jobTitle: text('job_title'),
    joinedAt: timestamp('joined_at', { withTimezone: true, mode: 'date' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    suspendedAt: timestamp('suspended_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    revocationReason: text('revocation_reason'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('tenant_memberships_tenant_id_id_uq').on(t.tenantId, t.id),
    uniqueIndex('tenant_memberships_tenant_user_uq').on(t.tenantId, t.userProfileId),
    index('tenant_memberships_user_idx').on(t.userProfileId),
    check(
      'tenant_memberships_type_chk',
      sql`${t.membershipType} IN ('employee', 'contractor', 'external_auditor', 'partner', 'service')`,
    ),
    check(
      'tenant_memberships_status_chk',
      sql`${t.status} IN ('invited', 'active', 'suspended', 'revoked', 'expired')`,
    ),
  ],
);

export const companyMemberships = appSchema.table(
  'company_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    tenantMembershipId: uuid('tenant_membership_id').notNull(),
    companyId: uuid('company_id').notNull(),
    jobTitle: text('job_title'),
    isPrimary: boolean('is_primary').notNull().default(false),
    status: text('status').notNull().default('active'),
    assignedAt: timestamp('assigned_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('company_memberships_tenant_company_id_uq').on(t.tenantId, t.companyId, t.id),
    uniqueIndex('company_memberships_member_company_uq').on(
      t.tenantId,
      t.tenantMembershipId,
      t.companyId,
    ),
    uniqueIndex('company_memberships_primary_active_uq')
      .on(t.tenantId, t.tenantMembershipId)
      .where(sql`${t.isPrimary} = true AND ${t.status} = 'active'`),
    foreignKey({
      name: 'company_memberships_tenant_member_fk',
      columns: [t.tenantId, t.tenantMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'company_memberships_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    check(
      'company_memberships_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'revoked', 'expired')`,
    ),
  ],
);

export const departmentMemberships = appSchema.table(
  'department_memberships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    companyId: uuid('company_id'),
    tenantMembershipId: uuid('tenant_membership_id'),
    companyMembershipId: uuid('company_membership_id'),
    departmentId: uuid('department_id').notNull(),
    status: text('status').notNull().default('active'),
    assignedAt: timestamp('assigned_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    foreignKey({
      name: 'department_memberships_dept_tenant_fk',
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('restrict'),
    unique('department_memberships_group_uq').on(t.tenantId, t.tenantMembershipId, t.departmentId),
    foreignKey({
      name: 'department_memberships_tenant_member_fk',
      columns: [t.tenantId, t.tenantMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    check(
      'department_memberships_scope_chk',
      sql`(${t.companyId} IS NULL AND ${t.companyMembershipId} IS NULL AND ${t.tenantMembershipId} IS NOT NULL) OR (${t.companyId} IS NOT NULL AND ${t.companyMembershipId} IS NOT NULL AND ${t.tenantMembershipId} IS NULL)`,
    ),
    uniqueIndex('department_memberships_member_dept_uq').on(
      t.tenantId,
      t.companyId,
      t.companyMembershipId,
      t.departmentId,
    ),
    foreignKey({
      name: 'department_memberships_company_member_fk',
      columns: [t.tenantId, t.companyId, t.companyMembershipId],
      foreignColumns: [
        companyMemberships.tenantId,
        companyMemberships.companyId,
        companyMemberships.id,
      ],
    }).onDelete('restrict'),
    foreignKey({
      name: 'department_memberships_department_fk',
      columns: [t.tenantId, t.companyId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.companyId, departments.id],
    }).onDelete('restrict'),
    check(
      'department_memberships_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'revoked')`,
    ),
  ],
);
