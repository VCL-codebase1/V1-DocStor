import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  AiAskCitation,
  AiAskResponse,
  AiDocumentSummary,
  AiFeature,
  AiFeatureUsageItem,
  AiMetadataSuggestion,
  AiOutcome,
  AiReindexResponse,
  AiRevisionDiff,
  AiUsageSummary,
  AskDocstorInput,
  DocumentAiRequestInput,
  DocumentDiffRequestInput,
  ReindexAiInput,
  TenantAiSettingsItem,
  UpdateTenantAiSettingsInput,
} from '@v1-docstor/contracts';
import { previewScope } from './preview-scope.js';
import {
  buildAuthorisedDocumentPredicate,
  dbGetDocumentById,
  dbRecordTenantAuditEvent,
  sql,
  sqlUuidArray,
  type DatabaseClient,
  type DbDocumentRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DatabaseService } from '../database/database.service.js';
import { DocumentAccessService } from '../documents/document-access.service.js';
import { DocumentJobWorkerService } from '../documents/document-job-worker.service.js';
import { SupabaseStorageService } from '../documents/supabase-storage.service.js';
import {
  TenantScopeService,
  type TenantScopedAuthority,
} from '../tenant-admin/tenant-scope.service.js';
import { GeminiClientService, type GeminiInputPart } from './gemini-client.service.js';
import {
  buildMultimodalPart,
  buildOrTsQuery,
  chunkText,
  extractDirectText,
  extractSearchTerms,
} from './text-extraction.js';

interface AiSettingsRow {
  ai_enabled: boolean;
  max_classification_rank: number;
  auto_index_on_upload: boolean;
  daily_request_limit: number;
  updated_at: Date | string;
}

interface FileMetaRow {
  id: string;
  version_id: string;
  bucket_name: string;
  object_key: string;
  file_extension: string;
  declared_mime_type: string;
  detected_mime_type: string | null;
  sha256_checksum: string | null;
  processing_status: string;
  is_promoted: boolean;
  major_version: number;
  minor_version: number;
}

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

const METADATA_SCHEMA = {
  type: 'object',
  properties: {
    description: { type: 'string' },
    keywords: { type: 'array', items: { type: 'string' } },
    suggestedCategoryCode: { type: 'string', nullable: true },
    detectedReviewDate: { type: 'string', nullable: true },
    detectedExpiryDate: { type: 'string', nullable: true },
    rationale: { type: 'string' },
  },
  required: ['description', 'keywords', 'rationale'],
};

const SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    overview: { type: 'string' },
    keyPoints: { type: 'array', items: { type: 'string' } },
    importantDates: { type: 'array', items: { type: 'string' } },
    obligations: { type: 'array', items: { type: 'string' } },
    governanceNotes: { type: 'array', items: { type: 'string' } },
  },
  required: ['overview', 'keyPoints', 'importantDates', 'obligations', 'governanceNotes'],
};

const DIFF_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    added: { type: 'array', items: { type: 'string' } },
    removed: { type: 'array', items: { type: 'string' } },
    amended: { type: 'array', items: { type: 'string' } },
    impactLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  required: ['summary', 'added', 'removed', 'amended', 'impactLevel'],
};

const ASK_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    citedDocumentIds: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'citedDocumentIds'],
};

