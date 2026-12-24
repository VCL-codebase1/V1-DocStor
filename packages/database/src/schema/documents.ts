import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { userProfiles } from './identity.js';
import { tenantMemberships } from './memberships.js';
import { branches, companies, departments } from './organisation.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const documentClassifications = appSchema.table(
  'document_classifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    label: text('label').notNull(),
    securityRank: integer('security_rank').notNull(),
    description: text('description').notNull(),
    defaultAllowed: boolean('default_allowed').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_classifications_tenant_code_uq').on(t.tenantId, t.code),
    uniqueIndex('doc_classifications_tenant_rank_uq').on(t.tenantId, t.securityRank),
    uniqueIndex('doc_classifications_tenant_id_uq').on(t.tenantId, t.id),
    check(
      'doc_classifications_code_chk',
      sql`${t.code} IN ('public', 'internal', 'restricted', 'confidential', 'highly_restricted')`,
    ),
    check('doc_classifications_rank_chk', sql`${t.securityRank} BETWEEN 1 AND 5`),
  ],
);

export const documentCategories = appSchema.table(
  'document_categories',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    defaultDocumentType: text('default_document_type').notNull().default('controlled'),
    isSystemTemplate: boolean('is_system_template').notNull().default(false),
    status: text('status').notNull().default('active'),
    createdByUserId: uuid('created_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_categories_tenant_code_uq').on(t.tenantId, t.code),
    uniqueIndex('doc_categories_tenant_id_uq').on(t.tenantId, t.id),
    check('doc_categories_status_chk', sql`${t.status} IN ('active', 'archived')`),
    check(
      'doc_categories_default_type_chk',
      sql`${t.defaultDocumentType} IN ('controlled', 'general')`,
    ),
  ],
);

export const documentNumberingConfigs = appSchema.table(
  'document_numbering_configs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    patternTemplate: text('pattern_template').notNull().default('{PREFIX}-{CATEGORY}-{SEQUENCE}'),
    tenantPrefix: text('tenant_prefix').notNull().default('DOC'),
    includeDepartmentComponent: boolean('include_department_component').notNull().default(true),
    sequenceLength: integer('sequence_length').notNull().default(4),
    sequenceScope: text('sequence_scope').notNull().default('company_category'),
    allowManualLegacyReference: boolean('allow_manual_legacy_reference').notNull().default(false),
    updatedByUserId: uuid('updated_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_numbering_configs_tenant_uq').on(t.tenantId),
    check('doc_numbering_configs_seq_len_chk', sql`${t.sequenceLength} BETWEEN 3 AND 8`),
    check(
      'doc_numbering_configs_scope_chk',
      sql`${t.sequenceScope} IN ('tenant', 'company', 'company_category')`,
    ),
  ],
);

export const numberingSequences = appSchema.table(
  'numbering_sequences',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    scopeKey: text('scope_key').notNull(),
    lastValue: bigint('last_value', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('numbering_sequences_tenant_scope_uq').on(t.tenantId, t.scopeKey),
    check('numbering_sequences_nonneg_chk', sql`${t.lastValue} >= 0`),
  ],
);

export const documentLibraries = appSchema.table(
  'document_libraries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    ownershipScope: text('ownership_scope').notNull(),
    companyId: uuid('company_id'),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('active'),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_libraries_tenant_id_uq').on(t.tenantId, t.id),
    index('doc_libraries_tenant_company_idx').on(t.tenantId, t.companyId),
    foreignKey({
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
      name: 'doc_libraries_company_fk',
    }).onDelete('restrict'),
    check('doc_libraries_scope_chk', sql`${t.ownershipScope} IN ('tenant', 'company')`),
    check(
      'doc_libraries_scope_company_chk',
      sql`(${t.ownershipScope} = 'tenant' AND ${t.companyId} IS NULL) OR (${t.ownershipScope} = 'company' AND ${t.companyId} IS NOT NULL)`,
    ),
    check('doc_libraries_status_chk', sql`${t.status} IN ('active', 'archived')`),
  ],
);

export const folders = appSchema.table(
  'folders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    libraryId: uuid('library_id').notNull(),
    parentFolderId: uuid('parent_folder_id'),
    name: text('name').notNull(),
    description: text('description'),
    status: text('status').notNull().default('active'),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('folders_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('folders_tenant_lib_id_uq').on(t.tenantId, t.libraryId, t.id),
    index('folders_tenant_lib_parent_idx').on(t.tenantId, t.libraryId, t.parentFolderId),
    foreignKey({
      columns: [t.tenantId, t.libraryId],
      foreignColumns: [documentLibraries.tenantId, documentLibraries.id],
      name: 'folders_library_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.libraryId, t.parentFolderId],
      foreignColumns: [t.tenantId, t.libraryId, t.id],
      name: 'folders_parent_same_library_fk',
    }).onDelete('restrict'),
    check('folders_no_self_parent_chk', sql`${t.parentFolderId} IS DISTINCT FROM ${t.id}`),
    check('folders_status_chk', sql`${t.status} IN ('active', 'archived')`),
  ],
);

