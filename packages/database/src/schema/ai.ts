import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { documentFiles, documents, documentVersions } from './documents.js';
import { userProfiles } from './identity.js';
import { appSchema } from './schemas.js';
import { tenants } from './tenants.js';

export const tenantAiSettings = appSchema.table(
  'tenant_ai_settings',
  {
    tenantId: uuid('tenant_id')
      .primaryKey()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    aiEnabled: boolean('ai_enabled').notNull().default(false),
    maxClassificationRank: integer('max_classification_rank').notNull().default(3),
    autoIndexOnUpload: boolean('auto_index_on_upload').notNull().default(true),
    dailyRequestLimit: integer('daily_request_limit').notNull().default(200),
    updatedByUserId: uuid('updated_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    check('tenant_ai_settings_rank_chk', sql`${t.maxClassificationRank} BETWEEN 1 AND 5`),
    check('tenant_ai_settings_limit_chk', sql`${t.dailyRequestLimit} BETWEEN 10 AND 5000`),
  ],
);

export const documentContentChunks = appSchema.table(
  'document_content_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id').notNull(),
    fileId: uuid('file_id').notNull(),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    tokenEstimate: integer('token_estimate').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('doc_content_chunks_doc_ver_idx').on(t.tenantId, t.documentId, t.versionId),
    foreignKey({
      name: 'doc_content_chunks_doc_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_content_chunks_ver_fk',
      columns: [t.tenantId, t.documentId, t.versionId],
      foreignColumns: [documentVersions.tenantId, documentVersions.documentId, documentVersions.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'doc_content_chunks_file_fk',
      columns: [t.tenantId, t.fileId],
      foreignColumns: [documentFiles.tenantId, documentFiles.id],
    }).onDelete('restrict'),
    check('doc_content_chunks_idx_nonneg_chk', sql`${t.chunkIndex} >= 0`),
  ],
);

export const documentAiArtifacts = appSchema.table(
  'document_ai_artifacts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    documentId: uuid('document_id').notNull(),
    versionId: uuid('version_id'),
    comparedVersionId: uuid('compared_version_id'),
    fileSha256: text('file_sha256').notNull(),
    artifactKind: text('artifact_kind').notNull(),
    modelName: text('model_name').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    createdByUserId: uuid('created_by_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('doc_ai_artifacts_lookup_idx').on(t.tenantId, t.documentId, t.artifactKind),
    foreignKey({
      name: 'doc_ai_artifacts_doc_fk',
      columns: [t.tenantId, t.documentId],
      foreignColumns: [documents.tenantId, documents.id],
    }).onDelete('restrict'),
    check(
      'doc_ai_artifacts_kind_chk',
      sql`${t.artifactKind} IN ('summary', 'metadata_suggestion', 'revision_diff')`,
    ),
  ],
);

export const aiUsageLogs = appSchema.table(
  'ai_usage_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    actorUserId: uuid('actor_user_id').references(() => userProfiles.id, {
      onDelete: 'restrict',
    }),
    feature: text('feature').notNull(),
    modelName: text('model_name').notNull(),
    documentIds: uuid('document_ids')
      .array()
      .notNull()
      .default(sql`ARRAY[]::uuid[]`),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cached: boolean('cached').notNull().default(false),
    outcome: text('outcome').notNull(),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).defaultNow().notNull(),
  },
  (t) => [
    index('ai_usage_logs_tenant_created_idx').on(t.tenantId, t.createdAt),
    check(
      'ai_usage_logs_feature_chk',
      sql`${t.feature} IN ('index', 'suggest_metadata', 'summary', 'diff', 'ask')`,
    ),
    check(
      'ai_usage_logs_outcome_chk',
      sql`${t.outcome} IN ('success', 'denied', 'failed', 'not_configured')`,
    ),
  ],
);
