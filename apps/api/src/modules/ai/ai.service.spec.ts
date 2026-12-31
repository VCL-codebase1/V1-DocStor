import { ForbiddenException, HttpException, HttpStatus } from '@nestjs/common';
import { REQUIRE_STEP_UP_KEY } from '../auth/auth.decorators.js';
import type { DatabaseService } from '../database/database.service.js';
import type { DocumentAccessService } from '../documents/document-access.service.js';
import type { DocumentJobWorkerService } from '../documents/document-job-worker.service.js';
import type { SupabaseStorageService } from '../documents/supabase-storage.service.js';
import type { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { previewScope } from './preview-scope.js';
import type { TenantScopedAuthority } from '../tenant-admin/tenant-scope.service.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';
import type { GeminiClientService } from './gemini-client.service.js';
import { buildOrTsQuery, extractSearchTerms } from './text-extraction.js';

function sqlTextOf(q: { queryChunks?: unknown[] }): string {
  return (q.queryChunks ?? [])
    .map((c) => {
      if (typeof c === 'string') return c;
      if (c && typeof c === 'object' && 'value' in c) {
        const val = (c as { value?: unknown }).value;
        return Array.isArray(val) ? val.join(' ') : String(val ?? '');
      }
      return '';
    })
    .join(' ')
    .replace(/\s+/g, ' ');
}

describe('AiService governance, ceiling, caching, Ask Docstor & step-up MFA', () => {
  const auth = {
    tenantId: '00000000-0000-4000-8000-000000000001',
    membershipId: '00000000-0000-4000-8000-000000000010',
    actorUserId: '00000000-0000-4000-8000-000000000020',
    correlationId: 'corr-1',
    scoped: {
      tenantPermissions: ['document:read', 'document:preview'],
      companyPermissions: {},
      departmentPermissions: {},
    },
  };
  const principal = { identity: { displayName: 'Member' } } as never;

  function makeService(
    db: { execute: (q: { queryChunks?: unknown[] }) => Promise<{ rows: unknown[] }> },
    geminiOverrides?: Partial<GeminiClientService>,
    checkAccess?: (action: string) => void,
  ) {
    return new AiService(
      {} as DatabaseService,
      {
        runInTenant: async (_p: unknown, fn: (c: typeof db, a: typeof auth) => Promise<unknown>) =>
          fn(db, auth),
      } as unknown as TenantScopeService,
      {
        assertDocumentAccess: async (
          _db: unknown,
          _auth: unknown,
          _doc: unknown,
          action: string,
        ) => {
          checkAccess?.(action);
          return { allowed: true };
        },
        buildVisibilityContext: async () => ({
          membershipId: auth.membershipId,
          visibility: {
            membershipId: auth.membershipId,
            hasTenantRead: true,
            allowedCompanyIds: [],
            allowedDepartmentIds: [],
            canUseExplicitGrants: false,
            tenantClearanceRank: 3,
            companyClearanceRanks: {},
            departmentClearanceRanks: {},
          },
        }),
      } as unknown as DocumentAccessService,
      { isConfigured: () => false } as unknown as SupabaseStorageService,
      { registerJobHandler: () => undefined } as unknown as DocumentJobWorkerService,
      {
        isConfigured: () => true,
        getModelName: () => 'gemini-helium',
        createInteraction: async () => {
          throw new Error('Should not call Gemini');
        },
        ...geminiOverrides,
      } as unknown as GeminiClientService,
    );
  }

  it('requires fresh MFA step-up on updateAiSettings', () => {
    expect(Reflect.getMetadata(REQUIRE_STEP_UP_KEY, AiController.prototype.updateAiSettings)).toBe(
      true,
    );
  });

  it('requires preview before looking up files or cached summaries', async () => {
    const calls: string[] = [];
    const db = { execute: async () => ({ rows: [{ id: 'doc-1', latest_version_id: 'v-1' }] }) };
    const service = makeService(db, undefined, (action) => {
      calls.push(action);
      if (action === 'preview') throw new ForbiddenException();
    });
    await expect(service.generateSummary(principal, 'doc-1', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(calls).toEqual(['read', 'preview']);
  });

  it('defaults to the visible revision and checks working copy access before cache lookup', async () => {
    const queries: string[] = [];
    const db = {
      execute: async (query: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(query);
        queries.push(text);
        if (text.includes('FROM app.documents d'))
          return { rows: [{ id: 'doc-1', latest_version_id: 'effective-1' }] };
        if (text.includes('FROM app.document_files f')) {
          expect(query.queryChunks).toContain('effective-1');
          expect(query.queryChunks).toContain(auth.membershipId);
          expect(text).toContain('app.can_see_working_copy');
          expect(text).toContain("f.scan_status = 'clean'");
        }
        return { rows: [] };
      },
    };
    await expect(makeService(db).generateSummary(principal, 'doc-1', {})).rejects.toThrow(
      'Upload and scan',
    );
    expect(queries.some((q) => q.includes('FROM app.document_files f'))).toBe(true);
    expect(queries.some((q) => q.includes('app.document_ai_artifacts'))).toBe(false);
  });

  it('excludes metadata-only access from answer sources and scopes explicit preview grants', () => {
    const scoped = { ...auth.scoped, tenantPermissions: ['document:read'] };
    expect(sqlTextOf(previewScope({ ...auth, scoped } as unknown as TenantScopedAuthority))).toBe(
      'false',
    );
    const limited = { ...scoped, companyPermissions: { [auth.tenantId]: ['document:preview'] } };
    const predicate = sqlTextOf(
      previewScope({ ...auth, scoped: limited } as unknown as TenantScopedAuthority),
    );
    expect(predicate).toContain('d.company_id=ANY');
    expect(predicate).toContain('g.can_preview');
    expect(predicate).not.toContain('can_read_metadata');
  });

  it('denies AI calls when workspace AI is disabled', async () => {
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [{ id: 'doc-1', classification_rank: 2, title: 'Policy', reference: 'POL-1' }],
          };
        }
        if (text.includes('FROM app.document_files f')) {
          return { rows: [{ id: 'f-1', version_id: 'v-1', sha256_checksum: 'abc' }] };
        }
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: false,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db);
    await expect(svc.generateSummary(principal, 'doc-1', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('blocks Confidential (rank 4) documents when workspace AI ceiling is Restricted (rank 3)', async () => {
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [
              { id: 'doc-1', classification_rank: 4, title: 'Board Minutes', reference: 'BRD-1' },
            ],
          };
        }
        if (text.includes('FROM app.document_files f')) {
          return { rows: [{ id: 'f-1', version_id: 'v-1', sha256_checksum: 'abc' }] };
        }
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db);
    await expect(svc.generateSummary(principal, 'doc-1', {})).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('enforces daily workspace AI request quota with 429', async () => {
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 10,
                updated_at: '',
              },
            ],
          };
        }
        if (text.includes('FROM app.ai_usage_logs')) {
          return { rows: [{ cnt: '10' }] };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db);
    try {
      await svc.askDocstor(principal, { question: 'What is our policy?', maxSources: 5 });
      throw new Error('Expected 429');
    } catch (err) {
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
    }
  });

  it('returns cached summary without calling Gemini', async () => {
    let geminiCalls = 0;
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [{ id: 'doc-1', classification_rank: 2, title: 'Policy', reference: 'POL-1' }],
          };
        }
        if (text.includes('FROM app.document_files f')) {
          return { rows: [{ id: 'f-1', version_id: 'v-1', sha256_checksum: 'sha-hit' }] };
        }
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        if (text.includes('FROM app.ai_usage_logs')) return { rows: [{ cnt: '0' }] };
        if (text.includes('FROM app.document_ai_artifacts')) {
          return {
            rows: [
              {
                payload: {
                  overview: 'Cached overview',
                  keyPoints: ['Point A'],
                  importantDates: [],
                  obligations: [],
                  governanceNotes: [],
                },
                model_name: 'gemini-helium',
                updated_at: '2026-12-27T00:00:00.000Z',
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db, {
      createInteraction: async () => {
        geminiCalls += 1;
        throw new Error('Unexpected call');
      },
    });
    const res = await svc.generateSummary(principal, 'doc-1', {});
    expect(res.cached).toBe(true);
    expect(res.overview).toBe('Cached overview');
    expect(geminiCalls).toBe(0);
  });

  it('returns grounded empty response from Ask Docstor when no authorised effective documents match', async () => {
    let geminiCalls = 0;
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        if (text.includes('FROM app.ai_usage_logs')) return { rows: [{ cnt: '0' }] };
        return { rows: [] };
      },
    };
    const svc = makeService(db, {
      createInteraction: async () => {
        geminiCalls += 1;
        throw new Error('Unexpected call');
      },
    });
    const res = await svc.askDocstor(principal, {
      question: 'Secret board bonuses?',
      maxSources: 5,
    });
    expect(res.grounded).toBe(false);
    expect(res.citations).toEqual([]);
    expect(geminiCalls).toBe(0);
  });

  it('extracts meaningful alphanumeric keywords and builds OR tsquery', () => {
    const terms = extractSearchTerms('Tell me what our HR leave policy says about carryover!');
    expect(terms).toEqual(['hr', 'leave', 'policy', 'carryover']);
    expect(buildOrTsQuery(terms)).toBe('hr | leave | policy | carryover');
    expect(extractSearchTerms('what is the document')).toEqual([]);
    expect(buildOrTsQuery([])).toBe('');
  });

  it('queues unindexed eligible documents on reindexDocuments', async () => {
    const insertedKeys: string[] = [];
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        if (text.includes('AS is_indexed')) {
          return {
            rows: [
              { document_id: 'doc-1', version_id: 'v-1', file_id: 'file-1', is_indexed: false },
              { document_id: 'doc-2', version_id: 'v-2', file_id: 'file-2', is_indexed: true },
            ],
          };
        }
        if (text.includes('INSERT INTO app.document_processing_jobs')) {
          insertedKeys.push(text);
          return { rows: [{ id: 'job-1' }] };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db);
    (svc as unknown as { scope: TenantScopeService }).scope = {
      assertTenantPermission: async () => undefined,
      runInTenant: async (_p: unknown, fn: (c: typeof db, a: typeof auth) => Promise<unknown>) =>
        fn(db, auth),
    } as unknown as TenantScopeService;

    const res = await svc.reindexDocuments(principal, { force: false });
    expect(res).toEqual({ enqueuedCount: 1, eligibleCount: 2, alreadyIndexedCount: 1 });
    expect(insertedKeys).toHaveLength(1);
  });

  it('passes bounded conversation history, combines recent user turns for retrieval, and strips unauthorised citations', async () => {
    const executedQueries: string[] = [];
    let capturedPrompt = '';
    let capturedSystem = '';
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        executedQueries.push(text);
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        if (text.includes('FROM app.ai_usage_logs')) return { rows: [{ cnt: '0' }] };
        if (text.includes('FROM app.document_content_chunks c')) {
          return {
            rows: [
              {
                document_id: 'doc-authorised',
                reference: 'POL-001',
                title: 'Leave Policy',
                classification_label: 'Internal',
                excerpt: 'Full-time staff receive 20 days; contractors are excluded.',
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db, {
      createInteraction: async (opts) => {
        capturedSystem = opts.systemInstruction ?? '';
        capturedPrompt = opts.input
          .map((part) => (part.type === 'text' ? part.text : ''))
          .join('\n');
        return {
          text: JSON.stringify({
            answer: 'Contractors are excluded from annual leave.',
            citedDocumentIds: ['doc-authorised', 'doc-unauthorised-hallucinated'],
          }),
          inputTokens: 120,
          outputTokens: 30,
          modelName: 'gemini-helium',
        };
      },
    });

    const res = await svc.askDocstor(principal, {
      question: 'What about contractors?',
      maxSources: 5,
      history: [
        { role: 'user', content: 'Tell me about the annual leave policy' },
        { role: 'assistant', content: 'Employees receive 20 days of annual leave.' },
      ],
    });

    const chunkQuery = executedQueries.find((q) =>
      q.includes('FROM app.document_content_chunks c'),
    );
    expect(chunkQuery).toBeDefined();
    expect(capturedSystem).toContain('multi-turn conversation');
    expect(capturedPrompt).toContain('RECENT CONVERSATION:');
    expect(capturedPrompt).toContain('User: Tell me about the annual leave policy');
    expect(capturedPrompt).toContain('Assistant: Employees receive 20 days of annual leave.');
    expect(capturedPrompt).toContain('AUTHORISED EFFECTIVE SOURCES:');
    expect(capturedPrompt).toContain('CURRENT QUESTION: What about contractors?');
    expect(res.grounded).toBe(true);
    expect(res.citations.map((c) => c.documentId)).toEqual(['doc-authorised']);
  });

  it('reuses indexed document_content_chunks for generateSummary without downloading raw PDF from storage', async () => {
    let storageDownloads = 0;
    let capturedPartTypes: string[] = [];
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [{ id: 'doc-1', classification_rank: 1, title: 'Standards', reference: 'POL-1' }],
          };
        }
        if (text.includes('FROM app.document_files f')) {
          return {
            rows: [
              {
                id: 'f-1',
                version_id: 'v-1',
                bucket_name: 'document-files',
                object_key: 'k',
                file_extension: 'pdf',
                declared_mime_type: 'application/pdf',
                detected_mime_type: 'application/pdf',
                sha256_checksum: 'sha-miss',
                processing_status: 'available',
                is_promoted: true,
                major_version: 1,
                minor_version: 0,
              },
            ],
          };
        }
        if (text.includes('FROM app.tenant_ai_settings')) {
          return {
            rows: [
              {
                ai_enabled: true,
                max_classification_rank: 3,
                auto_index_on_upload: true,
                daily_request_limit: 200,
                updated_at: '',
              },
            ],
          };
        }
        if (text.includes('FROM app.ai_usage_logs')) return { rows: [{ cnt: '0' }] };
        if (text.includes('FROM app.document_ai_artifacts')) return { rows: [] };
        if (text.includes('FROM app.document_content_chunks')) {
          return {
            rows: [{ content: 'Indexed policy text section 1.' }, { content: 'Section 2.' }],
          };
        }
        return { rows: [] };
      },
    };
    const svc = makeService(db, {
      createInteraction: async (opts) => {
        capturedPartTypes = opts.input.map((p) => p.type);
        return {
          text: JSON.stringify({
            overview: 'Indexed summary.',
            keyPoints: ['K1'],
            importantDates: [],
            obligations: [],
            governanceNotes: [],
          }),
          inputTokens: 50,
          outputTokens: 20,
          modelName: 'gemini-helium',
        };
      },
    });
    (svc as unknown as { storage: SupabaseStorageService }).storage = {
      isConfigured: () => true,
      downloadObjectBuffer: async () => {
        storageDownloads += 1;
        return null;
      },
    } as unknown as SupabaseStorageService;

    const res = await svc.generateSummary(principal, 'doc-1', {});
    expect(storageDownloads).toBe(0);
    expect(capturedPartTypes).toEqual(['text', 'text']);
    expect(res.overview).toBe('Indexed summary.');
  });
});
