import {
  ConflictException,
  ForbiddenException,
  PayloadTooLargeException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  createDocumentAccessGrantSchema,
  documentListQuerySchema,
  moveDocumentsSchema,
  archiveDocumentsSchema,
  shareDocumentsSchema,
  folderListQuerySchema,
  tenantAuditQuerySchema,
  createLibrarySchema,
  createMembershipClearanceSchema,
  initiateUploadSchema,
  registerDocumentSchema,
  updateDocumentSchema,
} from '@v1-docstor/contracts';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { configureApp } from '../src/app.factory.js';
import { AppModule } from '../src/app.module.js';
import type { ResolvedIdentityRecord } from '../src/modules/auth/auth.types.js';
import {
  IDENTITY_STORE_PORT,
  type IdentityStorePort,
} from '../src/modules/auth/identity-resolution.service.js';
import { SUPABASE_JWKS_RESOLVER } from '../src/modules/auth/supabase-jwt-verifier.service.js';
import type { ConfigService } from '@nestjs/config';
import { DocumentAccessService } from '../src/modules/documents/document-access.service.js';
import { translateDocumentDbError } from '../src/modules/documents/document-mappers.js';
import { DocumentsService } from '../src/modules/documents/documents.service.js';
import type { TenantScopeService } from '../src/modules/tenant-admin/tenant-scope.service.js';

const AUTH_USER_ID = 'cccc3333-cccc-4ccc-8ccc-cccccccccc01';
const PROFILE_ID = '01000000-0000-4000-8000-000000000911';
const TENANT_ID = '10000000-0000-4000-8000-000000000099';

