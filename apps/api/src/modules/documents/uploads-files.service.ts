import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  FileDownloadCapabilityResponse,
  FileProcessingStatus,
  FileScanStatus,
  InitiateUploadInput,
  InitiateUploadResponse,
  UploadSessionStatus,
  UploadSessionStatusResponse,
} from '@v1-docstor/contracts';
import {
  dbGetDocumentById,
  dbRecordTenantAuditEvent,
  dbTouchPersonalDocument,
  dbReleaseStorageReservation,
  dbReserveTenantStorage,
  sql,
  type DbDocumentFileRow,
  type DbUploadSessionRow,
} from '@v1-docstor/database';
import { randomUUID } from 'node:crypto';
import type { ApiEnv } from '../../config/env.schema.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from './document-access.service.js';
import { translateDocumentDbError } from './document-mappers.js';
import { DocumentProcessingService } from './document-processing.service.js';
import { FileValidationService, sanitizeDocumentFilename } from './file-validation.service.js';
import { buildImmutableObjectKey, SupabaseStorageService } from './supabase-storage.service.js';

@Injectable()
export class UploadsFilesService {
  private readonly sessionTtlMs: number;
  private readonly signedUrlTtlSeconds: number;
  private readonly highlyRestrictedTtlSeconds: number;

  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService)
    private readonly access: DocumentAccessService,
    @Inject(SupabaseStorageService)
    private readonly storage: SupabaseStorageService,
    @Inject(FileValidationService)
    private readonly validator: FileValidationService,
    @Inject(DocumentProcessingService)
    private readonly processing: DocumentProcessingService,
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
  ) {
    this.sessionTtlMs =
      configService.get('UPLOAD_SESSION_TTL_MINUTES', { infer: true }) * 60 * 1000;
    this.signedUrlTtlSeconds = configService.get('SIGNED_URL_TTL_SECONDS', { infer: true });
    this.highlyRestrictedTtlSeconds = configService.get(
      'HIGHLY_RESTRICTED_SIGNED_URL_TTL_SECONDS',
      { infer: true },
    );
  }

  async initiateUpload(
    principal: AuthenticatedPrincipal,
    input: InitiateUploadInput,
  ): Promise<InitiateUploadResponse> {
    if (!this.storage.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'STORAGE_NOT_CONFIGURED',
        message: 'Private object storage is not configured.',
      });
    }

    const preliminary = this.validator.validateMetadata({
      filename: input.filename,
      mimeType: input.mimeType,
      declaredSizeBytes: input.declaredSizeBytes,
    });
    if (!preliminary.ok || !preliminary.extension || !preliminary.canonicalMimeType) {
      throw new BadRequestException({
        code: 'INVALID_FILE_TYPE',
        message: preliminary.error ?? 'File type or size is not permitted.',
      });
    }

    const quarantineBucket = this.storage.getQuarantineBucket();

    const reserved = await this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, input.documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'upload', membershipId);

      const verRes = await db.execute(sql`
        SELECT id FROM app.document_versions
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND document_id = ${input.documentId}::uuid
          AND id = ${input.versionId}::uuid AND status='draft'
        LIMIT 1
      `);
      if (!verRes.rows[0]) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document version not found.' });
      }

      const fileId = randomUUID();
      const uploadSessionId = randomUUID();
      const expiresAt = new Date(Date.now() + this.sessionTtlMs);
      const objectKey = buildImmutableObjectKey({
        tenantId: auth.tenantId,
        documentId: input.documentId,
        versionId: input.versionId,
        fileId,
      });

      try {
        await db.execute(sql`
          INSERT INTO app.document_files (
            id, tenant_id, document_id, version_id, bucket_name, object_key,
            original_filename, file_extension, declared_mime_type, declared_size_bytes,
            processing_status, scan_status, uploaded_by_user_id
          )
          VALUES (
            ${fileId}::uuid,
            ${auth.tenantId}::uuid,
            ${input.documentId}::uuid,
            ${input.versionId}::uuid,
            ${quarantineBucket}::text,
            ${objectKey}::text,
            ${preliminary.sanitizedFilename}::text,
            ${preliminary.extension}::text,
            ${preliminary.canonicalMimeType}::text,
            ${input.declaredSizeBytes}::bigint,
            'pending',
            'pending',
            ${auth.actorUserId}::uuid
          )
        `);

        await db.execute(sql`
          INSERT INTO app.upload_sessions (
            id, tenant_id, document_id, version_id, file_id, bucket_name, object_key,
            declared_size_bytes, status, initiated_by_user_id, expires_at
          )
          VALUES (
            ${uploadSessionId}::uuid,
            ${auth.tenantId}::uuid,
            ${input.documentId}::uuid,
            ${input.versionId}::uuid,
            ${fileId}::uuid,
            ${quarantineBucket}::text,
            ${objectKey}::text,
            ${input.declaredSizeBytes}::bigint,
            'initiated',
            ${auth.actorUserId}::uuid,
            ${expiresAt.toISOString()}::timestamptz
          )
        `);

        await dbReserveTenantStorage(db, {
          tenantId: auth.tenantId,
          uploadSessionId,
          fileId,
          bytes: input.declaredSizeBytes,
          expiresAt,
        });

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.upload.initiated',
          targetEntityType: 'document_file',
          targetEntityId: fileId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            document_id: input.documentId,
            version_id: input.versionId,
            upload_session_id: uploadSessionId,
            declared_size_bytes: input.declaredSizeBytes,
            extension: preliminary.extension,
          },
        });

        return { uploadSessionId, fileId, objectKey, expiresAt, tenantId: auth.tenantId };
      } catch (err) {
        translateDocumentDbError(err, 'Unable to initiate upload session.');
      }
    });

    const signed = await this.storage.createSignedUploadUrl(quarantineBucket, reserved.objectKey);
    return {
      uploadSessionId: reserved.uploadSessionId,
      fileId: reserved.fileId,
      documentId: input.documentId,
      versionId: input.versionId,
      bucket: quarantineBucket,
      signedUploadUrl: signed.signedUrl,
      uploadToken: signed.token,
      objectPath: reserved.objectKey,
      expiresAt: reserved.expiresAt.toISOString(),
      maxBytes: Math.min(input.declaredSizeBytes, this.validator.getEffectiveMaxFileBytes()),
      processingStatus: 'pending',
    };
  }

  async getUploadStatus(
    principal: AuthenticatedPrincipal,
    uploadId: string,
  ): Promise<UploadSessionStatusResponse> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const res = await db.execute(sql`
        SELECT us.*, df.processing_status, df.scan_status, df.scan_engine, df.scan_message,
               df.actual_size_bytes, df.sha256_checksum
        FROM app.upload_sessions us
        INNER JOIN app.document_files df ON df.tenant_id = us.tenant_id AND df.id = us.file_id
        WHERE us.tenant_id = ${auth.tenantId}::uuid AND us.id = ${uploadId}::uuid
        LIMIT 1
      `);
      const row = res.rows[0] as
        | (DbUploadSessionRow & {
            processing_status: FileProcessingStatus;
            scan_status: FileScanStatus;
            scan_engine: string | null;
            scan_message: string | null;
            actual_size_bytes: string | null;
            sha256_checksum: string | null;
          })
        | undefined;
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Upload session not found.' });
      }
      if (row.initiated_by_user_id !== auth.actorUserId) {
        const membershipId = auth.membershipId;
        const doc = await dbGetDocumentById(db, auth.tenantId, row.document_id);
        if (!doc) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Upload session not found.' });
        }
        await this.access.assertDocumentAccess(db, auth, doc, 'read', membershipId);
      }
      return {
        uploadSessionId: row.id,
        fileId: row.file_id,
        documentId: row.document_id,
        versionId: row.version_id,
        sessionStatus: row.status as UploadSessionStatus,
        processingStatus: row.processing_status,
        scanStatus: row.scan_status,
        scanEngine: row.scan_engine,
        scanMessage: row.scan_message,
        declaredSizeBytes: String(row.declared_size_bytes),
        actualSizeBytes: row.actual_size_bytes !== null ? String(row.actual_size_bytes) : null,
        sha256Checksum: row.sha256_checksum,
        expiresAt: new Date(row.expires_at).toISOString(),
        completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
        failureReason: row.failure_reason,
      };
    });
  }

  async completeUpload(
    principal: AuthenticatedPrincipal,
    uploadId: string,
  ): Promise<UploadSessionStatusResponse> {
    const check = await this.scope.runInTenant(principal, async (db, auth) => {
      const sRes = await db.execute(sql`
        SELECT * FROM app.upload_sessions
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${uploadId}::uuid
        LIMIT 1
      `);
      const session = sRes.rows[0] as unknown as DbUploadSessionRow | undefined;
      if (!session) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Upload session not found.' });
      }
      if (session.initiated_by_user_id !== auth.actorUserId) {
        const membershipId = auth.membershipId;
        const doc = await dbGetDocumentById(db, auth.tenantId, session.document_id);
        if (!doc) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Upload session not found.' });
        }
        await this.access.assertDocumentAccess(db, auth, doc, 'upload', membershipId);
      }
      if (session.status === 'cancelled' || session.status === 'expired') {
        throw new ConflictException({
          code: 'UPLOAD_SESSION_EXPIRED',
          message: `Upload session is ${session.status} and cannot be completed.`,
        });
      }
      if (session.status === 'initiated' && new Date(session.expires_at).getTime() <= Date.now()) {
        await dbReleaseStorageReservation(db, auth.tenantId, session.id, 'expired');
        await db.execute(sql`
          UPDATE app.upload_sessions
          SET status = 'expired', failure_reason = 'Upload session expired.', updated_at = now()
          WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${session.id}::uuid
        `);
        throw new ConflictException({
          code: 'UPLOAD_SESSION_EXPIRED',
          message: 'Upload session expired before completion.',
        });
      }

      if (session.status === 'initiated') {
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.upload.completed',
          targetEntityType: 'document_file',
          targetEntityId: session.file_id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { upload_session_id: session.id, document_id: session.document_id },
        });
      }
      return {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        correlationId: auth.correlationId,
      };
    });

    await this.processing.processUploadSession({
      tenantId: check.tenantId,
      actorUserId: check.actorUserId,
      uploadSessionId: uploadId,
      correlationId: check.correlationId,
    });

    return this.getUploadStatus(principal, uploadId);
  }

  async cancelUpload(
    principal: AuthenticatedPrincipal,
    uploadId: string,
  ): Promise<UploadSessionStatusResponse> {
    const info = await this.scope.runInTenant(principal, async (db, auth) => {
      const sRes = await db.execute(sql`
        SELECT * FROM app.upload_sessions
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${uploadId}::uuid
        LIMIT 1
      `);
      const session = sRes.rows[0] as unknown as DbUploadSessionRow | undefined;
      if (!session) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Upload session not found.' });
      }
      if (session.initiated_by_user_id !== auth.actorUserId) {
        const membershipId = auth.membershipId;
        const doc = await dbGetDocumentById(db, auth.tenantId, session.document_id);
        if (!doc) {
          throw new NotFoundException({ code: 'NOT_FOUND', message: 'Upload session not found.' });
        }
        await this.access.assertDocumentAccess(db, auth, doc, 'upload', membershipId);
      }
      if (session.status !== 'initiated') {
        throw new ConflictException({
          code: 'UPLOAD_SESSION_INVALID',
          message: 'Only pending initiated upload sessions can be cancelled.',
        });
      }
      await dbReleaseStorageReservation(db, auth.tenantId, session.id, 'released');
      await db.execute(sql`
        UPDATE app.upload_sessions SET status = 'cancelled', updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${session.id}::uuid
      `);
      await db.execute(sql`
        UPDATE app.document_files SET processing_status = 'failed', scan_message = 'Upload cancelled by user.', updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${session.file_id}::uuid
      `);
      return session;
    });

    await this.storage.deleteObject(info.bucket_name, info.object_key);
    return this.getUploadStatus(principal, uploadId);
  }

  async streamAuthorizedFile(
    principal: AuthenticatedPrincipal,
    documentId: string,
    fileId: string,
    disposition: 'inline' | 'attachment',
  ): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
    const action = disposition === 'inline' ? 'preview' : 'download';
    const meta = await this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, action, membershipId);

      const fRes = await db.execute(sql`
        SELECT * FROM app.document_files
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND document_id = ${documentId}::uuid
          AND id = ${fileId}::uuid
          AND (EXISTS (SELECT FROM app.document_versions v WHERE v.tenant_id=app.document_files.tenant_id AND v.id=app.document_files.version_id AND v.status IN ('effective','superseded'))
            OR app.can_see_working_copy(tenant_id,document_id,${auth.membershipId}::uuid,version_id))
        LIMIT 1
      `);
      const file = fRes.rows[0] as unknown as DbDocumentFileRow | undefined;
      if (!file) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document file not found.' });
      }
      if (file.processing_status !== 'available' || !file.is_promoted) {
        throw new ForbiddenException({
          code:
            file.processing_status === 'quarantined' ? 'FILE_QUARANTINED' : 'FILE_NOT_AVAILABLE',
          message:
            file.processing_status === 'quarantined'
              ? 'This file is quarantined and cannot be previewed or downloaded.'
              : 'This file is not yet validated and available for retrieval.',
        });
      }

      if (
        disposition === 'inline' &&
        !['pdf', 'jpg', 'jpeg', 'png', 'txt', 'csv'].includes(file.file_extension)
      ) {
        throw new BadRequestException({
          code: 'INVALID_FILE_TYPE',
          message: `Inline preview is not supported for .${file.file_extension} files. Download the file instead.`,
        });
      }

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType:
          action === 'preview' ? 'document.preview.authorised' : 'document.download.authorised',
        targetEntityType: 'document_file',
        targetEntityId: file.id,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { document_id: documentId, delivery_mode: 'stream' },
      });

      await dbTouchPersonalDocument(db, auth.tenantId, membershipId, documentId);
      return file;
    });

    const buffer = await this.storage.downloadObjectBuffer(meta.bucket_name, meta.object_key);
    if (!buffer) {
      await this.scope.runInTenant(principal, async (db, auth) => {
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.file.missing_object',
          targetEntityType: 'document_file',
          targetEntityId: meta.id,
          outcome: 'failure',
          correlationId: auth.correlationId,
          metadata: { document_id: documentId, bucket: meta.bucket_name },
        });
      });
      throw new NotFoundException({
        code: 'FILE_OBJECT_MISSING',
        message: 'Stored object could not be retrieved from private storage.',
      });
    }
    return {
      buffer,
      contentType: meta.detected_mime_type ?? meta.declared_mime_type,
      filename: sanitizeDocumentFilename(meta.original_filename),
    };
  }

  async authorizeDownload(
    principal: AuthenticatedPrincipal,
    documentId: string,
    fileId: string,
  ): Promise<FileDownloadCapabilityResponse> {
    const meta = await this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'download', membershipId);

      const fRes = await db.execute(sql`
        SELECT * FROM app.document_files
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND document_id = ${documentId}::uuid
          AND id = ${fileId}::uuid
          AND (EXISTS (SELECT FROM app.document_versions v WHERE v.tenant_id=app.document_files.tenant_id AND v.id=app.document_files.version_id AND v.status IN ('effective','superseded'))
            OR app.can_see_working_copy(tenant_id,document_id,${auth.membershipId}::uuid,version_id))
        LIMIT 1
      `);
      const file = fRes.rows[0] as unknown as DbDocumentFileRow | undefined;
      if (!file) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document file not found.' });
      }
      if (file.processing_status !== 'available' || !file.is_promoted) {
        throw new ForbiddenException({
          code:
            file.processing_status === 'quarantined' ? 'FILE_QUARANTINED' : 'FILE_NOT_AVAILABLE',
          message:
            file.processing_status === 'quarantined'
              ? 'This file is quarantined and cannot be downloaded.'
              : 'This file is not available for download.',
        });
      }

      const isHighlyRestricted = Number(doc.classification_rank) >= 5;
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.download.authorised',
        targetEntityType: 'document_file',
        targetEntityId: file.id,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          document_id: documentId,
          delivery_mode: isHighlyRestricted ? 'stream_required' : 'signed_url',
          ttl_seconds: isHighlyRestricted
            ? this.highlyRestrictedTtlSeconds
            : this.signedUrlTtlSeconds,
        },
      });
      await dbTouchPersonalDocument(db, auth.tenantId, membershipId, documentId);
      return { doc, file, isHighlyRestricted };
    });

    const filename = sanitizeDocumentFilename(meta.file.original_filename);
    if (meta.isHighlyRestricted) {
      return {
        fileId: meta.file.id,
        documentId,
        filename,
        contentType: meta.file.detected_mime_type ?? meta.file.declared_mime_type,
        sizeBytes: String(meta.file.actual_size_bytes ?? meta.file.declared_size_bytes),
        deliveryMode: 'stream_required',
        downloadUrl: null,
        expiresInSeconds: null,
        revocationNotice:
          'Highly Restricted documents must be streamed through the authenticated API endpoint so access revocation applies immediately.',
      };
    }

    const url = await this.storage.createSignedDownloadUrl(
      meta.file.bucket_name,
      meta.file.object_key,
      this.signedUrlTtlSeconds,
      filename,
    );
    return {
      fileId: meta.file.id,
      documentId,
      filename,
      contentType: meta.file.detected_mime_type ?? meta.file.declared_mime_type,
      sizeBytes: String(meta.file.actual_size_bytes ?? meta.file.declared_size_bytes),
      deliveryMode: 'signed_url',
      downloadUrl: url,
      expiresInSeconds: this.signedUrlTtlSeconds,
      revocationNotice:
        'A signed download URL remains valid until expiry even if access is subsequently revoked.',
    };
  }
}