export const documents = appSchema.table(
  'documents',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    ownershipScope: text('ownership_scope').notNull(),
    companyId: uuid('company_id'),
    departmentId: uuid('department_id'),
    branchId: uuid('branch_id'),
    libraryId: uuid('library_id').notNull(),
    folderId: uuid('folder_id'),
    categoryId: uuid('category_id').notNull(),
    classificationId: uuid('classification_id').notNull(),
    ownerMembershipId: uuid('owner_membership_id').notNull(),
    reference: text('reference').notNull(),
    isLegacyReference: boolean('is_legacy_reference').notNull().default(false),
    title: text('title').notNull(),
    description: text('description'),
    documentType: text('document_type').notNull().default('controlled'),
    lifecycleStatus: text('lifecycle_status').notNull().default('draft'),
    effectiveVersionId: uuid('effective_version_id'),
    keywords: text('keywords')
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),
    reviewDate: timestamp('review_date', { withTimezone: true, mode: 'date' }),
    expiryDate: timestamp('expiry_date', { withTimezone: true, mode: 'date' }),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    updatedByUserId: uuid('updated_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    version: integer('version').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('documents_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('documents_tenant_reference_uq').on(t.tenantId, t.reference),
    index('documents_tenant_library_idx').on(t.tenantId, t.libraryId, t.folderId),
    index('documents_tenant_company_idx').on(t.tenantId, t.companyId, t.lifecycleStatus),
    foreignKey({
      columns: [t.tenantId, t.companyId],
      foreignColumns: [companies.tenantId, companies.id],
      name: 'documents_company_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
      name: 'documents_department_tenant_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.companyId, t.branchId],
      foreignColumns: [branches.tenantId, branches.companyId, branches.id],
      name: 'documents_branch_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.libraryId],
      foreignColumns: [documentLibraries.tenantId, documentLibraries.id],
      name: 'documents_library_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.libraryId, t.folderId],
      foreignColumns: [folders.tenantId, folders.libraryId, folders.id],
      name: 'documents_folder_same_lib_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.categoryId],
      foreignColumns: [documentCategories.tenantId, documentCategories.id],
      name: 'documents_category_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.classificationId],
      foreignColumns: [documentClassifications.tenantId, documentClassifications.id],
      name: 'documents_classification_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.ownerMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
      name: 'documents_owner_membership_fk',
    }).onDelete('restrict'),
    check('documents_scope_chk', sql`${t.ownershipScope} IN ('tenant', 'company')`),
    check(
      'documents_scope_company_chk',
      sql`(${t.ownershipScope} = 'tenant' AND ${t.companyId} IS NULL AND ${t.branchId} IS NULL) OR (${t.ownershipScope} = 'company' AND ${t.companyId} IS NOT NULL)`,
    ),
    check('documents_type_chk', sql`${t.documentType} IN ('controlled', 'general')`),
    check(
      'documents_lifecycle_chk',
      sql`${t.lifecycleStatus} IN ('draft', 'submitted', 'under_review', 'revision_required', 'pending_approval', 'rejected', 'approved', 'effective', 'superseded', 'withdrawn', 'expired', 'archived', 'pending_disposal', 'disposed')`,
    ),
  ],
);

export const documentVersions = appSchema.table(
  'document_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    majorVersion: integer('major_version').notNull(),
    minorVersion: integer('minor_version').notNull(),
    revisionReason: text('revision_reason').notNull(),
    status: text('status').notNull().default('draft'),
    metadataSnapshot: jsonb('metadata_snapshot')
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdByUserId: uuid('created_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_versions_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('doc_versions_tenant_doc_id_uq').on(t.tenantId, t.documentId, t.id),
    uniqueIndex('doc_versions_doc_number_uq').on(
      t.tenantId,
      t.documentId,
      t.majorVersion,
      t.minorVersion,
    ),
    foreignKey({
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
      name: 'doc_versions_document_fk',
    }).onDelete('restrict'),
    check('doc_versions_major_chk', sql`${t.majorVersion} >= 0`),
    check('doc_versions_minor_chk', sql`${t.minorVersion} >= 0`),
  ],
);

