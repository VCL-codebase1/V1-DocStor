import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AllowedDocumentExtension, FileProcessingStatus } from '@v1-docstor/contracts';
import {
  dbCommitStorageReservation,
  dbEnqueueDocumentJob,
  dbReconcileTenantStorage,
  dbRecordTenantAuditEvent,
  dbReleaseStorageReservation,
  sql,
  type DbDocumentFileRow,
  type DbUploadSessionRow,
} from '@v1-docstor/database';
import { DatabaseService } from '../database/database.service.js';
import { FileValidationService } from './file-validation.service.js';
import { MalwareScannerService } from './malware-scanner.service.js';
import { SupabaseStorageService } from './supabase-storage.service.js';

export interface ProcessUploadOutcome {
  processingStatus: FileProcessingStatus;
  scanStatus: string;
  scanEngine: string | null;
  scanMessage: string | null;
  actualSizeBytes: string | null;
  sha256Checksum: string | null;
}

export interface ClaimedJobContext {
  id: string;
  attempts: number;
  maxAttempts: number;
}

@Injectable()
export class DocumentProcessingService {
  private readonly logger = new Logger(DocumentProcessingService.name);

  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
    @Inject(SupabaseStorageService)
    private readonly storage: SupabaseStorageService,
    @Inject(FileValidationService)
    private readonly validator: FileValidationService,
    @Inject(MalwareScannerService)
    private readonly scanner: MalwareScannerService,
  ) {}

  /**
   * Executes the fail-closed validation -> malware scan -> promotion pipeline for a single
   * upload session. Idempotent across retries, stale-lock recovery, and duplicate completions.
   */
  async processUploadSession(params: {
    tenantId: string;
    actorUserId: string;
    uploadSessionId: string;
    correlationId: string;
    claimedJob?: ClaimedJobContext;
  }): Promise<ProcessUploadOutcome> {
    const context = await this.databaseService.withTenantContext(
      params.tenantId,
      async (db) => {
        const sRes = await db.execute(sql`
          SELECT * FROM app.upload_sessions
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.uploadSessionId}::uuid
          LIMIT 1
        `);
        const session = sRes.rows[0] as unknown as DbUploadSessionRow | undefined;
        if (!session) return null;

        const fRes = await db.execute(sql`
          SELECT * FROM app.document_files
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${session.file_id}::uuid
          LIMIT 1
        `);
        const file = fRes.rows[0] as unknown as DbDocumentFileRow | undefined;
        if (!file) return null;

        // Terminal states: available, failed, or confirmed infected quarantine are never re-scanned.
        const isTerminalQuarantine =
          file.processing_status === 'quarantined' && file.scan_status === 'infected';
        if (
          file.processing_status === 'available' ||
          file.processing_status === 'failed' ||
          isTerminalQuarantine
        ) {
          if (params.claimedJob) {
            await db.execute(sql`
              UPDATE app.document_processing_jobs
              SET status = 'completed', completed_at = now(), locked_at = NULL, locked_by = NULL, updated_at = now()
              WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.claimedJob.id}::uuid
            `);
          }
          return {
            alreadyFinal: true as const,
            session,
            file,
            jobId: null as string | null,
            attempts: params.claimedJob?.attempts ?? 1,
            maxAttempts: params.claimedJob?.maxAttempts ?? 3,
          };
        }

        let jobId = params.claimedJob?.id ?? null;
        let attempts = params.claimedJob?.attempts ?? 1;
        let maxAttempts = params.claimedJob?.maxAttempts ?? 3;

        if (!jobId) {
          jobId = await dbEnqueueDocumentJob(db, {
            tenantId: params.tenantId,
            jobType: 'process_upload',
            idempotencyKey: `process_upload:${session.id}`,
            payload: {
              uploadSessionId: session.id,
              fileId: file.id,
              documentId: file.document_id,
              actorUserId: params.actorUserId,
            },
          });
          const jRes = await db.execute(sql`
            UPDATE app.document_processing_jobs
            SET status = 'processing',
                attempts = attempts + 1,
                locked_at = now(),
                locked_by = 'api-inline',
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${jobId}::uuid
            RETURNING attempts, max_attempts
          `);
          const jRow = jRes.rows[0] as { attempts: number; max_attempts: number } | undefined;
          attempts = Number(jRow?.attempts ?? 1);
          maxAttempts = Number(jRow?.max_attempts ?? 3);
        }

        await db.execute(sql`
          UPDATE app.upload_sessions
          SET status = 'processing', updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${session.id}::uuid
        `);
        await db.execute(sql`
          UPDATE app.document_files
          SET processing_status = 'validating', uploaded_at = COALESCE(uploaded_at, now()), updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${file.id}::uuid
        `);
        return { alreadyFinal: false as const, session, file, jobId, attempts, maxAttempts };
      },
      params.actorUserId,
    );

    if (!context) {
      throw new Error('Upload session or file record not found.');
    }

    if (context.alreadyFinal) {
      return {
        processingStatus: context.file.processing_status as FileProcessingStatus,
        scanStatus: context.file.scan_status,
        scanEngine: context.file.scan_engine,
        scanMessage: context.file.scan_message,
        actualSizeBytes: context.file.actual_size_bytes,
        sha256Checksum: context.file.sha256_checksum,
      };
    }

    const { session, file, jobId, attempts, maxAttempts } = context;
    const quarantineBucket = this.storage.getQuarantineBucket();
    const permanentBucket = this.storage.getPermanentBucket();

    const buffer = await this.storage.downloadObjectBuffer(quarantineBucket, session.object_key);
    if (!buffer) {
      // Check for interrupted promotion: object already promoted to permanent storage.
      const recovered = await this.tryRecoverInterruptedPromotion({
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        session,
        file,
        jobId,
        permanentBucket,
        correlationId: params.correlationId,
      });
      if (recovered) return recovered;

      await this.markFailed({
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        sessionId: session.id,
        fileId: file.id,
        documentId: file.document_id,
        reason: 'Uploaded object could not be located in private quarantine storage.',
        correlationId: params.correlationId,
      });
      return {
        processingStatus: 'failed',
        scanStatus: 'error',
        scanEngine: null,
        scanMessage: 'Uploaded object missing from quarantine storage.',
        actualSizeBytes: null,
        sha256Checksum: null,
      };
    }

    const validation = this.validator.validateContent({
      buffer,
      expectedExtension: file.file_extension as AllowedDocumentExtension,
      declaredSizeBytes: Number(file.declared_size_bytes),
    });

    if (!validation.ok) {
      await this.storage.deleteObject(quarantineBucket, session.object_key);
      await this.markFailed({
        tenantId: params.tenantId,
        actorUserId: params.actorUserId,
        sessionId: session.id,
        fileId: file.id,
        documentId: file.document_id,
        reason: validation.error ?? 'File validation failed.',
        checksum: validation.sha256Checksum,
        actualSizeBytes: validation.actualSizeBytes,
        detectedMimeType: validation.detectedMimeType,
        correlationId: params.correlationId,
      });
      return {
        processingStatus: 'failed',
        scanStatus: 'error',
        scanEngine: 'file-validator',
        scanMessage: validation.error ?? 'File validation failed.',
        actualSizeBytes: String(validation.actualSizeBytes),
        sha256Checksum: validation.sha256Checksum,
      };
    }

    await this.databaseService.withTenantContext(
      params.tenantId,
      async (db) => {
        await db.execute(sql`
          UPDATE app.document_files
          SET processing_status = 'scanning',
              detected_mime_type = ${validation.detectedMimeType}::text,
              actual_size_bytes = ${validation.actualSizeBytes}::bigint,
              sha256_checksum = ${validation.sha256Checksum}::text,
              updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${file.id}::uuid
        `);
      },
      params.actorUserId,
    );

    const scanResult = await this.scanner.scanBuffer(buffer, validation.sha256Checksum);

    if (scanResult.outcome !== 'clean' && scanResult.outcome !== 'synthetic_fixture_verified') {
      const isInfected = scanResult.outcome === 'infected';
      const shouldRetry = !isInfected && attempts < maxAttempts;
      const backoffSeconds = Math.min(30 * attempts, 300);

      await this.databaseService.withTenantContext(
        params.tenantId,
        async (db) => {
          // Accounted quarantine storage prevents retained unverified/infected objects from bypassing quota.
          await dbCommitStorageReservation(
            db,
            params.tenantId,
            session.id,
            validation.actualSizeBytes,
          );
          await db.execute(sql`
            UPDATE app.document_files
            SET processing_status = 'quarantined',
                scan_status = ${scanResult.outcome}::text,
                scan_engine = ${scanResult.engine}::text,
                scan_message = ${scanResult.message}::text,
                is_promoted = false,
                processed_at = now(),
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${file.id}::uuid
          `);
          await db.execute(sql`
            UPDATE app.upload_sessions
            SET status = ${shouldRetry ? 'processing' : 'completed'}::text,
                completed_at = ${shouldRetry ? null : new Date().toISOString()}::timestamptz,
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${session.id}::uuid
          `);
          if (jobId) {
            if (isInfected) {
              await db.execute(sql`
                UPDATE app.document_processing_jobs
                SET status = 'completed',
                    completed_at = now(),
                    locked_at = NULL,
                    locked_by = NULL,
                    last_error = ${scanResult.message}::text,
                    updated_at = now()
                WHERE tenant_id = ${params.tenantId}::uuid AND id = ${jobId}::uuid
              `);
            } else if (shouldRetry) {
              await db.execute(sql`
                UPDATE app.document_processing_jobs
                SET status = 'pending',
                    locked_at = NULL,
                    locked_by = NULL,
                    run_after = now() + make_interval(secs => ${backoffSeconds}::integer),
                    last_error = ${scanResult.message}::text,
                    updated_at = now()
                WHERE tenant_id = ${params.tenantId}::uuid AND id = ${jobId}::uuid
              `);
            } else {
              await db.execute(sql`
                UPDATE app.document_processing_jobs
                SET status = 'failed',
                    locked_at = NULL,
                    locked_by = NULL,
                    last_error = ${scanResult.message}::text,
                    updated_at = now()
                WHERE tenant_id = ${params.tenantId}::uuid AND id = ${jobId}::uuid
              `);
            }
          }
          await dbRecordTenantAuditEvent(db, {
            tenantId: params.tenantId,
            actorUserId: params.actorUserId,
            eventType: 'document.file.quarantined',
            targetEntityType: 'document_file',
            targetEntityId: file.id,
            outcome: 'success',
            correlationId: params.correlationId,
            metadata: {
              document_id: file.document_id,
              scan_status: scanResult.outcome,
              scan_engine: scanResult.engine,
              actual_size_bytes: validation.actualSizeBytes,
              sha256: validation.sha256Checksum,
              retry_scheduled: shouldRetry,
              attempt: attempts,
              max_attempts: maxAttempts,
            },
          });
        },
        params.actorUserId,
      );

      return {
        processingStatus: 'quarantined',
        scanStatus: scanResult.outcome,
        scanEngine: scanResult.engine,
        scanMessage: scanResult.message,
        actualSizeBytes: String(validation.actualSizeBytes),
        sha256Checksum: validation.sha256Checksum,
      };
    }

    // Clean (or explicitly opted-in dev synthetic fixture) -> promote to private permanent bucket.
    const promotedMime = validation.detectedMimeType ?? file.declared_mime_type;
    await this.storage.uploadObjectBuffer(
      permanentBucket,
      session.object_key,
      buffer,
      promotedMime,
    );

    await this.finalisePromotion({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      sessionId: session.id,
      fileId: file.id,
      versionId: file.version_id,
      documentId: file.document_id,
      jobId,
      permanentBucket,
      actualSizeBytes: validation.actualSizeBytes,
      sha256Checksum: validation.sha256Checksum,
      scanOutcome: scanResult.outcome,
      scanEngine: scanResult.engine,
      scanMessage: scanResult.message,
      correlationId: params.correlationId,
    });

    await this.storage.deleteObject(quarantineBucket, session.object_key);

    return {
      processingStatus: 'available',
      scanStatus: scanResult.outcome,
      scanEngine: scanResult.engine,
      scanMessage: scanResult.message,
      actualSizeBytes: String(validation.actualSizeBytes),
      sha256Checksum: validation.sha256Checksum,
    };
  }

  private async tryRecoverInterruptedPromotion(params: {
    tenantId: string;
    actorUserId: string;
    session: DbUploadSessionRow;
    file: DbDocumentFileRow;
    jobId: string | null;
    permanentBucket: string;
    correlationId: string;
  }): Promise<ProcessUploadOutcome | null> {
    if (
      params.file.scan_status !== 'clean' &&
      params.file.scan_status !== 'synthetic_fixture_verified'
    ) {
      return null;
    }

    const permBuffer = await this.storage.downloadObjectBuffer(
      params.permanentBucket,
      params.session.object_key,
    );
    if (!permBuffer) return null;

    const checksum = createHash('sha256').update(permBuffer).digest('hex');
    if (params.file.sha256_checksum && params.file.sha256_checksum !== checksum) {
      this.logger.error(`Checksum mismatch during promotion recovery for file ${params.file.id}`);
      return null;
    }

    await this.finalisePromotion({
      tenantId: params.tenantId,
      actorUserId: params.actorUserId,
      sessionId: params.session.id,
      fileId: params.file.id,
      versionId: params.file.version_id,
      documentId: params.file.document_id,
      jobId: params.jobId,
      permanentBucket: params.permanentBucket,
      actualSizeBytes: permBuffer.length,
      sha256Checksum: checksum,
      scanOutcome: params.file.scan_status,
      scanEngine: params.file.scan_engine ?? 'recovery',
      scanMessage: 'Recovered interrupted promotion from verified permanent object.',
      correlationId: params.correlationId,
    });

    return {
      processingStatus: 'available',
      scanStatus: params.file.scan_status,
      scanEngine: params.file.scan_engine ?? 'recovery',
      scanMessage: 'Recovered interrupted promotion from verified permanent object.',
      actualSizeBytes: String(permBuffer.length),
      sha256Checksum: checksum,
    };
  }

  private async finalisePromotion(params: {
    tenantId: string;
    actorUserId: string;
    sessionId: string;
    fileId: string;
    versionId: string;
    documentId: string;
    jobId: string | null;
    permanentBucket: string;
    actualSizeBytes: number;
    sha256Checksum: string;
    scanOutcome: string;
    scanEngine: string;
    scanMessage: string;
    correlationId: string;
  }): Promise<void> {
    try {
      await this.databaseService.withTenantContext(
        params.tenantId,
        async (db) => {
          await dbCommitStorageReservation(
            db,
            params.tenantId,
            params.sessionId,
            params.actualSizeBytes,
          );
          await db.execute(sql`
            UPDATE app.document_files
            SET bucket_name = ${params.permanentBucket}::text,
                processing_status = 'available',
                scan_status = ${params.scanOutcome}::text,
                scan_engine = ${params.scanEngine}::text,
                scan_message = ${params.scanMessage}::text,
                is_promoted = true,
                processed_at = now(),
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.fileId}::uuid
          `);
          await db.execute(sql`
            UPDATE app.upload_sessions
            SET status = 'completed',
                completed_at = now(),
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.sessionId}::uuid
          `);
          if (params.jobId) {
            await db.execute(sql`
              UPDATE app.document_processing_jobs
              SET status = 'completed',
                  completed_at = now(),
                  locked_at = NULL,
                  locked_by = NULL,
                  updated_at = now()
              WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.jobId}::uuid
            `);
          }
          await dbRecordTenantAuditEvent(db, {
            tenantId: params.tenantId,
            actorUserId: params.actorUserId,
            eventType: 'document.file.available',
            targetEntityType: 'document_file',
            targetEntityId: params.fileId,
            outcome: 'success',
            correlationId: params.correlationId,
            metadata: {
              document_id: params.documentId,
              scan_status: params.scanOutcome,
              scan_engine: params.scanEngine,
              actual_size_bytes: params.actualSizeBytes,
              sha256: params.sha256Checksum,
            },
          });

          // Enqueue background AI indexing when the tenant opted in and doc is within AI ceiling.
          await db.execute(sql`
            INSERT INTO app.document_processing_jobs (
              tenant_id, job_type, idempotency_key, payload, run_after
            )
            SELECT ${params.tenantId}::uuid,
                   'index_document_ai',
                   ${'ai_index:' + params.fileId}::text,
                   ${JSON.stringify({
                     documentId: params.documentId,
                     versionId: params.versionId,
                     fileId: params.fileId,
                   })}::jsonb,
                   now()
            FROM app.tenant_ai_settings ais
            JOIN app.documents d ON d.tenant_id = ais.tenant_id AND d.id = ${params.documentId}::uuid
            JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
            WHERE ais.tenant_id = ${params.tenantId}::uuid
              AND ais.ai_enabled = true
              AND ais.auto_index_on_upload = true
              AND cls.security_rank <= ais.max_classification_rank
            ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
          `);

          const docRes = await db.execute(sql`
            SELECT document_type, lifecycle_status, effective_version_id
            FROM app.documents
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.documentId}::uuid
            FOR UPDATE
          `);
          const docRow = docRes.rows[0] as
            | {
                document_type: string;
                lifecycle_status: string;
                effective_version_id: string | null;
              }
            | undefined;
          if (
            docRow?.document_type === 'general' &&
            !['archived', 'withdrawn', 'expired'].includes(docRow.lifecycle_status)
          ) {
            const readyRes = await db.execute(sql`
              SELECT NOT EXISTS (
                SELECT 1
                FROM app.document_files
                WHERE tenant_id = ${params.tenantId}::uuid
                  AND version_id = ${params.versionId}::uuid
                  AND (NOT is_promoted OR processing_status <> 'available')
              ) AS all_ready
            `);
            const allReady = (readyRes.rows[0] as { all_ready?: boolean } | undefined)?.all_ready;
            if (allReady) {
              if (docRow.effective_version_id && docRow.effective_version_id !== params.versionId) {
                await db.execute(sql`
                  UPDATE app.document_versions
                  SET status = 'superseded'
                  WHERE tenant_id = ${params.tenantId}::uuid
                    AND id = ${docRow.effective_version_id}::uuid
                `);
              }
              await db.execute(sql`
                UPDATE app.document_versions
                SET status = 'effective'
                WHERE tenant_id = ${params.tenantId}::uuid
                  AND document_id = ${params.documentId}::uuid
                  AND id = ${params.versionId}::uuid
              `);
              await db.execute(sql`
                UPDATE app.documents
                SET lifecycle_status = 'effective',
                    effective_version_id = ${params.versionId}::uuid,
                    version = version + 1,
                    updated_at = now()
                WHERE tenant_id = ${params.tenantId}::uuid
                  AND id = ${params.documentId}::uuid
              `);
              await dbRecordTenantAuditEvent(db, {
                tenantId: params.tenantId,
                actorUserId: params.actorUserId,
                eventType: 'document.general.published',
                targetEntityType: 'document',
                targetEntityId: params.documentId,
                outcome: 'success',
                correlationId: params.correlationId,
                metadata: {
                  version_id: params.versionId,
                  file_id: params.fileId,
                  auto_published: true,
                },
              });
            }
          }
        },
        params.actorUserId,
      );
    } catch (error) {
      this.logger.error(
        `DB finalisation failed after promotion for file ${params.fileId}: ${(error as Error).message}`,
      );
      throw error;
    }
  }

  private async markFailed(params: {
    tenantId: string;
    actorUserId: string;
    sessionId: string;
    fileId: string;
    documentId: string;
    reason: string;
    checksum?: string;
    actualSizeBytes?: number;
    detectedMimeType?: string | null;
    correlationId: string;
  }): Promise<void> {
    await this.databaseService.withTenantContext(
      params.tenantId,
      async (db) => {
        await dbReleaseStorageReservation(db, params.tenantId, params.sessionId, 'released');
        await db.execute(sql`
          UPDATE app.document_files
          SET processing_status = 'failed',
              scan_status = 'error',
              scan_message = ${params.reason}::text,
              sha256_checksum = COALESCE(${params.checksum ?? null}::text, sha256_checksum),
              actual_size_bytes = COALESCE(${params.actualSizeBytes ?? null}::bigint, actual_size_bytes),
              detected_mime_type = COALESCE(${params.detectedMimeType ?? null}::text, detected_mime_type),
              processed_at = now(),
              updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.fileId}::uuid
        `);
        await db.execute(sql`
          UPDATE app.upload_sessions
          SET status = 'failed', failure_reason = ${params.reason}::text, updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${params.sessionId}::uuid
        `);
        await db.execute(sql`
          UPDATE app.document_processing_jobs
          SET status = 'failed',
              last_error = ${params.reason}::text,
              locked_at = NULL,
              locked_by = NULL,
              updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND idempotency_key = ${`process_upload:${params.sessionId}`}::text
        `);
        await dbRecordTenantAuditEvent(db, {
          tenantId: params.tenantId,
          actorUserId: params.actorUserId,
          eventType: 'document.file.validation_failed',
          targetEntityType: 'document_file',
          targetEntityId: params.fileId,
          outcome: 'failure',
          correlationId: params.correlationId,
          metadata: { document_id: params.documentId, reason: params.reason },
        });
      },
      params.actorUserId,
    );
  }

  async expireAbandonedSessionsForTenant(tenantId: string, actorUserId?: string): Promise<number> {
    const expired = await this.databaseService.withTenantContext(
      tenantId,
      async (db) => {
        const res = await db.execute(sql`
          SELECT id, file_id, bucket_name, object_key
          FROM app.upload_sessions
          WHERE tenant_id = ${tenantId}::uuid
            AND status = 'initiated'
            AND expires_at < now()
          FOR UPDATE SKIP LOCKED
        `);
        const rows = res.rows as unknown as Array<{
          id: string;
          file_id: string;
          bucket_name: string;
          object_key: string;
        }>;
        for (const row of rows) {
          await dbReleaseStorageReservation(db, tenantId, row.id, 'expired');
          await db.execute(sql`
            UPDATE app.upload_sessions
            SET status = 'expired', failure_reason = 'Upload session expired before completion.', updated_at = now()
            WHERE tenant_id = ${tenantId}::uuid AND id = ${row.id}::uuid
          `);
          await db.execute(sql`
            UPDATE app.document_files
            SET processing_status = 'failed', scan_message = 'Upload session expired.', updated_at = now()
            WHERE tenant_id = ${tenantId}::uuid AND id = ${row.file_id}::uuid AND processing_status = 'pending'
          `);
        }
        if (rows.length > 0) {
          await dbReconcileTenantStorage(db, tenantId);
        }
        return rows;
      },
      actorUserId,
    );

    for (const row of expired) {
      await this.storage.deleteObject(row.bucket_name, row.object_key);
    }
    return expired.length;
  }
}
