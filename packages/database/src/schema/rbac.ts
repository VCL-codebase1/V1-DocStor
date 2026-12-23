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
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { userProfiles } from './identity.js';
import { tenantMemberships } from './memberships.js';
import { companies, departments } from './organisation.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const permissions = appSchema.table(
  'permissions',
  {
    code: text('code').primaryKey(),
    module: text('module').notNull(),
    description: text('description').notNull(),
    actionGroup: text('action_group').notNull().default('other'),
    isPrivileged: boolean('is_privileged').notNull().default(false),
    isDelegable: boolean('is_delegable').notNull().default(true),
    moduleAvailable: boolean('module_available').notNull().default(true),
    supportedScopes: text('supported_scopes')
      .array()
      .notNull()
      .default(sql`ARRAY['tenant', 'company', 'department']::text[]`),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('permissions_module_idx').on(t.module),
    check('permissions_code_format_chk', sql`${t.code} ~ '^[a-z0-9_]+:[a-z0-9_]+$'`),
    check('permissions_status_chk', sql`${t.status} IN ('active', 'deprecated')`),
  ],
);

export const roles = appSchema.table(
  'roles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    isSystemTemplate: boolean('is_system_template').notNull().default(false),
    allowedScopes: text('allowed_scopes')
      .array()
      .notNull()
      .default(sql`ARRAY['tenant', 'company', 'department']::text[]`),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('roles_tenant_id_id_uq').on(t.tenantId, t.id),
    uniqueIndex('roles_tenant_code_uq').on(t.tenantId, t.code),
    check('roles_code_format_chk', sql`${t.code} ~ '^[a-z0-9][a-z0-9_-]{1,63}$'`),
    check('roles_status_chk', sql`${t.status} IN ('active', 'inactive', 'archived')`),
  ],
);

export const rolePermissions = appSchema.table(
  'role_permissions',
  {
    tenantId: uuid('tenant_id').notNull(),
    roleId: uuid('role_id').notNull(),
    permissionCode: text('permission_code')
      .notNull()
      .references(() => permissions.code, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    primaryKey({
      name: 'role_permissions_pk',
      columns: [t.tenantId, t.roleId, t.permissionCode],
    }),
    foreignKey({
      name: 'role_permissions_role_fk',
      columns: [t.tenantId, t.roleId],
      foreignColumns: [roles.tenantId, roles.id],
    }).onDelete('restrict'),
  ],
);

export const roleAssignments = appSchema.table(
  'role_assignments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    tenantMembershipId: uuid('tenant_membership_id').notNull(),
    roleId: uuid('role_id').notNull(),
    scopeType: text('scope_type').notNull(),
    companyId: uuid('company_id'),
    departmentId: uuid('department_id'),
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
    foreignKey({
      name: 'role_assignments_dept_tenant_fk',
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('restrict'),
    uniqueIndex('role_assignments_active_scope_uq')
      .on(
        t.tenantId,
        t.tenantMembershipId,
        t.roleId,
        t.scopeType,
        sql`COALESCE(${t.companyId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
        sql`COALESCE(${t.departmentId}, '00000000-0000-0000-0000-000000000000'::uuid)`,
      )
      .where(sql`${t.status} = 'active'`),
    index('role_assignments_member_idx').on(t.tenantId, t.tenantMembershipId),
    foreignKey({
      name: 'role_assignments_member_fk',
      columns: [t.tenantId, t.tenantMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'role_assignments_role_fk',
      columns: [t.tenantId, t.roleId],
      foreignColumns: [roles.tenantId, roles.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'role_assignments_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'role_assignments_department_fk',
      columns: [t.tenantId, t.companyId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.companyId, departments.id],
    }).onDelete('restrict'),
    check(
      'role_assignments_scope_type_chk',
      sql`${t.scopeType} IN ('tenant', 'company', 'department')`,
    ),
    check(
      'role_assignments_valid_scope_chk',
      sql`(
        (${t.scopeType} = 'tenant' AND ${t.companyId} IS NULL AND ${t.departmentId} IS NULL) OR
        (${t.scopeType} = 'company' AND ${t.companyId} IS NOT NULL AND ${t.departmentId} IS NULL) OR
        (${t.scopeType} = 'department' AND ${t.departmentId} IS NOT NULL)
      )`,
    ),
    check(
      'role_assignments_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'revoked', 'expired')`,
    ),
  ],
);