describe('Document Management API & Security Controls (e2e)', () => {
  let app: INestApplication;
  let signingKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  const originalEnv = { ...process.env };

  async function signToken(aal: 'aal1' | 'aal2' = 'aal2', mfaAge = 10): Promise<string> {
    const nowSec = Math.floor(Date.now() / 1000);
    return new SignJWT({
      email: 'docuser@v1-docstor.test',
      aal,
      session_id: 'sess-doc-e2e',
      amr:
        aal === 'aal2'
          ? [
              { method: 'password', timestamp: nowSec - 60 },
              { method: 'totp', timestamp: nowSec - mfaAge },
            ]
          : [{ method: 'password', timestamp: nowSec - 60 }],
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'doc-e2e-es256' })
      .setSubject(AUTH_USER_ID)
      .setIssuer('https://e2e-doc.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setIssuedAt(nowSec - 10)
      .setExpirationTime('1h')
      .sign(signingKey);
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    signingKey = pair.privateKey;
    const jwk = await exportJWK(pair.publicKey);
    jwk.kid = 'doc-e2e-es256';
    jwk.alg = 'ES256';
    jwk.use = 'sig';

    process.env.NODE_ENV = 'test';
    process.env.SWAGGER_ENABLED = 'true';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.SUPABASE_URL = 'https://e2e-doc.supabase.co';
    process.env.SUPABASE_JWT_AUDIENCE = 'authenticated';

    const mockIdentity: ResolvedIdentityRecord = {
      userProfileId: PROFILE_ID,
      authUserId: AUTH_USER_ID,
      displayName: 'Doc E2E User',
      firstName: 'Doc',
      lastName: 'User',
      accountStatus: 'active',
      lastLoginAt: new Date(),
      platformAssignment: null,
    };
    const mockStore: IdentityStorePort = {
      async findIdentityByAuthUserId() {
        return mockIdentity;
      },
      async listWorkspacesForUser() {
        return [
          {
            workspaceType: 'tenant',
            tenantId: TENANT_ID,
            tenantSlug: 'test-workspace',
            tenantName: 'Test Workspace',
            lifecycleStatus: 'active',
            membershipId: '03000000-0000-4000-8000-000000000001',
            roles: [
              {
                assignmentId: '04000000-0000-4000-8000-000000000001',
                scopeLevel: 'tenant',
                companyId: null,
                companyName: null,
                departmentId: null,
                departmentName: null,
                roleCode: 'tenant_admin',
                roleName: 'Workspace Administrator',
              },
            ],
            platformRole: null,
            mfaRequired: true,
          },
        ];
      },
      async evaluatePermissions() {
        return ['document:read', 'document:create', 'library:read'];
      },
      async activateProfile() {
        return { id: PROFILE_ID, status: 'active', displayName: 'Doc E2E User' };
      },
      async acceptInvitation() {
        return {
          userProfileId: PROFILE_ID,
          tenantId: TENANT_ID,
          membershipId: '03000000-0000-4000-8000-000000000001',
          invitationId: '05000000-0000-4000-8000-000000000001',
        };
      },
      async recordLogin() {},
      async getPlatformOverviewStats() {
        return { bootstrapCompleted: true, tenantCount: 1 };
      },
    };

    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(createLocalJWKSet({ keys: [jwk] }))
      .overrideProvider(IDENTITY_STORE_PORT)
      .useValue(mockStore)
      .compile();

    app = mod.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    process.env = originalEnv;
  });

  it('rejects unauthenticated requests across all PROMPT-007 endpoints with 401', async () => {
    const routes = [
      { m: 'patch', p: '/api/v1/tenant/onboarding/dismiss' },
      { m: 'patch', p: '/api/v1/documents/' + PROFILE_ID + '/favourite' },
      { m: 'get', p: '/api/v1/dashboard/overview?report=true' },
      { m: 'get', p: '/api/v1/libraries' },
      { m: 'get', p: '/api/v1/document-categories' },
      { m: 'get', p: '/api/v1/document-classifications' },
      { m: 'get', p: '/api/v1/document-numbering' },
      { m: 'get', p: '/api/v1/documents' },
      { m: 'get', p: '/api/v1/documents/lookups/members' },
      { m: 'post', p: '/api/v1/documents/move' },
      { m: 'post', p: '/api/v1/documents/archive' },
      { m: 'post', p: '/api/v1/documents/share' },
      { m: 'post', p: '/api/v1/uploads' },
      { m: 'get', p: '/api/v1/document-clearances' },
    ] as const;

    for (const r of routes) {
      const res = await request(app.getHttpServer())[r.m](r.p);
      expect(res.status).toBe(401);
    }
  });

  it('bounds workspace searches and parses explicit false without coercion', () => {
    expect(documentListQuerySchema.parse({ includeArchived: 'false' }).includeArchived).toBe(false);
    for (const invalid of [
      { search: 'x'.repeat(161) },
      { report: 'yes' },
      { page: 100001 },
      { personal: 'other' },
      { sort: 'random()' },
      { createdFrom: '2026-02-31' },
    ]) {
      expect(documentListQuerySchema.safeParse(invalid).success).toBe(false);
    }
    expect(tenantAuditQuerySchema.safeParse({ actor: 'x'.repeat(101) }).success).toBe(false);
  });
  it('rejects mass assignment of protected fields in strict document contracts', () => {
    expect(
      updateDocumentSchema.safeParse({
        title: 'Safe',
        lifecycleStatus: 'effective',
      }).success,
    ).toBe(false);

    expect(
      registerDocumentSchema.safeParse({
        ownershipScope: 'tenant',
        libraryId: '10000000-0000-4000-8000-000000000001',
        categoryId: '10000000-0000-4000-8000-000000000002',
        classificationId: '10000000-0000-4000-8000-000000000003',
        ownerMembershipId: '10000000-0000-4000-8000-000000000004',
        title: 'Doc',
        tenantId: '20000000-0000-4000-8000-000000000001',
      }).success,
    ).toBe(false);

    expect(
      initiateUploadSchema.safeParse({
        documentId: '10000000-0000-4000-8000-000000000001',
        versionId: '10000000-0000-4000-8000-000000000002',
        filename: 'a.pdf',
        mimeType: 'application/pdf',
        declaredSizeBytes: 100,
        objectKey: 'evil/path',
      }).success,
    ).toBe(false);
  });

  it('rejects invalid ownership/scope combinations in library, grant, and clearance schemas', () => {
    expect(
      createLibrarySchema.safeParse({
        ownershipScope: 'company',
        name: 'Missing Company',
      }).success,
    ).toBe(false);

    expect(
      createDocumentAccessGrantSchema.safeParse({
        granteeMembershipId: '10000000-0000-4000-8000-000000000001',
        canReadMetadata: false,
        canPreview: false,
        canDownload: false,
      }).success,
    ).toBe(false);

    expect(
      createMembershipClearanceSchema.safeParse({
        membershipId: '10000000-0000-4000-8000-000000000001',
        classificationCode: 'confidential',
        scopeType: 'department',
        companyId: '10000000-0000-4000-8000-000000000002',
        reason: 'Missing departmentId',
      }).success,
    ).toBe(false);
  });

  it('requires distinct IDs, a reason for archives, and explicit grant choices for shares', () => {
    const grant = { granteeMembershipId: PROFILE_ID, canReadMetadata: false, canDownload: true };
    const ids = [AUTH_USER_ID, PROFILE_ID];
    expect(shareDocumentsSchema.parse({ documentIds: ids, grant }).grant.canDownload).toBe(true);
    for (const documentIds of [
      [],
      [AUTH_USER_ID, AUTH_USER_ID.toUpperCase()],
      Array.from({ length: 101 }, () => PROFILE_ID),
    ]) {
      expect(shareDocumentsSchema.safeParse({ documentIds, grant }).success).toBe(false);
      expect(archiveDocumentsSchema.safeParse({ documentIds, reason: 'obsolete' }).success).toBe(
        false,
      );
    }
    expect(archiveDocumentsSchema.safeParse({ documentIds: ids, reason: ' ' }).success).toBe(false);
    expect(
      shareDocumentsSchema.safeParse({ documentIds: ids, grant: { ...grant, canDownload: false } })
        .success,
    ).toBe(false);
  });
  it('requires fresh MFA before sharing or archiving a selection', async () => {
    const unverified = await signToken('aal1');
    const token = await signToken('aal2', 86400);
    for (const action of ['share', 'archive']) {
      const initial = await request(app.getHttpServer())
        .post('/api/v1/documents/' + action)
        .set('Authorization', `Bearer ${unverified}`)
        .set('x-tenant-id', TENANT_ID)
        .send({});
      expect(initial.status).toBe(403);
      expect(initial.body.code).toBe('MFA_VERIFICATION_REQUIRED');
      const res = await request(app.getHttpServer())
        .post('/api/v1/documents/' + action)
        .set('Authorization', `Bearer ${token}`)
        .set('x-tenant-id', TENANT_ID)
        .send({});
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('STEP_UP_MFA_REQUIRED');
    }
  });
  it('validates current locations and explicit library roots before executing moves', async () => {
    expect(folderListQuerySchema.parse({ includeArchived: 'false' }).includeArchived).toBe(false);
    expect(documentListQuerySchema.parse({ rootOnly: 'false' }).rootOnly).toBe(false);
    const doc = { documentId: AUTH_USER_ID, libraryId: PROFILE_ID, folderId: null };
    const payload = { documents: [doc], targetLibraryId: TENANT_ID, targetFolderId: null };
    expect(moveDocumentsSchema.parse(payload)).toEqual(payload);
    for (const documents of [
      [],
      [doc, { ...doc, documentId: AUTH_USER_ID.toUpperCase() }],
      [{ ...doc, folderId: undefined }],
      [{ ...doc, companyId: TENANT_ID }],
      Array.from({ length: 101 }, () => doc),
    ]) {
      expect(moveDocumentsSchema.safeParse({ ...payload, documents }).success).toBe(false);
    }
    const token = await signToken('aal2');
    await request(app.getHttpServer())
      .post('/api/v1/documents/move')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', TENANT_ID)
      .send({ ...payload, documents: [] })
      .expect(400);
  });
  it('rejects malformed UUID path parameters on document endpoints', async () => {
    const token = await signToken('aal2');
    const res = await request(app.getHttpServer())
      .get('/api/v1/documents/not-a-uuid')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', TENANT_ID);
    expect(res.status).toBe(400);
  });

  it('never mixes unrelated company/department scopes in DocumentAccessService', () => {
    const svc = new DocumentAccessService();
    const auth = {
      tenantId: TENANT_ID,
      actorUserId: PROFILE_ID,
      correlationId: 'c-1',
      membershipId: PROFILE_ID,
      hasTenantWideOrgRead: false,
      hasTenantWideMemberRead: false,
      authorisedCompanyIds: ['comp-a'],
      authorisedDepartmentIds: ['dept-b'],
      scoped: {
        allPermissions: ['tenant:read', 'document:read', 'document:update'],
        tenantPermissions: ['tenant:read'],
        companyPermissions: { 'comp-a': ['document:read'] },
        departmentPermissions: { 'dept-b': ['document:update'] },
      },
    };
    // Has document:read in comp-a, NOT document:update in comp-a.
    expect(
      svc.hasScopedDocumentPermission(auth, 'company', 'comp-a', null, ['document:read']),
    ).toBe(true);
    expect(
      svc.hasScopedDocumentPermission(auth, 'company', 'comp-a', null, ['document:update']),
    ).toBe(false);
    // Has ZERO read/update authority in unrelated comp-b.
    expect(
      svc.hasScopedDocumentPermission(auth, 'company', 'comp-b', null, ['document:read']),
    ).toBe(false);
    // Tenant-owned document requires tenant-level permission.
    expect(svc.hasScopedDocumentPermission(auth, 'tenant', null, null, ['document:read'])).toBe(
      false,
    );
  });

  it('translates DB integrity and quota errors safely without leaking SQL', () => {
    expect(() =>
      translateDocumentDbError({ message: 'STORAGE_QUOTA_EXCEEDED' }, 'fallback'),
    ).toThrow(PayloadTooLargeException);
    expect(() =>
      translateDocumentDbError({ message: 'folder hierarchy cycle detected' }, 'fallback'),
    ).toThrow(ConflictException);
    expect(() => translateDocumentDbError({ code: '42501' }, 'fallback')).toThrow(
      ForbiddenException,
    );
  });

  it('allows document:create-only actors to list minimal member options without membership:read and denies unauthorised actors', async () => {
    const mockDb = {
      execute: async () => ({
        rows: [
          {
            id: '03000000-0000-4000-8000-000000000001',
            display_name: 'Alice Controller',
            job_title: 'Document Controller',
          },
        ],
      }),
    };
    const buildSvc = (tenantPermissions: string[]) => {
      const mockScope = {
        runInTenant: async (_p: unknown, fn: (db: unknown, auth: unknown) => Promise<unknown>) =>
          fn(mockDb, {
            tenantId: TENANT_ID,
            actorUserId: PROFILE_ID,
            scoped: {
              tenantPermissions,
              companyPermissions: {},
              departmentPermissions: {},
            },
          }),
        hasTenantPermission: (
          auth: { scoped: { tenantPermissions: string[] } },
          ...any: string[]
        ) => any.some((code) => auth.scoped.tenantPermissions.includes(code)),
        getAuthorisedCompanyIdsFor: () => [],
      } as unknown as TenantScopeService;
      const cfg = { get: () => 15 } as unknown as ConfigService;
      return new DocumentsService(mockScope, new DocumentAccessService(), cfg as never);
    };

    const allowed = await buildSvc(['document:create']).listDocumentMemberOptions({} as never);
    expect(allowed).toEqual([
      {
        id: '03000000-0000-4000-8000-000000000001',
        displayName: 'Alice Controller',
        jobTitle: 'Document Controller',
        status: 'active',
      },
    ]);

    await expect(
      buildSvc(['dashboard:read']).listDocumentMemberOptions({} as never),
    ).rejects.toThrow(ForbiddenException);
  });
});
