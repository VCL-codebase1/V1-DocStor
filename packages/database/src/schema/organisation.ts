import { sql } from 'drizzle-orm';
import {
  check,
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

export const companies = appSchema.table(
  'companies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    parentCompanyId: uuid('parent_company_id'),
    legalName: text('legal_name').notNull(),
    displayName: text('display_name').notNull(),
    companyCode: text('company_code').notNull(),
    description: text('description'),
    registrationReference: text('registration_reference'),
    companyType: text('company_type').notNull().default('operating_company'),
    status: text('status').notNull().default('active'),
    countryCode: text('country_code').notNull(),
    timezone: text('timezone').notNull().default('UTC'),
    brandingConfig: jsonb('branding_config').$type<Record<string, unknown>>().notNull().default({}),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('companies_tenant_id_id_uq').on(t.tenantId, t.id),
    uniqueIndex('companies_tenant_code_uq').on(t.tenantId, t.companyCode),
    index('companies_tenant_parent_idx').on(t.tenantId, t.parentCompanyId),
    foreignKey({
      name: 'companies_parent_same_tenant_fk',
      columns: [t.tenantId, t.parentCompanyId],
      foreignColumns: [t.tenantId, t.id],
    }).onDelete('restrict'),
    check(
      'companies_no_self_parent_chk',
      sql`${t.parentCompanyId} IS NULL OR ${t.parentCompanyId} <> ${t.id}`,
    ),
    check('companies_code_format_chk', sql`${t.companyCode} ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'`),
    check(
      'companies_type_chk',
      sql`${t.companyType} IN ('holding', 'operating_company', 'subsidiary', 'division', 'branch_entity')`,
    ),
    check(
      'companies_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'inactive', 'archived')`,
    ),
    check('companies_country_code_chk', sql`char_length(${t.countryCode}) = 2`),
    check('companies_version_chk', sql`${t.version} >= 1`),
  ],
);

export const companySettings = appSchema.table(
  'company_settings',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    companyId: uuid('company_id').notNull(),
    brandingOverride: jsonb('branding_override')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    reviewCycleDaysOverride: integer('review_cycle_days_override'),
    notificationOverride: jsonb('notification_override')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('company_settings_tenant_company_uq').on(t.tenantId, t.companyId),
    foreignKey({
      name: 'company_settings_company_same_tenant_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    check(
      'company_settings_review_cycle_chk',
      sql`${t.reviewCycleDaysOverride} IS NULL OR ${t.reviewCycleDaysOverride} > 0`,
    ),
    check('company_settings_version_chk', sql`${t.version} >= 1`),
  ],
);

export const departments = appSchema.table(
  'departments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    companyId: uuid('company_id'),
    coverage: text('coverage').$type<'all' | 'selected'>(),
    parentDepartmentId: uuid('parent_department_id'),
    name: text('name').notNull(),
    code: text('code').notNull(),
    description: text('description'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('departments_tenant_id_id_uq').on(t.tenantId, t.id),
    uniqueIndex('departments_group_code_uq')
      .on(t.tenantId, t.code)
      .where(sql`${t.companyId} is null`),
    foreignKey({
      name: 'departments_tenant_fk',
      columns: [t.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'departments_parent_tenant_fk',
      columns: [t.tenantId, t.parentDepartmentId],
      foreignColumns: [t.tenantId, t.id],
    }).onDelete('restrict'),
    check(
      'departments_scope_chk',
      sql`(${t.companyId} IS NOT NULL AND ${t.coverage} IS NULL) OR (${t.companyId} IS NULL AND ${t.coverage} IS NOT NULL AND ${t.coverage} IN ('all','selected'))`,
    ),
    unique('departments_tenant_company_id_uq').on(t.tenantId, t.companyId, t.id),
    uniqueIndex('departments_tenant_company_code_uq').on(t.tenantId, t.companyId, t.code),
    index('departments_tenant_company_parent_idx').on(
      t.tenantId,
      t.companyId,
      t.parentDepartmentId,
    ),
    foreignKey({
      name: 'departments_company_same_tenant_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'departments_parent_same_company_fk',
      columns: [t.tenantId, t.companyId, t.parentDepartmentId],
      foreignColumns: [t.tenantId, t.companyId, t.id],
    }).onDelete('restrict'),
    check(
      'departments_no_self_parent_chk',
      sql`${t.parentDepartmentId} IS NULL OR ${t.parentDepartmentId} <> ${t.id}`,
    ),
    check('departments_code_format_chk', sql`${t.code} ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'`),
    check(
      'departments_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'inactive', 'archived')`,
    ),
  ],
);

export const departmentCoverage = appSchema.table(
  'department_coverage',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    departmentId: uuid('department_id').notNull(),
    companyId: uuid('company_id').notNull(),
  },
  (t) => [
    unique('department_coverage_uq').on(t.tenantId, t.departmentId, t.companyId),
    foreignKey({
      name: 'department_coverage_department_fk',
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'department_coverage_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
  ],
);

export const branches = appSchema.table(
  'branches',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id').notNull(),
    companyId: uuid('company_id').notNull(),
    name: text('name').notNull(),
    code: text('code').notNull(),
    branchType: text('branch_type').notNull().default('regional_office'),
    addressMetadata: jsonb('address_metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    timezone: text('timezone').notNull().default('UTC'),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('branches_tenant_company_id_uq').on(t.tenantId, t.companyId, t.id),
    uniqueIndex('branches_tenant_company_code_uq').on(t.tenantId, t.companyId, t.code),
    foreignKey({
      name: 'branches_company_same_tenant_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    check('branches_code_format_chk', sql`${t.code} ~ '^[A-Z0-9][A-Z0-9_-]{1,31}$'`),
    check(
      'branches_type_chk',
      sql`${t.branchType} IN ('head_office', 'regional_office', 'site', 'warehouse', 'laboratory', 'other')`,
    ),
    check(
      'branches_status_chk',
      sql`${t.status} IN ('active', 'suspended', 'inactive', 'archived')`,
    ),
  ],
);
