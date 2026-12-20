import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:net';
import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../src/config/env.schema.js';
import type { AuthenticatedPrincipal } from '../src/modules/auth/auth.types.js';
import type { DatabaseService } from '../src/modules/database/database.service.js';
import type { DocumentAccessService } from '../src/modules/documents/document-access.service.js';
import { DocumentProcessingService } from '../src/modules/documents/document-processing.service.js';
import { FileValidationService } from '../src/modules/documents/file-validation.service.js';
import { MalwareScannerService } from '../src/modules/documents/malware-scanner.service.js';
import {
  SupabaseStorageService,
  type DocumentStoragePort,
} from '../src/modules/documents/supabase-storage.service.js';
import { UploadsFilesService } from '../src/modules/documents/uploads-files.service.js';
import type { TenantScopeService } from '../src/modules/tenant-admin/tenant-scope.service.js';

const CLAMD_HOST = process.env.CLAMD_HOST ?? '127.0.0.1';
const CLAMD_PORT = Number(process.env.CLAMD_PORT ?? 3310);

function makeConfig(overrides: Partial<ApiEnv> = {}): ConfigService<ApiEnv, true> {
  const values: Record<string, unknown> = {
    APP_ENV: 'development',
    NODE_ENV: 'test',
    SUPABASE_STORAGE_QUARANTINE_BUCKET: 'document-quarantine',
    SUPABASE_STORAGE_FILES_BUCKET: 'document-files',
    MAX_UPLOAD_FILE_BYTES: 52_428_800,
    UPLOAD_SESSION_TTL_MINUTES: 15,
    SIGNED_URL_TTL_SECONDS: 60,
    HIGHLY_RESTRICTED_SIGNED_URL_TTL_SECONDS: 30,
    CLAMD_HOST,
    CLAMD_PORT,
    CLAMD_TIMEOUT_MS: 15_000,
    ALLOW_SYNTHETIC_FIXTURE_VERIFICATION: false,
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService<ApiEnv, true>;
}

// Construct standard EICAR test string dynamically in memory (never written contiguously to disk).
function buildEicarBuffer(): Buffer {
  const partA = ['X5O', '!P%', '@AP', '[4\\', 'PZX', '54(', 'P^)', '7CC', ')7}', '$'].join('');
  const partB = ['EICAR', '-', 'STANDARD', '-', 'ANTIVIRUS', '-', 'TEST', '-', 'FILE'].join('');
  const partC = ['!', '$H', '+H', '*'].join('');
  return Buffer.from(partA + partB + partC, 'ascii');
}

// Minimal valid 1x1 PNG image buffer.
const CLEAN_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const CLEAN_PDF_BUFFER = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'ascii');