export const documentFiles = appSchema.table(
  'document_files',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id').notNull(),
    bucketName: text('bucket_name').notNull(),
    objectKey: text('object_key').notNull(),
    originalFilename: text('original_filename').notNull(),
    fileExtension: text('file_extension').notNull(),
    declaredMimeType: text('declared_mime_type').notNull(),
    detectedMimeType: text('detected_mime_type'),
    declaredSizeBytes: bigint('declared_size_bytes', { mode: 'bigint' }).notNull(),
    actualSizeBytes: bigint('actual_size_bytes', { mode: 'bigint' }),
    sha256Checksum: text('sha256_checksum'),
    processingStatus: text('processing_status').notNull().default('pending'),
    scanStatus: text('scan_status').notNull().default('pending'),
    scanEngine: text('scan_engine'),
    scanMessage: text('scan_message'),
    isPromoted: boolean('is_promoted').notNull().default(false),
    uploadedByUserId: uuid('uploaded_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true, mode: 'date' }),
    processedAt: timestamp('processed_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_files_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('doc_files_object_key_uq').on(t.bucketName, t.objectKey),
    index('doc_files_tenant_doc_ver_idx').on(t.tenantId, t.documentId, t.versionId),
    index('doc_files_tenant_status_idx').on(t.tenantId, t.processingStatus),
    foreignKey({
      columns: [t.tenantId, t.documentId, t.versionId],
      foreignColumns: [documentVersions.tenantId, documentVersions.documentId, documentVersions.id],
      name: 'doc_files_version_fk',
    }).onDelete('restrict'),
    check('doc_files_declared_size_chk', sql`${t.declaredSizeBytes} BETWEEN 1 AND 104857600`),
    check(
      'doc_files_processing_status_chk',
      sql`${t.processingStatus} IN ('pending', 'uploaded', 'validating', 'scanning', 'available', 'quarantined', 'failed')`,
    ),
    check(
      'doc_files_scan_status_chk',
      sql`${t.scanStatus} IN ('pending', 'clean', 'infected', 'scanner_unavailable', 'error', 'synthetic_fixture_verified')`,
    ),
  ],
);

export const uploadSessions = appSchema.table(
  'upload_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id').notNull(),
    fileId: uuid('file_id').notNull(),
    bucketName: text('bucket_name').notNull(),
    objectKey: text('object_key').notNull(),
    declaredSizeBytes: bigint('declared_size_bytes', { mode: 'bigint' }).notNull(),
    status: text('status').notNull().default('initiated'),
    failureReason: text('failure_reason'),
    initiatedByUserId: uuid('initiated_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('upload_sessions_tenant_id_uq').on(t.tenantId, t.id),
    uniqueIndex('upload_sessions_file_uq').on(t.tenantId, t.fileId),
    foreignKey({
      columns: [t.tenantId, t.fileId],
      foreignColumns: [documentFiles.tenantId, documentFiles.id],
      name: 'upload_sessions_file_fk',
    }).onDelete('restrict'),
    check(
      'upload_sessions_status_chk',
      sql`${t.status} IN ('initiated', 'uploaded', 'processing', 'completed', 'cancelled', 'expired', 'failed')`,
    ),
  ],
);

export const storageReservations = appSchema.table(
  'storage_reservations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    uploadSessionId: uuid('upload_session_id').notNull(),
    fileId: uuid('file_id').notNull(),
    reservedBytes: bigint('reserved_bytes', { mode: 'bigint' }).notNull(),
    committedBytes: bigint('committed_bytes', { mode: 'bigint' }),
    status: text('status').notNull().default('active'),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
    settledAt: timestamp('settled_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('storage_reservations_session_uq').on(t.tenantId, t.uploadSessionId),
    foreignKey({
      columns: [t.tenantId, t.uploadSessionId],
      foreignColumns: [uploadSessions.tenantId, uploadSessions.id],
      name: 'storage_reservations_session_fk',
    }).onDelete('restrict'),
    check('storage_reservations_bytes_pos_chk', sql`${t.reservedBytes} > 0`),
    check(
      'storage_reservations_status_chk',
      sql`${t.status} IN ('active', 'committed', 'released', 'expired')`,
    ),
  ],
);

