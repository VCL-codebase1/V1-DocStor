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
   * upload session. Idempotent across retries and duplicate completion requests.
   */
  async processUploadSession(params: {
    tenantId: string;
    actorUserId: string;
    uploadSessionId: string;
    correlationId: string;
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

        if (file.processing_status === 'available' || file.processing_status === 'failed') {
          return { alreadyFinal: true as const, session, file, jobId: null as string | null };
        }

        const jobId = await dbEnqueueDocumentJob(db, {
          tenantId: params.tenantId,
          jobType: 'process_upload',
          idempotencyKey: `process_upload:${session.id}`,
          payload: { uploadSessionId: session.id, fileId: file.id, documentId: file.document_id },
        });
        await db.execute(sql`
          UPDATE app.document_processing_jobs
          SET status = 'processing', attempts = attempts + 1, locked_at = now(), updated_at = now()
          WHERE tenant_id = ${params.tenantId}::uuid AND id = ${jobId}::uuid
        `);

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
        return { alreadyFinal: false as const, session, file, jobId };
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

    const { session, file } = context;
    const quarantineBucket = this.storage.getQuarantineBucket();
    const permanentBucket = this.storage.getPermanentBucket();

    const buffer = await this.storage.downloadObjectBuffer(quarantineBucket, session.object_key);
    if (!buffer) {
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
      await this.databaseService.withTenantContext(
        params.tenantId,
        async (db) => {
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
            SET status = 'completed',
                completed_at = now(),
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${session.id}::uuid
          `);
          if (context.jobId) {
            await db.execute(sql`
              UPDATE app.document_processing_jobs
              SET status = 'completed', completed_at = now(), locked_at = NULL, updated_at = now()
              WHERE tenant_id = ${params.tenantId}::uuid AND id = ${context.jobId}::uuid
            `);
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

    try {
      await this.databaseService.withTenantContext(
        params.tenantId,
        async (db) => {
          await dbCommitStorageReservation(
            db,
            params.tenantId,
            session.id,
            validation.actualSizeBytes,
          );
          await db.execute(sql`
            UPDATE app.document_files
            SET bucket_name = ${permanentBucket}::text,
                processing_status = 'available',
                scan_status = ${scanResult.outcome}::text,
                scan_engine = ${scanResult.engine}::text,
                scan_message = ${scanResult.message}::text,
                is_promoted = true,
                processed_at = now(),
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${file.id}::uuid
          `);
          await db.execute(sql`
            UPDATE app.upload_sessions
            SET status = 'completed',
                completed_at = now(),
                updated_at = now()
            WHERE tenant_id = ${params.tenantId}::uuid AND id = ${session.id}::uuid
          `);
          if (context.jobId) {
            await db.execute(sql`
              UPDATE app.document_processing_jobs
              SET status = 'completed', completed_at = now(), locked_at = NULL, updated_at = now()
              WHERE tenant_id = ${params.tenantId}::uuid AND id = ${context.jobId}::uuid
            `);
          }
          await dbRecordTenantAuditEvent(db, {
            tenantId: params.tenantId,
            actorUserId: params.actorUserId,
            eventType: 'document.file.available',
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
            },
          });
        },
        params.actorUserId,
      );
    } catch (error) {
      this.logger.error(
        `DB finalisation failed after promotion for file ${file.id}: ${(error as Error).message}`,
      );
      throw error;
    }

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
          SET status = 'failed', last_error = ${params.reason}::text, locked_at = NULL, updated_at = now()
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

  async expireAbandonedSessionsForTenant(tenantId: string, actorUserId: string): Promise<number> {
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