function createPipelineHarness(params: {
  extension: 'pdf' | 'png' | 'txt';
  mimeType: string;
  filename: string;
  buffer: Buffer;
  scannerConfig?: Partial<ApiEnv>;
}) {
  const quarantine = new Map<string, Buffer>();
  const permanent = new Map<string, Buffer>();
  const key = 't/d/v/f';
  quarantine.set(key, params.buffer);

  const fileRow = {
    id: '00000000-0000-4000-8000-000000000010',
    tenant_id: '00000000-0000-4000-8000-000000000001',
    document_id: '00000000-0000-4000-8000-000000000002',
    version_id: '00000000-0000-4000-8000-000000000003',
    bucket_name: 'document-quarantine',
    object_key: key,
    original_filename: params.filename,
    file_extension: params.extension,
    declared_mime_type: params.mimeType,
    detected_mime_type: null as string | null,
    declared_size_bytes: String(params.buffer.length),
    actual_size_bytes: null as string | null,
    sha256_checksum: null as string | null,
    processing_status: 'pending',
    scan_status: 'pending',
    scan_engine: null as string | null,
    scan_message: null as string | null,
    is_promoted: false,
  };
  const sessionRow = {
    id: '00000000-0000-4000-8000-000000000020',
    tenant_id: fileRow.tenant_id,
    document_id: fileRow.document_id,
    version_id: fileRow.version_id,
    file_id: fileRow.id,
    bucket_name: 'document-quarantine',
    object_key: key,
    status: 'initiated',
  };
  const jobState = {
    id: '00000000-0000-4000-8000-000000000030',
    status: 'pending',
    attempts: 0,
    max_attempts: 3,
  };

  const storagePort: DocumentStoragePort = {
    isConfigured: () => true,
    getQuarantineBucket: () => 'document-quarantine',
    getPermanentBucket: () => 'document-files',
    createSignedUploadUrl: async () => ({
      signedUrl: 'https://example.test/up',
      token: 't',
      path: key,
    }),
    downloadObjectBuffer: async (bucket, objKey) =>
      (bucket === 'document-quarantine' ? quarantine : permanent).get(objKey) ?? null,
    uploadObjectBuffer: async (bucket, objKey, buf) => {
      (bucket === 'document-quarantine' ? quarantine : permanent).set(objKey, buf);
    },
    deleteObject: async (bucket, objKey) => {
      (bucket === 'document-quarantine' ? quarantine : permanent).delete(objKey);
    },
    createSignedDownloadUrl: async () => 'https://example.test/dl',
  };

  const db = {
    execute: async (query: { queryChunks?: unknown[] }) => {
      const text = JSON.stringify(query);
      if (text.includes('FROM app.upload_sessions')) return { rows: [sessionRow] };
      if (text.includes('FROM app.document_files')) return { rows: [fileRow] };
      if (text.includes('INSERT INTO app.document_processing_jobs')) {
        return { rows: [{ id: jobState.id }] };
      }
      if (text.includes('UPDATE app.document_processing_jobs')) {
        if (text.includes('attempts = attempts + 1')) {
          jobState.status = 'processing';
          jobState.attempts += 1;
          return { rows: [{ attempts: jobState.attempts, max_attempts: jobState.max_attempts }] };
        }
        if (text.includes("status = 'pending'")) jobState.status = 'pending';
        else if (text.includes("status = 'completed'")) jobState.status = 'completed';
        else if (text.includes("status = 'failed'")) jobState.status = 'failed';
        return { rows: [] };
      }
      if (text.includes("processing_status = 'available'")) {
        fileRow.processing_status = 'available';
        fileRow.is_promoted = true;
      } else if (text.includes("processing_status = 'quarantined'")) {
        fileRow.processing_status = 'quarantined';
      } else if (text.includes("processing_status = 'failed'")) {
        fileRow.processing_status = 'failed';
      }
      return { rows: [] };
    },
  };

  const dbService = {
    withTenantContext: async (_tid: string, fn: (c: typeof db) => Promise<unknown>) => fn(db),
  } as unknown as DatabaseService;

  const cfg = makeConfig(params.scannerConfig);
  const storage = new SupabaseStorageService(cfg, storagePort);
  const validator = new FileValidationService(cfg);
  const scanner = new MalwareScannerService(cfg);
  const service = new DocumentProcessingService(dbService, storage, validator, scanner);

  return { service, storage, scanner, quarantine, permanent, fileRow, sessionRow, jobState, db };
}

