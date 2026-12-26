import { sql } from 'drizzle-orm';
import {
  bigint,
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
import { documentCategories, documents } from './documents.js';
import { userProfiles } from './identity.js';
import { companies } from './organisation.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const retentionPolicies = appSchema.table(
  'retention_policies',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description'),
    companyId: uuid('company_id'),
    categoryId: uuid('category_id'),
    retentionYears: integer('retention_years').notNull().default(7),
    retentionMonths: integer('retention_months').notNull().default(0),
    triggerEvent: text('trigger_event').notNull().default('archived'),
    dispositionAction: text('disposition_action').notNull().default('review_before_disposal'),
    status: text('status').notNull().default('active'),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    updatedByUserId: uuid('updated_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    unique('retention_policies_tenant_id_uq').on(t.tenantId, t.id),
    index('retention_policies_lookup_idx').on(t.tenantId, t.status, t.companyId, t.categoryId),
    foreignKey({
      name: 'retention_policies_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'retention_policies_category_fk',
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [documentCategories.tenantId, documentCategories.id],
    }).onDelete('restrict'),
    check('retention_policies_years_chk', sql`${t.retentionYears} BETWEEN 0 AND 100`),
    check('retention_policies_months_chk', sql`${t.retentionMonths} BETWEEN 0 AND 11`),
    check(
      'retention_policies_trigger_chk',
      sql`${t.triggerEvent} IN ('created', 'effective', 'expired', 'archived')`,
    ),
    check(
      'retention_policies_action_chk',
      sql`${t.dispositionAction} IN ('review_before_disposal', 'permanent_archive')`,
    ),
    check('retention_policies_status_chk', sql`${t.status} IN ('active', 'archived')`),
  ],
);

export const legalHolds = appSchema.table(
  'legal_holds',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    referenceCode: text('reference_code').notNull(),
    reason: text('reason').notNull(),
    scopeType: text('scope_type').notNull(),
    companyId: uuid('company_id'),
    documentId: uuid('document_id'),
    status: text('status').notNull().default('active'),
    placedByUserId: uuid('placed_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    placedAt: timestamp('placed_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    releasedByUserId: uuid('released_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    releasedAt: timestamp('released_at', { withTimezone: true, mode: 'date' }),
    releaseReason: text('release_reason'),
  },
  (t) => [
    unique('legal_holds_tenant_ref_uq').on(t.tenantId, t.referenceCode),
    index('legal_holds_active_lookup_idx').on(t.tenantId, t.status, t.scopeType),
    foreignKey({
      name: 'legal_holds_company_fk',
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'legal_holds_document_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    check('legal_holds_scope_chk', sql`${t.scopeType} IN ('tenant', 'company', 'document')`),
    check(
      'legal_holds_scope_refs_chk',
      sql`(${t.scopeType} = 'tenant' AND ${t.companyId} IS NULL AND ${t.documentId} IS NULL) OR (${t.scopeType} = 'company' AND ${t.companyId} IS NOT NULL AND ${t.documentId} IS NULL) OR (${t.scopeType} = 'document' AND ${t.documentId} IS NOT NULL)`,
    ),
    check('legal_holds_status_chk', sql`${t.status} IN ('active', 'released')`),
  ],
);

export const disposalCertificates = appSchema.table(
  'disposal_certificates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    certificateNumber: text('certificate_number').notNull(),
    documentId: uuid('document_id').notNull(),
    documentReference: text('document_reference').notNull(),
    documentTitle: text('document_title').notNull(),
    companyId: uuid('company_id'),
    policyId: uuid('policy_id'),
    policyName: text('policy_name'),
    disposedByUserId: uuid('disposed_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    disposalReason: text('disposal_reason').notNull(),
    filesDeletedCount: integer('files_deleted_count').notNull().default(0),
    bytesFreed: bigint('bytes_freed', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    fileChecksums: jsonb('file_checksums')
      .$type<
        Array<{
          fileId: string;
          originalFilename: string;
          sha256Checksum: string | null;
          sizeBytes: number;
        }>
      >()
      .notNull()
      .default([]),
    disposedAt: timestamp('disposed_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    uniqueIndex('disposal_certs_tenant_number_uq').on(t.tenantId, t.certificateNumber),
    uniqueIndex('disposal_certs_tenant_doc_uq').on(t.tenantId, t.documentId),
    foreignKey({
      name: 'disposal_certs_document_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'disposal_certs_policy_fk',
      columns: [t.tenantId, t.policyId],
      foreignColumns: [retentionPolicies.tenantId, retentionPolicies.id],
    }).onDelete('restrict'),
    check('disposal_certs_files_nonneg_chk', sql`${t.filesDeletedCount} >= 0`),
    check('disposal_certs_bytes_nonneg_chk', sql`${t.bytesFreed} >= 0`),
  ],
);
