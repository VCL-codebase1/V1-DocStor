import { createHash } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.schema.js';
import type { DatabaseService } from '../database/database.service.js';
import { DocumentAccessService } from './document-access.service.js';
import { DocumentProcessingService } from './document-processing.service.js';
import { FileValidationService } from './file-validation.service.js';
import type { MalwareScannerPort } from './malware-scanner.service.js';
import { MalwareScannerService } from './malware-scanner.service.js';
import type { DocumentStoragePort } from './supabase-storage.service.js';
import { SupabaseStorageService } from './supabase-storage.service.js';

function createMockConfig(overrides: Partial<ApiEnv> = {}): ConfigService<ApiEnv, true> {
  const defaults = {
    APP_ENV: 'test',
    NODE_ENV: 'test',
    SUPABASE_STORAGE_QUARANTINE_BUCKET: 'document-quarantine',
    SUPABASE_STORAGE_FILES_BUCKET: 'document-files',
    CLAMD_PORT: 3310,
    CLAMD_TIMEOUT_MS: 5000,
    ALLOW_SYNTHETIC_FIXTURE_VERIFICATION: false,
    ...overrides,
  } as Record<string, unknown>;
  return {
    get: (key: string) => defaults[key],
  } as unknown as ConfigService<ApiEnv, true>;
}

function createInMemoryHarness(
  initialOutcome: 'clean' | 'infected' | 'scanner_unavailable' | 'error',
) {
  let scanOutcome = initialOutcome;
  const quarantine = new Map<string, Buffer>();
  const permanent = new Map<string, Buffer>();
  const jobState = {
    id: 'job-1',
    status: 'pending',
    attempts: 0,
    max_attempts: 3,
    last_error: null as string | null,
  };
  const fileRow = {
    id: '00000000-0000-4000-8000-000000000010',
    tenant_id: '00000000-0000-4000-8000-000000000001',
    document_id: '00000000-0000-4000-8000-000000000002',
    version_id: '00000000-0000-4000-8000-000000000003',
    bucket_name: 'document-quarantine',
    object_key: 't/d/v/f',
    original_filename: 'policy.pdf',
    file_extension: 'pdf',
    declared_mime_type: 'application/pdf',
    detected_mime_type: null as string | null,
    declared_size_bytes: '40',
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
    object_key: 't/d/v/f',
    status: 'initiated',
  };

  const storagePort: DocumentStoragePort = {
    isConfigured: () => true,
    getQuarantineBucket: () => 'document-quarantine',
    getPermanentBucket: () => 'document-files',
    createSignedUploadUrl: async () => ({
      signedUrl: 'https://example.test/up',
      token: 't',
      path: 't/d/v/f',
    }),
    downloadObjectBuffer: async (bucket, key) =>
      (bucket === 'document-quarantine' ? quarantine : permanent).get(key) ?? null,
    uploadObjectBuffer: async (bucket, key, buf) => {
      (bucket === 'document-quarantine' ? quarantine : permanent).set(key, buf);
    },
    deleteObject: async (bucket, key) => {
      (bucket === 'document-quarantine' ? quarantine : permanent).delete(key);
    },
    createSignedDownloadUrl: async () => 'https://example.test/dl',
  };

  const scannerPort: MalwareScannerPort = {
    isConfigured: () => scanOutcome !== 'scanner_unavailable',
    scanBuffer: async () => ({
      outcome: scanOutcome,
      engine: scanOutcome === 'scanner_unavailable' ? 'clamav-unconfigured' : 'mock-clamav',
      message: `Scan outcome: ${scanOutcome}`,
    }),
  };

  const executedSql: string[] = [];
  const db = {
    execute: async (query: { queryChunks?: unknown[] }) => {
      const text = JSON.stringify(query);
      executedSql.push(text);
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
        fileRow.scan_status = scanOutcome;
      } else if (text.includes("processing_status = 'quarantined'")) {
        fileRow.processing_status = 'quarantined';
        fileRow.scan_status = scanOutcome;
      } else if (text.includes("processing_status = 'failed'")) {
        fileRow.processing_status = 'failed';
      }
      return { rows: [] };
    },
  };

  const dbService = {
    withTenantContext: async (_tid: string, fn: (c: typeof db) => Promise<unknown>) => fn(db),
  } as unknown as DatabaseService;

  const cfg = createMockConfig();
  const service = new DocumentProcessingService(
    dbService,
    new SupabaseStorageService(cfg, storagePort),
    new FileValidationService(),
    new MalwareScannerService(cfg, scannerPort),
  );

  return {
    service,
    quarantine,
    permanent,
    fileRow,
    sessionRow,
    jobState,
    executedSql,
    setScanOutcome: (next: 'clean' | 'infected' | 'scanner_unavailable' | 'error') => {
      scanOutcome = next;
    },
  };
}