describe('Live ClamAV 1.5.5 Malware Scanning Verification (PROMPT-007A Section 3)', () => {
  it('connects to live clamd daemon over localhost TCP, answers PING, and reports version 1.5.5', async () => {
    const scanner = new MalwareScannerService(makeConfig());
    expect(scanner.isConfigured()).toBe(true);
    expect(await scanner.ping()).toBe(true);
    const version = await scanner.getVersion();
    expect(version).toMatch(/ClamAV 1\.5\.5/i);
  });

  it('scans a clean synthetic PDF as clean and promotes it to permanent private storage', async () => {
    const h = createPipelineHarness({
      extension: 'pdf',
      mimeType: 'application/pdf',
      filename: 'clean-policy.pdf',
      buffer: CLEAN_PDF_BUFFER,
    });
    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'clam-clean-pdf',
    });
    expect(out.processingStatus).toBe('available');
    expect(out.scanStatus).toBe('clean');
    expect(out.scanEngine).toBe('clamav-tcp');
    expect(h.permanent.has('t/d/v/f')).toBe(true);
    expect(h.quarantine.has('t/d/v/f')).toBe(false);
    expect(h.jobState.status).toBe('completed');
  });

  it('scans a clean synthetic PNG image as clean and promotes it to permanent private storage', async () => {
    const h = createPipelineHarness({
      extension: 'png',
      mimeType: 'image/png',
      filename: 'clean-image.png',
      buffer: CLEAN_PNG_BUFFER,
    });
    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'clam-clean-png',
    });
    expect(out.processingStatus).toBe('available');
    expect(out.scanStatus).toBe('clean');
    expect(out.scanEngine).toBe('clamav-tcp');
    expect(h.permanent.has('t/d/v/f')).toBe(true);
    expect(h.quarantine.has('t/d/v/f')).toBe(false);
  });

  it('detects standard EICAR test string in memory, quarantines it, and never promotes', async () => {
    const eicar = buildEicarBuffer();
    const h = createPipelineHarness({
      extension: 'txt',
      mimeType: 'text/plain',
      filename: 'eicar-test.txt',
      buffer: eicar,
    });
    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'clam-eicar',
    });
    expect(out.processingStatus).toBe('quarantined');
    expect(out.scanStatus).toBe('infected');
    expect(out.scanEngine).toBe('clamav-tcp');
    expect(out.scanMessage).toMatch(/Eicar|FOUND/i);
    expect(h.permanent.size).toBe(0);
    expect(h.quarantine.has('t/d/v/f')).toBe(true);
    expect(h.jobState.status).toBe('completed');
  });

  it('fails closed (quarantined + job rescheduled) when scanner daemon is unreachable', async () => {
    const h = createPipelineHarness({
      extension: 'pdf',
      mimeType: 'application/pdf',
      filename: 'offline.pdf',
      buffer: CLEAN_PDF_BUFFER,
      scannerConfig: { CLAMD_HOST: '127.0.0.1', CLAMD_PORT: 3319 },
    });
    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'clam-offline',
    });
    expect(out.processingStatus).toBe('quarantined');
    expect(out.scanStatus).toBe('scanner_unavailable');
    expect(h.permanent.size).toBe(0);
    expect(h.jobState.status).toBe('pending');
  });

  it('fails closed (quarantined) when scanner daemon times out', async () => {
    let hungServer: Server | null = null;
    const sockets = new Set<import('node:net').Socket>();
    const hungPort = await new Promise<number>((resolve) => {
      hungServer = createServer((sock) => {
        sockets.add(sock);
        sock.on('close', () => sockets.delete(sock));
        // Intentionally hold connection open with no reply to test timeout enforcement.
      });
      hungServer.listen(0, '127.0.0.1', () => {
        const addr = hungServer!.address();
        resolve(typeof addr === 'object' && addr ? addr.port : 0);
      });
    });

    try {
      const h = createPipelineHarness({
        extension: 'pdf',
        mimeType: 'application/pdf',
        filename: 'timeout.pdf',
        buffer: CLEAN_PDF_BUFFER,
        scannerConfig: { CLAMD_HOST: '127.0.0.1', CLAMD_PORT: hungPort, CLAMD_TIMEOUT_MS: 800 },
      });
      const out = await h.service.processUploadSession({
        tenantId: h.fileRow.tenant_id,
        actorUserId: '00000000-0000-4000-8000-000000000099',
        uploadSessionId: h.sessionRow.id,
        correlationId: 'clam-timeout',
      });
      expect(out.processingStatus).toBe('quarantined');
      expect(out.scanStatus).toBe('error');
      expect(out.scanMessage).toMatch(/timed out/i);
      expect(h.permanent.size).toBe(0);
    } finally {
      for (const sock of sockets) sock.destroy();
      await new Promise<void>((resolve) => {
        if (!hungServer) return resolve();
        hungServer.close(() => resolve());
      });
    }
  }, 10_000);

  it('recovers and promotes a quarantined file safely once live clamd is reachable again', async () => {
    const h = createPipelineHarness({
      extension: 'pdf',
      mimeType: 'application/pdf',
      filename: 'retry-recovery.pdf',
      buffer: CLEAN_PDF_BUFFER,
      scannerConfig: { CLAMD_HOST: '127.0.0.1', CLAMD_PORT: 3319 },
    });
    const first = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'clam-recover-1',
    });
    expect(first.processingStatus).toBe('quarantined');
    expect(first.scanStatus).toBe('scanner_unavailable');

    // Switch to live running clamd and re-process safely.
    const liveCfg = makeConfig();
    const recoveredService = new DocumentProcessingService(
      {
        withTenantContext: async (_tid: string, fn: (c: typeof h.db) => Promise<unknown>) =>
          fn(h.db),
      } as unknown as DatabaseService,
      h.storage,
      new FileValidationService(liveCfg),
      new MalwareScannerService(liveCfg),
    );
    const second = await recoveredService.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'clam-recover-2',
      claimedJob: { id: h.jobState.id, attempts: 2, maxAttempts: 3 },
    });
    expect(second.processingStatus).toBe('available');
    expect(second.scanStatus).toBe('clean');
    expect(h.permanent.has('t/d/v/f')).toBe(true);
    expect(h.quarantine.has('t/d/v/f')).toBe(false);
  });

  it('rejects retrieval (preview and download) for unverified and quarantined files', async () => {
    for (const status of ['pending', 'quarantined'] as const) {
      const mockDb = {
        execute: async (query: { queryChunks?: unknown[] }) => {
          const text = JSON.stringify(query);
          if (text.includes('FROM app.documents')) {
            return {
              rows: [
                {
                  id: 'doc-1',
                  classification_rank: 2,
                  classification_code: 'internal',
                  classification_label: 'Internal',
                  ownership_scope: 'tenant',
                },
              ],
            };
          }
          if (text.includes('FROM app.document_files')) {
            return {
              rows: [
                {
                  id: 'file-1',
                  document_id: 'doc-1',
                  processing_status: status,
                  is_promoted: false,
                },
              ],
            };
          }
          return { rows: [] };
        },
      };
      const mockScope = {
        runInTenant: async (_p: unknown, fn: (db: unknown, auth: unknown) => Promise<unknown>) =>
          fn(mockDb, {
            tenantId: '00000000-0000-4000-8000-000000000001',
            actorUserId: '00000000-0000-4000-8000-000000000099',
            correlationId: 'ret-deny',
          }),
      } as unknown as TenantScopeService;
      const mockAccess = {
        resolveActorMembershipId: async () => 'mem-1',
        assertDocumentAccess: async () => undefined,
      } as unknown as DocumentAccessService;

      const cfg = makeConfig();
      const uploads = new UploadsFilesService(
        mockScope,
        mockAccess,
        new SupabaseStorageService(cfg),
        new FileValidationService(cfg),
        {} as DocumentProcessingService,
        cfg,
      );

      await expect(
        uploads.streamAuthorizedFile({} as AuthenticatedPrincipal, 'doc-1', 'file-1', 'inline'),
      ).rejects.toThrow(ForbiddenException);
      await expect(
        uploads.authorizeDownload({} as AuthenticatedPrincipal, 'doc-1', 'file-1'),
      ).rejects.toThrow(ForbiddenException);
    }

    // Confirm scanner helper handles oversized buffer check without opening network socket.
    const scanner = new MalwareScannerService(makeConfig({ MAX_UPLOAD_FILE_BYTES: 1024 }));
    const big = Buffer.alloc(2048, 0x41);
    const sha = createHash('sha256').update(big).digest('hex');
    const oversized = await scanner.scanBuffer(big, sha);
    expect(oversized.outcome).toBe('error');
    expect(oversized.engine).toBe('clamav-stream-limit');
  });
});
