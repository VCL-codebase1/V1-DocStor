import { ConflictException, ForbiddenException } from '@nestjs/common';
import { REQUIRE_STEP_UP_KEY } from '../../auth/auth.decorators.js';
import type { TenantScopeService } from '../../tenant-admin/tenant-scope.service.js';
import type { DocumentAccessService } from '../document-access.service.js';
import type { SupabaseStorageService } from '../supabase-storage.service.js';
import { RecordsController } from './records.controller.js';
import { RecordsService } from './records.service.js';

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

describe('RecordsService legal holds, disposal & step-up MFA', () => {
  const auth = {
    tenantId: '00000000-0000-4000-8000-000000000001',
    membershipId: '00000000-0000-4000-8000-000000000010',
    actorUserId: '00000000-0000-4000-8000-000000000020',
    correlationId: 'corr-1',
    scoped: {
      tenantPermissions: ['record:manage', 'document:read'],
      companyPermissions: {},
      departmentPermissions: {},
    },
  };
  const principal = { identity: { displayName: 'Records Officer' } } as never;

  it('requires fresh MFA step-up on hold creation, release and final disposal routes', () => {
    expect(
      Reflect.getMetadata(REQUIRE_STEP_UP_KEY, RecordsController.prototype.createLegalHold),
    ).toBe(true);
    expect(
      Reflect.getMetadata(REQUIRE_STEP_UP_KEY, RecordsController.prototype.releaseLegalHold),
    ).toBe(true);
    expect(
      Reflect.getMetadata(REQUIRE_STEP_UP_KEY, RecordsController.prototype.executeDocumentDisposal),
    ).toBe(true);
  });

  it.each([
    { scope_type: 'tenant', company_id: null, document_id: null },
    { scope_type: 'company', company_id: 'other-company', document_id: null },
    { scope_type: 'document', company_id: 'other-company', document_id: 'document-1' },
    { scope_type: 'document', company_id: null, document_id: 'document-2' },
  ] as const)(
    'requires record management on the resolved target $scope_type / $company_id',
    async (target) => {
      const queries: string[] = [];
      const db = {
        execute: async (q: { queryChunks?: unknown[] }) => {
          queries.push(sqlTextOf(q));
          return { rows: [target] };
        },
      };
      const checks: string[] = [];
      const service = new RecordsService(
        {
          runInTenant: async (
            _p: unknown,
            fn: (c: typeof db, a: typeof auth) => Promise<unknown>,
          ) => fn(db, auth),
          hasTenantPermission: () => false,
          getAuthorisedCompanyIdsFor: () => ['own-company'],
        } as unknown as TenantScopeService,
        {
          hasScopedDocumentPermission: (_a: unknown, scope: string, id: string | null) => {
            checks.push(scope + '-' + String(id));
            return scope === 'company' && id === 'own-company';
          },
        } as unknown as DocumentAccessService,
        {} as SupabaseStorageService,
      );
      await expect(
        service.createLegalHold(principal, {
          scopeType: target.scope_type,
          companyId: target.document_id ? null : target.company_id,
          documentId: target.document_id,
          title: 'Audit hold',
          referenceCode: 'TEST-01',
          reason: 'Audit request',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(checks).toEqual([
        (target.company_id ? 'company' : 'tenant') + '-' + String(target.company_id),
      ]);
      expect(queries).toHaveLength(1);
      expect(queries[0]).toContain('AS scope_type');
    },
  );

  it('blocks queueing and disposal when an active legal hold applies', async () => {
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [
              {
                id: 'doc-1',
                reference: 'FIN-001',
                title: 'Ledger 2018',
                lifecycle_status: 'pending_disposal',
                ownership_scope: 'company',
                company_id: 'comp-1',
                company_name: 'Acme',
                category_id: 'cat-fin',
              },
            ],
          };
        }
        if (text.includes('FROM app.legal_holds')) {
          return { rows: [{ id: 'hold-1', reference_code: 'HOLD-2026-01', title: 'Audit' }] };
        }
        return { rows: [] };
      },
    };
    const service = new RecordsService(
      {
        runInTenant: async (_p: unknown, fn: (c: typeof db, a: typeof auth) => Promise<unknown>) =>
          fn(db, auth),
      } as unknown as TenantScopeService,
      {
        assertDocumentAccess: async () => ({ allowed: true }),
        hasScopedDocumentPermission: () => true,
      } as unknown as DocumentAccessService,
      { isConfigured: () => false } as unknown as SupabaseStorageService,
    );

    await expect(
      service.executeDisposal(principal, 'doc-1', { reason: 'Retention matured.' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('deletes storage objects, decrements used_bytes and issues an immutable disposal certificate', async () => {
    const deleted: Array<{ bucket: string; key: string }> = [];
    const queries: string[] = [];
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        queries.push(text);
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [
              {
                id: 'doc-1',
                reference: 'FIN-001',
                title: 'Ledger 2018',
                lifecycle_status: 'pending_disposal',
                ownership_scope: 'company',
                company_id: 'comp-1',
                company_name: 'Acme',
                category_id: 'cat-fin',
              },
            ],
          };
        }
        if (text.includes('FROM app.legal_holds')) return { rows: [] };
        if (text.includes('FROM app.retention_policies')) return { rows: [] };
        if (text.includes('FROM app.document_files')) {
          return {
            rows: [
              {
                id: 'file-1',
                bucket_name: 'docstor-files',
                object_key: 'tenant/doc-1/v1/file-1',
                original_filename: 'ledger.pdf',
                sha256_checksum: 'abc123',
                size_bytes: '2048',
              },
            ],
          };
        }
        if (text.includes('INSERT INTO app.disposal_certificates')) {
          return { rows: [{ id: 'cert-1', disposed_at: '2026-12-26T12:00:00.000Z' }] };
        }
        return { rows: [] };
      },
    };
    const service = new RecordsService(
      {
        runInTenant: async (_p: unknown, fn: (c: typeof db, a: typeof auth) => Promise<unknown>) =>
          fn(db, auth),
      } as unknown as TenantScopeService,
      {
        assertDocumentAccess: async () => ({ allowed: true }),
        hasScopedDocumentPermission: () => true,
      } as unknown as DocumentAccessService,
      {
        isConfigured: () => true,
        deleteObject: async (bucket: string, key: string) => {
          deleted.push({ bucket, key });
        },
      } as unknown as SupabaseStorageService,
    );

    const cert = await service.executeDisposal(principal, 'doc-1', {
      reason: 'Approved disposal after 7-year retention period.',
    });
    expect(deleted).toEqual([{ bucket: 'docstor-files', key: 'tenant/doc-1/v1/file-1' }]);
    expect(cert.certificateNumber).toMatch(/^CERT-\d{4}-[0-9A-F]{6}$/);
    expect(cert.bytesFreed).toBe(2048);
    expect(queries.some((s) => s.includes("SET lifecycle_status = 'disposed'"))).toBe(true);
    expect(queries.some((s) => s.includes('UPDATE app.tenant_storage_usage'))).toBe(true);
  });

  it('denies callers without record:manage permission', async () => {
    const noPermAuth = {
      ...auth,
      scoped: {
        tenantPermissions: ['document:read'],
        companyPermissions: {},
        departmentPermissions: {},
      },
    };
    const service = new RecordsService(
      {
        hasTenantPermission: () => false,
        getAuthorisedCompanyIdsFor: () => [],
        runInTenant: async (
          _p: unknown,
          fn: (c: unknown, a: typeof noPermAuth) => Promise<unknown>,
        ) => fn({}, noPermAuth),
      } as unknown as TenantScopeService,
      {} as DocumentAccessService,
      {} as SupabaseStorageService,
    );

    await expect(
      service.getOverview(principal, { tab: 'all', page: 1, pageSize: 20 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