describe('DocumentProcessingService (PROMPT-007 fail-closed quarantine)', () => {
  it('promotes clean validated PDFs to permanent private storage and deletes quarantine copy', async () => {
    const h = createInMemoryHarness('clean');
    const pdf = Buffer.from('%PDF-1.7\nclean synthetic doc\n%%EOF');
    h.quarantine.set('t/d/v/f', pdf);

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-1',
    });

    expect(out.processingStatus).toBe('available');
    expect(out.scanStatus).toBe('clean');
    expect(h.permanent.has('t/d/v/f')).toBe(true);
    expect(h.quarantine.has('t/d/v/f')).toBe(false);
  });

  it('keeps infected files quarantined and never promotes to permanent storage', async () => {
    const h = createInMemoryHarness('infected');
    h.quarantine.set('t/d/v/f', Buffer.from('%PDF-1.7\neicar mock\n%%EOF'));

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-2',
    });

    expect(out.processingStatus).toBe('quarantined');
    expect(out.scanStatus).toBe('infected');
    expect(h.permanent.size).toBe(0);
    expect(h.quarantine.has('t/d/v/f')).toBe(true);
  });

  it('fails closed (quarantined) when malware scanner is unavailable', async () => {
    const h = createInMemoryHarness('scanner_unavailable');
    h.quarantine.set('t/d/v/f', Buffer.from('%PDF-1.7\nno scanner\n%%EOF'));

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-3',
    });

    expect(out.processingStatus).toBe('quarantined');
    expect(out.scanStatus).toBe('scanner_unavailable');
    expect(h.permanent.size).toBe(0);
  });

  it('rejects invalid file signatures, marks failed, and removes quarantine object', async () => {
    const h = createInMemoryHarness('clean');
    h.quarantine.set('t/d/v/f', Buffer.from('MZ fake executable'));

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-4',
    });

    expect(out.processingStatus).toBe('failed');
    expect(h.permanent.size).toBe(0);
    expect(h.quarantine.size).toBe(0);
  });

  it('returns existing terminal result idempotently on duplicate completion requests', async () => {
    const h = createInMemoryHarness('clean');
    h.fileRow.processing_status = 'available';
    h.fileRow.scan_status = 'clean';

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-5',
    });

    expect(out.processingStatus).toBe('available');
    expect(h.permanent.size).toBe(0);
  });

  it('re-queues scanner_unavailable jobs with backoff and promotes cleanly after scanner recovery', async () => {
    const h = createInMemoryHarness('scanner_unavailable');
    h.quarantine.set('t/d/v/f', Buffer.from('%PDF-1.7\nrecover test\n%%EOF'));

    const first = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-rec-1',
    });
    expect(first.processingStatus).toBe('quarantined');
    expect(first.scanStatus).toBe('scanner_unavailable');
    expect(h.jobState.status).toBe('pending');
    expect(h.permanent.size).toBe(0);

    // Scanner recovers -> worker retries and promotes.
    h.setScanOutcome('clean');
    const second = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-rec-2',
      claimedJob: { id: h.jobState.id, attempts: 2, maxAttempts: 3 },
    });
    expect(second.processingStatus).toBe('available');
    expect(h.jobState.status).toBe('completed');
    expect(h.permanent.has('t/d/v/f')).toBe(true);
    expect(h.quarantine.has('t/d/v/f')).toBe(false);
  });

  it('marks job failed after exhausting max_attempts on scanner timeout/error', async () => {
    const h = createInMemoryHarness('error');
    h.quarantine.set('t/d/v/f', Buffer.from('%PDF-1.7\ntimeout doc\n%%EOF'));

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-to-1',
      claimedJob: { id: h.jobState.id, attempts: 3, maxAttempts: 3 },
    });
    expect(out.processingStatus).toBe('quarantined');
    expect(out.scanStatus).toBe('error');
    expect(h.jobState.status).toBe('failed');
    expect(h.permanent.size).toBe(0);
  });

  it('treats infected files as terminal quarantine and never re-scans or promotes', async () => {
    const h = createInMemoryHarness('clean');
    h.fileRow.processing_status = 'quarantined';
    h.fileRow.scan_status = 'infected';
    h.quarantine.set('t/d/v/f', Buffer.from('%PDF-1.7\neicar\n%%EOF'));

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-inf-terminal',
      claimedJob: { id: h.jobState.id, attempts: 2, maxAttempts: 3 },
    });
    expect(out.processingStatus).toBe('quarantined');
    expect(out.scanStatus).toBe('infected');
    expect(h.jobState.status).toBe('completed');
    expect(h.permanent.size).toBe(0);
  });

  it('recovers interrupted promotion idempotently when permanent object matches checksum', async () => {
    const h = createInMemoryHarness('clean');
    const pdf = Buffer.from('%PDF-1.7\ninterrupted promo\n%%EOF');
    const sha = createHash('sha256').update(pdf).digest('hex');
    h.fileRow.scan_status = 'clean';
    h.fileRow.sha256_checksum = sha;
    h.permanent.set('t/d/v/f', pdf);

    const out = await h.service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-promo-rec',
    });
    expect(out.processingStatus).toBe('available');
    expect(out.sha256Checksum).toBe(sha);
  });

  it('does not disclose classification labels in DocumentAccessService denial messages', async () => {
    const access = new DocumentAccessService();
    let reads = 0;
    const mockDb = {
      execute: async () => {
        reads++;
        return { rows: [{ max_rank: 2 }] };
      },
    } as unknown as Parameters<DocumentAccessService['forDocument']>[0];
    const mockAuth = {
      tenantId: '00000000-0000-4000-8000-000000000001',
      actorUserId: '00000000-0000-4000-8000-000000000099',
      scoped: {
        tenantPermissions: ['document:read', 'document:preview'],
        companyPermissions: {},
        departmentPermissions: {},
      },
    } as unknown as Parameters<DocumentAccessService['forDocument']>[1];
    const restrictedDoc = {
      id: '00000000-0000-4000-8000-000000000002',
      ownership_scope: 'tenant',
      company_id: null,
      department_id: null,
      classification_rank: 5,
      classification_label: 'Highly Restricted',
      classification_code: 'highly_restricted',
      lifecycle_status: 'draft',
    } as unknown as Parameters<DocumentAccessService['forDocument']>[2];

    const membershipId = '00000000-0000-4000-8000-000000000050';
    const evaluate = access.forDocument(mockDb, mockAuth, restrictedDoc, membershipId);
    const [decision, preview] = await Promise.all([evaluate('read'), evaluate('preview')]);
    expect(preview.code).toBe('CLEARANCE_INSUFFICIENT');
    expect(reads).toBe(1);
    await access.forDocument(mockDb, mockAuth, restrictedDoc, membershipId)('read');
    expect(reads).toBe(2);
    expect(decision.allowed).toBe(false);
    expect(decision.code).toBe('CLEARANCE_INSUFFICIENT');
    expect(decision.reason).not.toMatch(/Highly Restricted/i);
  });

  it('auto-publishes general documents to effective once clean file promotion completes', async () => {
    const h = createInMemoryHarness('clean');
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n', 'utf8');
    h.fileRow.declared_size_bytes = String(validPdf.length);
    h.quarantine.set(h.sessionRow.object_key, validPdf);

    let generalPublished = false;
    let docUpdatedEffective = false;
    let verUpdatedEffective = false;
    const generalDb = {
      execute: async (query: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(query);
        if (text.includes('FROM app.upload_sessions')) return { rows: [h.sessionRow] };
        if (text.includes('FROM app.document_files') && text.includes('all_ready')) {
          return { rows: [{ all_ready: true }] };
        }
        if (text.includes('FROM app.document_files')) return { rows: [h.fileRow] };
        if (text.includes('FROM app.documents')) {
          return {
            rows: [
              {
                document_type: 'general',
                lifecycle_status: 'draft',
                effective_version_id: null,
              },
            ],
          };
        }
        if (text.includes('INSERT INTO app.document_processing_jobs')) {
          return { rows: [{ id: h.jobState.id }] };
        }
        if (text.includes('attempts = attempts + 1')) {
          return { rows: [{ attempts: 1, max_attempts: 3 }] };
        }
        if (
          text.includes('UPDATE app.document_versions') &&
          text.includes("status = 'effective'")
        ) {
          verUpdatedEffective = true;
        }
        if (
          text.includes('UPDATE app.documents') &&
          text.includes("lifecycle_status = 'effective'")
        ) {
          docUpdatedEffective = true;
        }
        if (text.includes('document.general.published')) {
          generalPublished = true;
        }
        return { rows: [] };
      },
    };
    const cfg = createMockConfig();
    const service = new DocumentProcessingService(
      {
        withTenantContext: async (_tid: string, fn: (c: typeof generalDb) => Promise<unknown>) =>
          fn(generalDb),
      } as unknown as DatabaseService,
      new SupabaseStorageService(cfg, {
        isConfigured: () => true,
        getQuarantineBucket: () => 'document-quarantine',
        getPermanentBucket: () => 'document-files',
        createSignedUploadUrl: async () => ({ signedUrl: '', token: '', path: '' }),
        downloadObjectBuffer: async (b, k) =>
          (b === 'document-quarantine' ? h.quarantine : h.permanent).get(k) ?? null,
        uploadObjectBuffer: async (b, k, buf) => {
          (b === 'document-quarantine' ? h.quarantine : h.permanent).set(k, buf);
        },
        deleteObject: async (b, k) => {
          (b === 'document-quarantine' ? h.quarantine : h.permanent).delete(k);
        },
        createSignedDownloadUrl: async () => '',
      }),
      new FileValidationService(),
      new MalwareScannerService(cfg, {
        isConfigured: () => true,
        scanBuffer: async () => ({ outcome: 'clean', engine: 'mock-clamav', message: 'Clean' }),
      }),
    );

    const out = await service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-general-pub',
    });

    expect(out.processingStatus).toBe('available');
    expect(verUpdatedEffective).toBe(true);
    expect(docUpdatedEffective).toBe(true);
    expect(generalPublished).toBe(true);
  });

  it('keeps controlled documents in draft after clean file promotion', async () => {
    const h = createInMemoryHarness('clean');
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n', 'utf8');
    h.fileRow.declared_size_bytes = String(validPdf.length);
    h.quarantine.set(h.sessionRow.object_key, validPdf);

    let generalPublished = false;
    let docUpdatedEffective = false;
    const controlledDb = {
      execute: async (query: { queryChunks?: unknown[] }) => {
        const text = JSON.stringify(query);
        if (text.includes('FROM app.upload_sessions')) return { rows: [h.sessionRow] };
        if (text.includes('FROM app.document_files')) return { rows: [h.fileRow] };
        if (text.includes('FROM app.documents')) {
          return {
            rows: [
              {
                document_type: 'controlled',
                lifecycle_status: 'draft',
                effective_version_id: null,
              },
            ],
          };
        }
        if (text.includes('INSERT INTO app.document_processing_jobs')) {
          return { rows: [{ id: h.jobState.id }] };
        }
        if (text.includes('attempts = attempts + 1')) {
          return { rows: [{ attempts: 1, max_attempts: 3 }] };
        }
        if (
          text.includes('UPDATE app.documents') &&
          text.includes("lifecycle_status = 'effective'")
        ) {
          docUpdatedEffective = true;
        }
        if (text.includes('document.general.published')) {
          generalPublished = true;
        }
        return { rows: [] };
      },
    };
    const cfg = createMockConfig();
    const service = new DocumentProcessingService(
      {
        withTenantContext: async (_tid: string, fn: (c: typeof controlledDb) => Promise<unknown>) =>
          fn(controlledDb),
      } as unknown as DatabaseService,
      new SupabaseStorageService(cfg, {
        isConfigured: () => true,
        getQuarantineBucket: () => 'document-quarantine',
        getPermanentBucket: () => 'document-files',
        createSignedUploadUrl: async () => ({ signedUrl: '', token: '', path: '' }),
        downloadObjectBuffer: async (b, k) =>
          (b === 'document-quarantine' ? h.quarantine : h.permanent).get(k) ?? null,
        uploadObjectBuffer: async (b, k, buf) => {
          (b === 'document-quarantine' ? h.quarantine : h.permanent).set(k, buf);
        },
        deleteObject: async (b, k) => {
          (b === 'document-quarantine' ? h.quarantine : h.permanent).delete(k);
        },
        createSignedDownloadUrl: async () => '',
      }),
      new FileValidationService(),
      new MalwareScannerService(cfg, {
        isConfigured: () => true,
        scanBuffer: async () => ({ outcome: 'clean', engine: 'mock-clamav', message: 'Clean' }),
      }),
    );

    const out = await service.processUploadSession({
      tenantId: h.fileRow.tenant_id,
      actorUserId: '00000000-0000-4000-8000-000000000099',
      uploadSessionId: h.sessionRow.id,
      correlationId: 'corr-controlled-draft',
    });

    expect(out.processingStatus).toBe('available');
    expect(docUpdatedEffective).toBe(false);
    expect(generalPublished).toBe(false);
  });
});