@Injectable()
export class AiService implements OnModuleInit {
  private readonly logger = new Logger(AiService.name);

  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(TenantScopeService) private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService) private readonly access: DocumentAccessService,
    @Inject(SupabaseStorageService) private readonly storage: SupabaseStorageService,
    @Inject(DocumentJobWorkerService) private readonly worker: DocumentJobWorkerService,
    @Inject(GeminiClientService) private readonly gemini: GeminiClientService,
  ) {}

  onModuleInit(): void {
    this.worker.registerJobHandler('index_document_ai', async (job) => {
      const p = job.payload;
      if (
        typeof p?.documentId !== 'string' ||
        typeof p?.versionId !== 'string' ||
        typeof p?.fileId !== 'string'
      ) {
        return;
      }
      await this.indexDocumentFile(job.tenant_id, p.documentId, p.versionId, p.fileId);
    });
  }

  private async readSettings(db: DatabaseClient, tenantId: string): Promise<AiSettingsRow> {
    const res = await db.execute(sql`
      SELECT ai_enabled, max_classification_rank, auto_index_on_upload, daily_request_limit, updated_at
      FROM app.tenant_ai_settings
      WHERE tenant_id = ${tenantId}::uuid
      LIMIT 1
    `);
    const row = res.rows[0] as AiSettingsRow | undefined;
    return (
      row ?? {
        ai_enabled: false,
        max_classification_rank: 3, // Default ceiling: Restricted (rank 3)
        auto_index_on_upload: true,
        daily_request_limit: 200,
        updated_at: '',
      }
    );
  }

  private async logUsage(
    db: DatabaseClient,
    params: {
      tenantId: string;
      actorUserId: string | null;
      feature: AiFeature;
      documentIds: string[];
      inputTokens?: number;
      outputTokens?: number;
      cached?: boolean;
      outcome: AiOutcome;
      errorMessage?: string | null;
    },
  ): Promise<void> {
    const validIds = params.documentIds.filter((id) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
    );
    await db.execute(sql`
      INSERT INTO app.ai_usage_logs (
        tenant_id, actor_user_id, feature, model_name, document_ids,
        input_tokens, output_tokens, cached, outcome, error_message
      )
      VALUES (
        ${params.tenantId}::uuid,
        ${params.actorUserId}::uuid,
        ${params.feature}::text,
        ${this.gemini.getModelName()}::text,
        ${sqlUuidArray(validIds)},
        ${params.inputTokens ?? 0}::integer,
        ${params.outputTokens ?? 0}::integer,
        ${params.cached ?? false}::boolean,
        ${params.outcome}::text,
        ${params.errorMessage ? params.errorMessage.slice(0, 500) : null}::text
      )
    `);
  }

  private async assertAiAllowed(
    db: DatabaseClient,
    tenantId: string,
    actorUserId: string | null,
    feature: AiFeature,
    documentIds: string[],
    classificationRank?: number,
    requireProvider = true,
  ): Promise<AiSettingsRow> {
    const settings = await this.readSettings(db, tenantId);
    if (!settings.ai_enabled) {
      await this.logUsage(db, {
        tenantId,
        actorUserId,
        feature,
        documentIds,
        outcome: 'denied',
        errorMessage: 'AI features are disabled for this workspace.',
      });
      throw new ForbiddenException({
        code: 'AI_DISABLED',
        message:
          'AI features are disabled for this workspace. An administrator can enable them under Settings.',
      });
    }

    if (
      classificationRank !== undefined &&
      classificationRank > Number(settings.max_classification_rank)
    ) {
      await this.logUsage(db, {
        tenantId,
        actorUserId,
        feature,
        documentIds,
        outcome: 'denied',
        errorMessage: 'Document exceeds workspace AI classification ceiling.',
      });
      throw new ForbiddenException({
        code: 'AI_CLASSIFICATION_BLOCKED',
        message:
          'This document exceeds the workspace AI classification ceiling and cannot be sent to external AI.',
      });
    }

    const usageRes = await db.execute(sql`
      SELECT count(*)::text AS cnt
      FROM app.ai_usage_logs
      WHERE tenant_id = ${tenantId}::uuid
        AND outcome = 'success'
        AND cached = false
        AND created_at >= date_trunc('day', now())
    `);
    const usedToday = Number((usageRes.rows[0] as { cnt?: string } | undefined)?.cnt ?? 0);
    if (usedToday >= Number(settings.daily_request_limit)) {
      await this.logUsage(db, {
        tenantId,
        actorUserId,
        feature,
        documentIds,
        outcome: 'denied',
        errorMessage: 'Daily AI request limit reached.',
      });
      throw new HttpException(
        {
          code: 'AI_QUOTA_EXCEEDED',
          message: `Daily workspace AI request limit (${settings.daily_request_limit}) has been reached.`,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (requireProvider && !this.gemini.isConfigured()) {
      await this.logUsage(db, {
        tenantId,
        actorUserId,
        feature,
        documentIds,
        outcome: 'not_configured',
        errorMessage: 'GEMINI_API_KEY is not configured.',
      });
      throw new ServiceUnavailableException({
        code: 'AI_NOT_CONFIGURED',
        message: 'Gemini API key is not configured on this server yet.',
      });
    }

    return settings;
  }

  private async loadAuthorisedDoc(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    documentId: string,
  ): Promise<DbDocumentRow> {
    const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
    if (!doc) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
    }
    await this.access.assertDocumentAccess(db, auth, doc, 'read', auth.membershipId);
    await this.access.assertDocumentAccess(db, auth, doc, 'preview', auth.membershipId);
    return doc;
  }

  private async loadVersionFile(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    documentId: string,
    versionId: string | null,
  ): Promise<FileMetaRow | null> {
    const res = await db.execute(sql`
      SELECT f.id, f.version_id, f.bucket_name, f.object_key, f.file_extension,
             f.declared_mime_type, f.detected_mime_type, f.sha256_checksum,
             f.processing_status, f.is_promoted, v.major_version, v.minor_version
      FROM app.document_files f
      JOIN app.document_versions v ON v.tenant_id = f.tenant_id AND v.id = f.version_id
      WHERE f.tenant_id = ${auth.tenantId}::uuid
        AND f.document_id = ${documentId}::uuid
        AND f.version_id = ${versionId}::uuid
        AND (v.status IN ('effective','superseded') OR
          app.can_see_working_copy(f.tenant_id, f.document_id, ${auth.membershipId}::uuid, f.version_id))
        AND f.scan_status = 'clean'
        AND f.is_promoted = true
        AND f.processing_status = 'available'
      ORDER BY v.major_version DESC, v.minor_version DESC, f.created_at DESC
      LIMIT 1
    `);
    return (res.rows[0] as unknown as FileMetaRow | undefined) ?? null;
  }

  private async readCachedArtifact<T>(
    db: DatabaseClient,
    tenantId: string,
    documentId: string,
    versionId: string | null,
    comparedVersionId: string | null,
    artifactKind: 'summary' | 'metadata_suggestion' | 'revision_diff',
    fileSha256: string,
  ): Promise<{ payload: T; modelName: string; generatedAt: string } | null> {
    const res = await db.execute(sql`
      SELECT payload, model_name, updated_at
      FROM app.document_ai_artifacts
      WHERE tenant_id = ${tenantId}::uuid
        AND document_id = ${documentId}::uuid
        AND COALESCE(version_id, ${ZERO_UUID}::uuid) = ${versionId ?? ZERO_UUID}::uuid
        AND COALESCE(compared_version_id, ${ZERO_UUID}::uuid) = ${comparedVersionId ?? ZERO_UUID}::uuid
        AND artifact_kind = ${artifactKind}::text
        AND file_sha256 = ${fileSha256}::text
      LIMIT 1
    `);
    const row = res.rows[0] as
      { payload: T; model_name: string; updated_at: Date | string } | undefined;
    if (!row) return null;
    return {
      payload: row.payload,
      modelName: row.model_name,
      generatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  private async writeCachedArtifact(
    db: DatabaseClient,
    params: {
      tenantId: string;
      documentId: string;
      versionId: string | null;
      comparedVersionId: string | null;
      artifactKind: 'summary' | 'metadata_suggestion' | 'revision_diff';
      fileSha256: string;
      payload: Record<string, unknown>;
      actorUserId: string;
    },
  ): Promise<string> {
    await db.execute(sql`
      DELETE FROM app.document_ai_artifacts
      WHERE tenant_id = ${params.tenantId}::uuid
        AND document_id = ${params.documentId}::uuid
        AND COALESCE(version_id, ${ZERO_UUID}::uuid) = ${params.versionId ?? ZERO_UUID}::uuid
        AND COALESCE(compared_version_id, ${ZERO_UUID}::uuid) = ${params.comparedVersionId ?? ZERO_UUID}::uuid
        AND artifact_kind = ${params.artifactKind}::text
        AND file_sha256 = ${params.fileSha256}::text
    `);
    const ins = await db.execute(sql`
      INSERT INTO app.document_ai_artifacts (
        tenant_id, document_id, version_id, compared_version_id,
        file_sha256, artifact_kind, model_name, payload, created_by_user_id
      )
      VALUES (
        ${params.tenantId}::uuid,
        ${params.documentId}::uuid,
        ${params.versionId}::uuid,
        ${params.comparedVersionId}::uuid,
        ${params.fileSha256}::text,
        ${params.artifactKind}::text,
        ${this.gemini.getModelName()}::text,
        ${JSON.stringify(params.payload)}::jsonb,
        ${params.actorUserId}::uuid
      )
      RETURNING updated_at
    `);
    const ts = (ins.rows[0] as { updated_at?: Date | string } | undefined)?.updated_at;
    return ts ? new Date(ts).toISOString() : new Date().toISOString();
  }

  private async loadDocumentInputPart(
    db: DatabaseClient,
    tenantId: string,
    file: FileMetaRow,
  ): Promise<GeminiInputPart | null> {
    const chunkRes = await db.execute(sql`
      SELECT content
      FROM app.document_content_chunks
      WHERE tenant_id = ${tenantId}::uuid AND file_id = ${file.id}::uuid
      ORDER BY chunk_index ASC
      LIMIT 120
    `);
    const rows = chunkRes.rows as unknown as Array<{ content?: string }>;
    if (rows.length > 0) {
      const text = rows
        .map((r) => (typeof r.content === 'string' ? r.content : ''))
        .filter((s) => s.length > 0)
        .join('\n\n')
        .slice(0, 100_000);
      if (text.length > 0) {
        return { type: 'text', text };
      }
    }

    const buffer = await this.storage.downloadObjectBuffer(file.bucket_name, file.object_key);
    if (!buffer) return null;
    return buildMultimodalPart(
      buffer,
      file.detected_mime_type ?? file.declared_mime_type,
      file.file_extension,
    );
  }

  private parseJsonOutput<T>(rawText: string): T {
    const cleaned = rawText
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    try {
      return JSON.parse(cleaned) as T;
    } catch {
      this.logger.warn(`Gemini returned unparseable JSON (len=${rawText.length}).`);
      throw new ServiceUnavailableException({
        code: 'AI_INVALID_RESPONSE',
        message: 'The AI service returned an unreadable response. Please try again.',
      });
    }
  }

  async getSettings(principal: AuthenticatedPrincipal): Promise<TenantAiSettingsItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const s = await this.readSettings(db, auth.tenantId);
      return {
        aiEnabled: Boolean(s.ai_enabled),
        maxClassificationRank: Number(s.max_classification_rank),
        autoIndexOnUpload: Boolean(s.auto_index_on_upload),
        dailyRequestLimit: Number(s.daily_request_limit),
        providerConfigured: this.gemini.isConfigured(),
        modelName: this.gemini.getModelName(),
        updatedAt: s.updated_at ? new Date(s.updated_at).toISOString() : null,
      };
    });
  }

  async updateSettings(
    principal: AuthenticatedPrincipal,
    input: UpdateTenantAiSettingsInput,
  ): Promise<TenantAiSettingsItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'tenant_ai_settings',
        auth.tenantId,
        'tenant:configure',
      );
      await db.execute(sql`
        INSERT INTO app.tenant_ai_settings (
          tenant_id, ai_enabled, max_classification_rank, auto_index_on_upload,
          daily_request_limit, updated_by_user_id, updated_at
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${input.aiEnabled ?? false}::boolean,
          ${input.maxClassificationRank ?? 3}::integer,
          ${input.autoIndexOnUpload ?? true}::boolean,
          ${input.dailyRequestLimit ?? 200}::integer,
          ${auth.actorUserId}::uuid,
          now()
        )
        ON CONFLICT (tenant_id) DO UPDATE SET
          ai_enabled = COALESCE(${input.aiEnabled ?? null}::boolean, app.tenant_ai_settings.ai_enabled),
          max_classification_rank = COALESCE(${input.maxClassificationRank ?? null}::integer, app.tenant_ai_settings.max_classification_rank),
          auto_index_on_upload = COALESCE(${input.autoIndexOnUpload ?? null}::boolean, app.tenant_ai_settings.auto_index_on_upload),
          daily_request_limit = COALESCE(${input.dailyRequestLimit ?? null}::integer, app.tenant_ai_settings.daily_request_limit),
          updated_by_user_id = ${auth.actorUserId}::uuid,
          updated_at = now()
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'ai.settings.updated',
        targetEntityType: 'tenant_ai_settings',
        targetEntityId: auth.tenantId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { ...input },
      });
      const s = await this.readSettings(db, auth.tenantId);
      if (s.ai_enabled) {
        await this.enqueueBackfillForTenant(db, auth.tenantId, false);
      }
      return {
        aiEnabled: Boolean(s.ai_enabled),
        maxClassificationRank: Number(s.max_classification_rank),
        autoIndexOnUpload: Boolean(s.auto_index_on_upload),
        dailyRequestLimit: Number(s.daily_request_limit),
        providerConfigured: this.gemini.isConfigured(),
        modelName: this.gemini.getModelName(),
        updatedAt: s.updated_at ? new Date(s.updated_at).toISOString() : null,
      };
    });
  }

  private async enqueueBackfillForTenant(
    db: DatabaseClient,
    tenantId: string,
    force: boolean,
  ): Promise<AiReindexResponse> {
    const s = await this.readSettings(db, tenantId);
    const eligibleRes = await db.execute(sql`
      SELECT d.id AS document_id,
             lf.version_id,
             lf.id AS file_id,
             EXISTS (
               SELECT 1 FROM app.document_content_chunks c
               WHERE c.tenant_id = d.tenant_id AND c.file_id = lf.id
             ) AS is_indexed
      FROM app.documents d
      JOIN app.document_classifications cls
        ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
      JOIN LATERAL (
        SELECT f.id, f.version_id
        FROM app.document_files f
        JOIN app.document_versions v ON v.tenant_id = f.tenant_id AND v.id = f.version_id
        WHERE f.tenant_id = d.tenant_id
          AND f.document_id = d.id
          AND f.is_promoted = true
          AND f.processing_status = 'available'
          AND (d.effective_version_id IS NULL OR f.version_id = d.effective_version_id)
        ORDER BY v.major_version DESC, v.minor_version DESC, f.created_at DESC
        LIMIT 1
      ) lf ON true
      WHERE d.tenant_id = ${tenantId}::uuid
        AND d.lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded')
        AND cls.security_rank <= ${Number(s.max_classification_rank)}::integer
    `);
    const rows = eligibleRes.rows as unknown as Array<{
      document_id: string;
      version_id: string;
      file_id: string;
      is_indexed: boolean;
    }>;

    let enqueuedCount = 0;
    let alreadyIndexedCount = 0;
    const stamp = Date.now();
    for (const r of rows) {
      if (r.is_indexed && !force) {
        alreadyIndexedCount += 1;
        continue;
      }
      const key = force ? `ai_reindex:${r.file_id}:${stamp}` : `ai_index:${r.file_id}`;
      const ins = await db.execute(sql`
        INSERT INTO app.document_processing_jobs (
          tenant_id, job_type, idempotency_key, payload, run_after
        )
        VALUES (
          ${tenantId}::uuid,
          'index_document_ai',
          ${key}::text,
          ${JSON.stringify({
            documentId: r.document_id,
            versionId: r.version_id,
            fileId: r.file_id,
          })}::jsonb,
          now()
        )
        ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
        RETURNING id
      `);
      if (ins.rows.length > 0) enqueuedCount += 1;
    }

    return {
      enqueuedCount,
      eligibleCount: rows.length,
      alreadyIndexedCount,
    };
  }

  async reindexDocuments(
    principal: AuthenticatedPrincipal,
    input: ReindexAiInput,
  ): Promise<AiReindexResponse> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'tenant_ai_settings',
        auth.tenantId,
        'tenant:configure',
      );
      const s = await this.readSettings(db, auth.tenantId);
      if (!s.ai_enabled) {
        throw new ForbiddenException({
          code: 'AI_DISABLED',
          message: 'Enable AI features before indexing existing documents.',
        });
      }
      const result = await this.enqueueBackfillForTenant(db, auth.tenantId, Boolean(input.force));
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'ai.reindex.queued',
        targetEntityType: 'tenant_ai_settings',
        targetEntityId: auth.tenantId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { ...result, force: Boolean(input.force) },
      });
      return result;
    });
  }

  async getUsage(principal: AuthenticatedPrincipal): Promise<AiUsageSummary> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'ai_usage_logs',
        auth.tenantId,
        'tenant:configure',
        'audit:read',
      );
      const s = await this.readSettings(db, auth.tenantId);
      const todayRes = await db.execute(sql`
        SELECT count(*)::text AS cnt
        FROM app.ai_usage_logs
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND outcome = 'success' AND cached = false
          AND created_at >= date_trunc('day', now())
      `);
      const monthRes = await db.execute(sql`
        SELECT feature,
               count(*)::text AS requests,
               COALESCE(SUM(input_tokens), 0)::text AS input_tokens,
               COALESCE(SUM(output_tokens), 0)::text AS output_tokens
        FROM app.ai_usage_logs
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND outcome = 'success'
          AND created_at >= now() - interval '30 days'
        GROUP BY feature
      `);
      const byFeature: AiFeatureUsageItem[] = (
        monthRes.rows as unknown as Array<{
          feature: AiFeature;
          requests: string;
          input_tokens: string;
          output_tokens: string;
        }>
      ).map((r) => ({
        feature: r.feature,
        requests: Number(r.requests),
        inputTokens: Number(r.input_tokens),
        outputTokens: Number(r.output_tokens),
      }));
      const countsRes = await db.execute(sql`
        SELECT count(*)::text AS eligible,
               count(*) FILTER (
                 WHERE EXISTS (
                   SELECT 1 FROM app.document_content_chunks c
                   WHERE c.tenant_id = d.tenant_id AND c.file_id = lf.id
                 )
               )::text AS indexed
        FROM app.documents d
        JOIN app.document_classifications cls
          ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        JOIN LATERAL (
          SELECT f.id
          FROM app.document_files f
          JOIN app.document_versions v ON v.tenant_id = f.tenant_id AND v.id = f.version_id
          WHERE f.tenant_id = d.tenant_id
            AND f.document_id = d.id
            AND f.is_promoted = true
            AND f.processing_status = 'available'
            AND (d.effective_version_id IS NULL OR f.version_id = d.effective_version_id)
          ORDER BY v.major_version DESC, v.minor_version DESC, f.created_at DESC
          LIMIT 1
        ) lf ON true
        WHERE d.tenant_id = ${auth.tenantId}::uuid
          AND d.lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded')
          AND cls.security_rank <= ${Number(s.max_classification_rank)}::integer
      `);
      const docCounts = countsRes.rows[0] as { eligible?: string; indexed?: string } | undefined;
      return {
        providerConfigured: this.gemini.isConfigured(),
        modelName: this.gemini.getModelName(),
        aiEnabled: Boolean(s.ai_enabled),
        dailyRequestLimit: Number(s.daily_request_limit),
        requestsToday: Number((todayRes.rows[0] as { cnt?: string } | undefined)?.cnt ?? 0),
        requestsLast30Days: byFeature.reduce((a, b) => a + b.requests, 0),
        inputTokensLast30Days: byFeature.reduce((a, b) => a + b.inputTokens, 0),
        outputTokensLast30Days: byFeature.reduce((a, b) => a + b.outputTokens, 0),
        indexedDocumentsCount: Number(docCounts?.indexed ?? 0),
        eligibleDocumentsCount: Number(docCounts?.eligible ?? 0),
        byFeature,
      };
    });
  }

  async indexDocumentFile(
    tenantId: string,
    documentId: string,
    versionId: string,
    fileId: string,
  ): Promise<void> {
    const prep = await this.databaseService.withTenantContext(tenantId, async (db) => {
      const settings = await this.readSettings(db, tenantId);
      if (!settings.ai_enabled || !settings.auto_index_on_upload) return null;
      const docRes = await db.execute(sql`
        SELECT d.id, cls.security_rank, f.bucket_name, f.object_key, f.file_extension,
               COALESCE(f.detected_mime_type, f.declared_mime_type) AS mime_type
        FROM app.documents d
        JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        JOIN app.document_files f ON f.tenant_id = d.tenant_id AND f.document_id = d.id
          AND f.id = ${fileId}::uuid AND f.version_id = ${versionId}::uuid
          AND f.is_promoted AND f.processing_status = 'available' AND f.scan_status = 'clean'
        WHERE d.tenant_id = ${tenantId}::uuid AND d.id = ${documentId}::uuid
        LIMIT 1
      `);
      const row = docRes.rows[0] as
        | {
            id: string;
            security_rank: number;
            bucket_name: string;
            object_key: string;
            file_extension: string;
            mime_type: string;
          }
        | undefined;
      if (!row || Number(row.security_rank) > Number(settings.max_classification_rank)) return null;
      return row;
    });
    if (!prep || !this.storage.isConfigured()) return;

    const buffer = await this.storage.downloadObjectBuffer(prep.bucket_name, prep.object_key);
    if (!buffer) return;

    let extractedText = extractDirectText(buffer, prep.file_extension);
    let inputTokens = 0;
    let outputTokens = 0;

    if (!extractedText && this.gemini.isConfigured()) {
      const part = buildMultimodalPart(buffer, prep.mime_type, prep.file_extension);
      if (part) {
        const res = await this.gemini.createInteraction({
          systemInstruction:
            'Extract all readable text accurately from the provided document, including OCR for scanned pages. Preserve headings and lists. Return plain text only.',
          input: [part, { type: 'text', text: 'Extract the full text content of this document.' }],
        });
        extractedText = res.text;
        inputTokens = res.inputTokens;
        outputTokens = res.outputTokens;
      }
    }

    if (!extractedText) return;
    const chunks = chunkText(extractedText);

    await this.databaseService.withTenantContext(tenantId, async (db) => {
      await db.execute(sql`
        DELETE FROM app.document_content_chunks
        WHERE tenant_id = ${tenantId}::uuid AND file_id = ${fileId}::uuid
      `);
      for (const ch of chunks) {
        await db.execute(sql`
          INSERT INTO app.document_content_chunks (
            tenant_id, document_id, version_id, file_id, chunk_index, content, token_estimate
          )
          VALUES (
            ${tenantId}::uuid, ${documentId}::uuid, ${versionId}::uuid, ${fileId}::uuid,
            ${ch.index}::integer, ${ch.content}::text, ${ch.tokenEstimate}::integer
          )
        `);
      }
      await this.logUsage(db, {
        tenantId,
        actorUserId: null,
        feature: 'index',
        documentIds: [documentId],
        inputTokens,
        outputTokens,
        outcome: 'success',
      });
    });
    this.logger.log(`Indexed ${chunks.length} chunk(s) for document ${documentId}`);
  }

  async suggestMetadata(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: DocumentAiRequestInput,
  ): Promise<AiMetadataSuggestion> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      const file = await this.loadVersionFile(
        db,
        auth,
        documentId,
        input.versionId ?? doc.latest_version_id,
      );
      if (!file) {
        throw new BadRequestException({
          code: 'NO_AVAILABLE_FILE',
          message:
            'Upload and scan a clean document file before generating AI metadata suggestions.',
        });
      }
      const sha = file.sha256_checksum ?? file.id;

      await this.assertAiAllowed(
        db,
        auth.tenantId,
        auth.actorUserId,
        'suggest_metadata',
        [documentId],
        Number(doc.classification_rank),
        false,
      );

      if (!input.forceRefresh) {
        const cached = await this.readCachedArtifact<
          Omit<AiMetadataSuggestion, 'cached' | 'modelName' | 'generatedAt'>
        >(db, auth.tenantId, documentId, file.version_id, null, 'metadata_suggestion', sha);
        if (cached) {
          return {
            ...cached.payload,
            cached: true,
            modelName: cached.modelName,
            generatedAt: cached.generatedAt,
          };
        }
      }

      if (!this.gemini.isConfigured()) {
        throw new ServiceUnavailableException({
          code: 'AI_NOT_CONFIGURED',
          message: 'Gemini API key is not configured on this server yet.',
        });
      }
      const part = await this.loadDocumentInputPart(db, auth.tenantId, file);
      if (!part) throw new BadRequestException('Unsupported file format or size for AI analysis.');

      const catRes = await db.execute(sql`
        SELECT id, code, name FROM app.document_categories
        WHERE tenant_id = ${auth.tenantId}::uuid AND status = 'active'
        ORDER BY code ASC
      `);
      const cats = catRes.rows as unknown as Array<{ id: string; code: string; name: string }>;
      const catList = cats.map((c) => `${c.code}: ${c.name}`).join(', ');

      const aiRes = await this.gemini.createInteraction({
        systemInstruction:
          'You are an enterprise document control metadata assistant. Analyze the document and return JSON only. Never invent dates that are not clearly stated in the document (use null when absent). Dates must be YYYY-MM-DD.',
        input: [
          part,
          {
            type: 'text',
            text: `Document title: "${doc.title}". Available categories: ${catList}. Suggest a concise 1-2 sentence description, 3-8 keywords, matching suggestedCategoryCode (or null), detectedReviewDate (YYYY-MM-DD or null), detectedExpiryDate (YYYY-MM-DD or null), and brief rationale.`,
          },
        ],
        jsonSchema: METADATA_SCHEMA,
      });

      const parsed = this.parseJsonOutput<{
        description: string;
        keywords: string[];
        suggestedCategoryCode?: string | null;
        detectedReviewDate?: string | null;
        detectedExpiryDate?: string | null;
        rationale: string;
      }>(aiRes.text);
      const matchedCat = cats.find(
        (c) => c.code.toUpperCase() === (parsed.suggestedCategoryCode ?? '').toUpperCase(),
      );
      const payload = {
        description: parsed.description ?? '',
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords.slice(0, 10) : [],
        suggestedCategoryCode: matchedCat?.code ?? null,
        suggestedCategoryId: matchedCat?.id ?? null,
        detectedReviewDate: parsed.detectedReviewDate ?? null,
        detectedExpiryDate: parsed.detectedExpiryDate ?? null,
        rationale: parsed.rationale ?? '',
      };

      const generatedAt = await this.writeCachedArtifact(db, {
        tenantId: auth.tenantId,
        documentId,
        versionId: file.version_id,
        comparedVersionId: null,
        artifactKind: 'metadata_suggestion',
        fileSha256: sha,
        payload,
        actorUserId: auth.actorUserId,
      });
      await this.logUsage(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        feature: 'suggest_metadata',
        documentIds: [documentId],
        inputTokens: aiRes.inputTokens,
        outputTokens: aiRes.outputTokens,
        outcome: 'success',
      });
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'ai.metadata.suggested',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { version_id: file.version_id, model: aiRes.modelName },
      });

      return { ...payload, cached: false, modelName: aiRes.modelName, generatedAt };
    });
  }

  async generateSummary(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: DocumentAiRequestInput,
  ): Promise<AiDocumentSummary> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      const file = await this.loadVersionFile(
        db,
        auth,
        documentId,
        input.versionId ?? doc.latest_version_id,
      );
      if (!file) {
        throw new BadRequestException({
          code: 'NO_AVAILABLE_FILE',
          message: 'Upload and scan a clean document file before generating an executive summary.',
        });
      }
      const sha = file.sha256_checksum ?? file.id;

      await this.assertAiAllowed(
        db,
        auth.tenantId,
        auth.actorUserId,
        'summary',
        [documentId],
        Number(doc.classification_rank),
        false,
      );

      if (!input.forceRefresh) {
        const cached = await this.readCachedArtifact<
          Omit<AiDocumentSummary, 'cached' | 'modelName' | 'generatedAt'>
        >(db, auth.tenantId, documentId, file.version_id, null, 'summary', sha);
        if (cached) {
          return {
            ...cached.payload,
            cached: true,
            modelName: cached.modelName,
            generatedAt: cached.generatedAt,
          };
        }
      }

      if (!this.gemini.isConfigured()) {
        throw new ServiceUnavailableException({
          code: 'AI_NOT_CONFIGURED',
          message: 'Gemini API key is not configured on this server yet.',
        });
      }
      const part = await this.loadDocumentInputPart(db, auth.tenantId, file);
      if (!part) throw new BadRequestException('Unsupported file format or size for AI summary.');

      const aiRes = await this.gemini.createInteraction({
        systemInstruction:
          'You are an executive document briefing assistant for an enterprise DMS. Summarize strictly from the provided document. Do not fabricate obligations or dates.',
        input: [
          part,
          {
            type: 'text',
            text: `Produce a structured executive summary for "${doc.title}" (${doc.reference}) with overview, keyPoints, importantDates, obligations, and governanceNotes.`,
          },
        ],
        jsonSchema: SUMMARY_SCHEMA,
      });

      const payload = this.parseJsonOutput<
        Omit<AiDocumentSummary, 'cached' | 'modelName' | 'generatedAt'>
      >(aiRes.text);
      const generatedAt = await this.writeCachedArtifact(db, {
        tenantId: auth.tenantId,
        documentId,
        versionId: file.version_id,
        comparedVersionId: null,
        artifactKind: 'summary',
        fileSha256: sha,
        payload,
        actorUserId: auth.actorUserId,
      });
      await this.logUsage(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        feature: 'summary',
        documentIds: [documentId],
        inputTokens: aiRes.inputTokens,
        outputTokens: aiRes.outputTokens,
        outcome: 'success',
      });
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'ai.summary.generated',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { version_id: file.version_id, model: aiRes.modelName },
      });

      return { ...payload, cached: false, modelName: aiRes.modelName, generatedAt };
    });
  }

  async generateDiff(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: DocumentDiffRequestInput,
  ): Promise<AiRevisionDiff> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      const baseFile = await this.loadVersionFile(db, auth, documentId, input.baseVersionId);
      const targetFile = await this.loadVersionFile(db, auth, documentId, input.targetVersionId);
      if (!baseFile || !targetFile) {
        throw new BadRequestException({
          code: 'NO_AVAILABLE_FILE',
          message: 'Both revisions must have clean, promoted files to compare.',
        });
      }
      const combinedSha = `${baseFile.sha256_checksum ?? baseFile.id}:${targetFile.sha256_checksum ?? targetFile.id}`;
      const baseVersionLabel = `v${baseFile.major_version}.${baseFile.minor_version}`;
      const targetVersionLabel = `v${targetFile.major_version}.${targetFile.minor_version}`;

      await this.assertAiAllowed(
        db,
        auth.tenantId,
        auth.actorUserId,
        'diff',
        [documentId],
        Number(doc.classification_rank),
        false,
      );

      if (!input.forceRefresh) {
        const cached = await this.readCachedArtifact<
          Omit<AiRevisionDiff, 'cached' | 'modelName' | 'generatedAt'>
        >(
          db,
          auth.tenantId,
          documentId,
          targetFile.version_id,
          baseFile.version_id,
          'revision_diff',
          combinedSha,
        );
        if (cached) {
          return {
            ...cached.payload,
            cached: true,
            modelName: cached.modelName,
            generatedAt: cached.generatedAt,
          };
        }
      }

      if (!this.gemini.isConfigured()) {
        throw new ServiceUnavailableException({
          code: 'AI_NOT_CONFIGURED',
          message: 'Gemini API key is not configured on this server yet.',
        });
      }
      const [basePart, targetPart] = await Promise.all([
        this.loadDocumentInputPart(db, auth.tenantId, baseFile),
        this.loadDocumentInputPart(db, auth.tenantId, targetFile),
      ]);
      if (!basePart || !targetPart) {
        throw new BadRequestException('Unsupported file format or size for AI revision diff.');
      }

      const aiRes = await this.gemini.createInteraction({
        systemInstruction:
          'You compare two revisions of a controlled enterprise document. Identify meaningful content changes strictly from the two versions provided.',
        input: [
          { type: 'text', text: `BASE REVISION (${baseVersionLabel}):` },
          basePart,
          { type: 'text', text: `NEW REVISION (${targetVersionLabel}):` },
          targetPart,
          {
            type: 'text',
            text: `Compare ${baseVersionLabel} to ${targetVersionLabel} and return summary, added, removed, amended, and impactLevel (low, medium, high).`,
          },
        ],
        jsonSchema: DIFF_SCHEMA,
      });

      const raw = this.parseJsonOutput<{
        summary: string;
        added: string[];
        removed: string[];
        amended: string[];
        impactLevel: 'low' | 'medium' | 'high';
      }>(aiRes.text);
      const payload = { ...raw, baseVersionLabel, targetVersionLabel };

      const generatedAt = await this.writeCachedArtifact(db, {
        tenantId: auth.tenantId,
        documentId,
        versionId: targetFile.version_id,
        comparedVersionId: baseFile.version_id,
        artifactKind: 'revision_diff',
        fileSha256: combinedSha,
        payload,
        actorUserId: auth.actorUserId,
      });
      await this.logUsage(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        feature: 'diff',
        documentIds: [documentId],
        inputTokens: aiRes.inputTokens,
        outputTokens: aiRes.outputTokens,
        outcome: 'success',
      });
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'ai.diff.generated',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          base_version_id: baseFile.version_id,
          target_version_id: targetFile.version_id,
          model: aiRes.modelName,
        },
      });

      return { ...payload, cached: false, modelName: aiRes.modelName, generatedAt };
    });
  }

  async askDocstor(
    principal: AuthenticatedPrincipal,
    input: AskDocstorInput,
  ): Promise<AiAskResponse> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const settings = await this.assertAiAllowed(
        db,
        auth.tenantId,
        auth.actorUserId,
        'ask',
        [],
        undefined,
        true,
      );

      const { visibility } = await this.access.buildVisibilityContext(db, auth);
      // Metadata access alone must never send document excerpts to the provider.
      const visPred = sql`${buildAuthorisedDocumentPredicate(visibility, 'd', 'cls')}
        AND ${previewScope(auth)}`;
      const limit = Math.min(8, input.maxSources ?? 5);

      const history = (input.history ?? []).slice(-8);
      const recentUserQuestions = history
        .filter((m) => m.role === 'user')
        .slice(-2)
        .map((m) => m.content);
      const retrievalText = [...recentUserQuestions, input.question].join(' ');
      const terms = extractSearchTerms(retrievalText);
      const orQuery = buildOrTsQuery(terms);

      type SourceRow = {
        document_id: string;
        reference: string;
        title: string;
        classification_label: string;
        excerpt: string;
      };
      let sources: SourceRow[] = [];

      // Pass 1: OR-ranked full-text search across indexed content chunks.
      if (orQuery) {
        const chunkRes = await db.execute(sql`
          SELECT d.id AS document_id, d.reference, d.title,
                 cls.label AS classification_label,
                 c.content AS excerpt,
                 ts_rank_cd(c.search_vector, to_tsquery('english', ${orQuery}::text)) AS rank_score
          FROM app.document_content_chunks c
          JOIN app.documents d ON d.tenant_id = c.tenant_id AND d.id = c.document_id
          JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
          WHERE c.tenant_id = ${auth.tenantId}::uuid
            AND d.lifecycle_status = 'effective'
            AND c.version_id = d.effective_version_id
            AND cls.security_rank <= ${Number(settings.max_classification_rank)}::integer
            AND (${input.companyId ?? null}::uuid IS NULL OR d.company_id = ${input.companyId ?? null}::uuid)
            AND ${visPred}
            AND c.search_vector @@ to_tsquery('english', ${orQuery}::text)
          ORDER BY rank_score DESC
          LIMIT ${limit}::integer
        `);
        sources = chunkRes.rows as unknown as SourceRow[];
      }

      // Pass 2: Metadata OR full-text search (title, description, keywords, category, reference).
      if (sources.length === 0 && orQuery) {
        const metaRes = await db.execute(sql`
          SELECT d.id AS document_id, d.reference, d.title,
                 cls.label AS classification_label,
                 COALESCE(first_chunk.content, NULLIF(d.description, ''), d.title) AS excerpt
          FROM app.documents d
          JOIN app.document_categories cat ON cat.tenant_id = d.tenant_id AND cat.id = d.category_id
          JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
          LEFT JOIN LATERAL (
            SELECT c.content FROM app.document_content_chunks c
            WHERE c.tenant_id = d.tenant_id AND c.document_id = d.id
              AND c.version_id = d.effective_version_id
            ORDER BY c.chunk_index ASC
            LIMIT 1
          ) first_chunk ON true
          WHERE d.tenant_id = ${auth.tenantId}::uuid
            AND d.lifecycle_status = 'effective'
            AND cls.security_rank <= ${Number(settings.max_classification_rank)}::integer
            AND (${input.companyId ?? null}::uuid IS NULL OR d.company_id = ${input.companyId ?? null}::uuid)
            AND ${visPred}
            AND to_tsvector('english', d.title || ' ' || COALESCE(d.description, '') || ' ' || array_to_string(d.keywords, ' ') || ' ' || cat.name || ' ' || d.reference)
                @@ to_tsquery('english', ${orQuery}::text)
          LIMIT ${limit}::integer
        `);
        sources = metaRes.rows as unknown as SourceRow[];
      }

      // Pass 3: Broad authorised effective overview fallback (so general questions still ground cleanly).
      if (sources.length === 0) {
        const broadRes = await db.execute(sql`
          SELECT d.id AS document_id, d.reference, d.title,
                 cls.label AS classification_label,
                 COALESCE(first_chunk.content, NULLIF(d.description, ''), d.title) AS excerpt
          FROM app.documents d
          JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
          LEFT JOIN LATERAL (
            SELECT c.content FROM app.document_content_chunks c
            WHERE c.tenant_id = d.tenant_id AND c.document_id = d.id
              AND c.version_id = d.effective_version_id
            ORDER BY c.chunk_index ASC
            LIMIT 1
          ) first_chunk ON true
          WHERE d.tenant_id = ${auth.tenantId}::uuid
            AND d.lifecycle_status = 'effective'
            AND cls.security_rank <= ${Number(settings.max_classification_rank)}::integer
            AND (${input.companyId ?? null}::uuid IS NULL OR d.company_id = ${input.companyId ?? null}::uuid)
            AND ${visPred}
          ORDER BY d.updated_at DESC
          LIMIT ${limit}::integer
        `);
        sources = broadRes.rows as unknown as SourceRow[];
      }

      if (sources.length === 0) {
        return {
          answer:
            'No authorised effective documents within the workspace AI classification limit matched your question.',
          grounded: false,
          citations: [],
          modelName: this.gemini.getModelName(),
          answeredAt: new Date().toISOString(),
        };
      }

      const contextText = sources
        .map(
          (s, i) =>
            `[Source ${i + 1}] id=${s.document_id} | ref=${s.reference} | title="${s.title}"\n${s.excerpt}`,
        )
        .join('\n\n---\n\n');

      const historyBlock =
        history.length > 0
          ? `RECENT CONVERSATION:\n${history
              .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
              .join('\n')}\n\n`
          : '';

      const aiRes = await this.gemini.createInteraction({
        systemInstruction:
          'You are Ask Docstor, an enterprise Q&A assistant in a multi-turn conversation. Use RECENT CONVERSATION only to resolve follow-up references (such as pronouns or brief questions). Ground every factual claim strictly in AUTHORISED EFFECTIVE SOURCES. If the sources do not contain the answer, say so honestly. Include citedDocumentIds using only exact id values from AUTHORISED EFFECTIVE SOURCES.',
        input: [
          {
            type: 'text',
            text: `${historyBlock}AUTHORISED EFFECTIVE SOURCES:\n\n${contextText}\n\nCURRENT QUESTION: ${input.question}`,
          },
        ],
        jsonSchema: ASK_SCHEMA,
      });

      const parsed = this.parseJsonOutput<{ answer: string; citedDocumentIds: string[] }>(
        aiRes.text,
      );
      const allowedSourceMap = new Map<string, AiAskCitation>();
      for (const s of sources) {
        if (!allowedSourceMap.has(s.document_id)) {
          allowedSourceMap.set(s.document_id, {
            documentId: s.document_id,
            reference: s.reference,
            title: s.title,
            classificationLabel: s.classification_label,
            excerpt: s.excerpt.slice(0, 240),
          });
        }
      }
      const citations = (parsed.citedDocumentIds ?? [])
        .map((id) => allowedSourceMap.get(id))
        .filter((c): c is AiAskCitation => Boolean(c));

      const uniqueDocIds = Array.from(allowedSourceMap.keys());
      await this.logUsage(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        feature: 'ask',
        documentIds: uniqueDocIds,
        inputTokens: aiRes.inputTokens,
        outputTokens: aiRes.outputTokens,
        outcome: 'success',
      });
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'ai.ask.queried',
        targetEntityType: 'tenant',
        targetEntityId: auth.tenantId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          source_count: uniqueDocIds.length,
          history_turns: history.length,
          model: aiRes.modelName,
        },
      });

      return {
        answer: parsed.answer,
        grounded: citations.length > 0,
        citations:
          citations.length > 0 ? citations : Array.from(allowedSourceMap.values()).slice(0, 3),
        modelName: aiRes.modelName,
        answeredAt: new Date().toISOString(),
      };
    });
  }
}