export const membershipClearances = appSchema.table(
  'membership_clearances',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    membershipId: uuid('membership_id').notNull(),
    classificationId: uuid('classification_id').notNull(),
    scopeType: text('scope_type').notNull(),
    companyId: uuid('company_id'),
    departmentId: uuid('department_id'),
    status: text('status').notNull().default('active'),
    reason: text('reason'),
    grantedByUserId: uuid('granted_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    grantedAt: timestamp('granted_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    revocationReason: text('revocation_reason'),
  },
  (t) => [
    index('membership_clearances_lookup_idx').on(t.tenantId, t.membershipId, t.status),
    foreignKey({
      columns: [t.tenantId, t.membershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
      name: 'membership_clearances_membership_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.classificationId],
      foreignColumns: [documentClassifications.tenantId, documentClassifications.id],
      name: 'membership_clearances_classification_fk',
    }).onDelete('restrict'),
    foreignKey({
      name: 'membership_clearances_dept_tenant_fk',
      columns: [t.tenantId, t.departmentId],
      foreignColumns: [departments.tenantId, departments.id],
    }).onDelete('restrict'),
    check(
      'membership_clearances_scope_chk',
      sql`${t.scopeType} IN ('tenant', 'company', 'department')`,
    ),
    check(
      'membership_clearances_scope_refs_chk',
      sql`(${t.scopeType} = 'tenant' AND ${t.companyId} IS NULL AND ${t.departmentId} IS NULL) OR (${t.scopeType} = 'company' AND ${t.companyId} IS NOT NULL AND ${t.departmentId} IS NULL) OR (${t.scopeType} = 'department' AND ${t.departmentId} IS NOT NULL)`,
    ),
    check('membership_clearances_status_chk', sql`${t.status} IN ('active', 'revoked')`),
  ],
);

export const documentAccessGrants = appSchema.table(
  'document_access_grants',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    granteeMembershipId: uuid('grantee_membership_id').notNull(),
    canReadMetadata: boolean('can_read_metadata').notNull().default(true),
    canPreview: boolean('can_preview').notNull().default(false),
    canDownload: boolean('can_download').notNull().default(false),
    reason: text('reason'),
    status: text('status').notNull().default('active'),
    grantedByUserId: uuid('granted_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    grantedAt: timestamp('granted_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }),
    revokedByUserId: uuid('revoked_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'date' }),
    revocationReason: text('revocation_reason'),
  },
  (t) => [
    index('doc_access_grants_lookup_idx').on(
      t.tenantId,
      t.documentId,
      t.granteeMembershipId,
      t.status,
    ),
    foreignKey({
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
      name: 'doc_access_grants_document_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.granteeMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
      name: 'doc_access_grants_grantee_fk',
    }).onDelete('restrict'),
    check(
      'doc_access_grants_action_chk',
      sql`${t.canReadMetadata} OR ${t.canPreview} OR ${t.canDownload}`,
    ),
    check('doc_access_grants_status_chk', sql`${t.status} IN ('active', 'revoked')`),
  ],
);

export const documentProcessingJobs = appSchema.table(
  'document_processing_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    jobType: text('job_type').notNull(),
    idempotencyKey: text('idempotency_key').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    lastError: text('last_error'),
    lockedAt: timestamp('locked_at', { withTimezone: true, mode: 'date' }),
    lockedBy: text('locked_by'),
    runAfter: timestamp('run_after', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex('doc_jobs_idempotency_uq').on(t.tenantId, t.idempotencyKey),
    index('doc_jobs_claim_idx').on(t.status, t.runAfter),
    check(
      'doc_jobs_status_chk',
      sql`${t.status} IN ('pending', 'processing', 'completed', 'failed')`,
    ),
  ],
);

export const tenantClearanceBootstrap = appSchema.table(
  'tenant_clearance_bootstrap',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    bootstrappedByUserId: uuid('bootstrapped_by_user_id')
      .notNull()
      .references(() => userProfiles.id, { onDelete: 'restrict' }),
    bootstrappedMembershipId: uuid('bootstrapped_membership_id').notNull(),
    targetMembershipId: uuid('target_membership_id').notNull(),
    clearanceId: uuid('clearance_id').notNull(),
    classificationCode: text('classification_code').notNull(),
    bootstrappedAt: timestamp('bootstrapped_at', { withTimezone: true, mode: 'date' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.tenantId, t.bootstrappedMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
      name: 'tcb_actor_membership_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.targetMembershipId],
      foreignColumns: [tenantMemberships.tenantId, tenantMemberships.id],
      name: 'tcb_target_membership_fk',
    }).onDelete('restrict'),
    foreignKey({
      columns: [t.tenantId, t.clearanceId],
      foreignColumns: [membershipClearances.tenantId, membershipClearances.id],
      name: 'tcb_clearance_fk',
    }).onDelete('restrict'),
    check(
      'tcb_classification_code_chk',
      sql`${t.classificationCode} IN ('public', 'internal', 'restricted', 'confidential', 'highly_restricted')`,
    ),
  ],
);
