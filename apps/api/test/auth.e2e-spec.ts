import { Controller, Get, type INestApplication, Module, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import request from 'supertest';
import { configureApp } from '../src/app.factory.js';
import { AppModule } from '../src/app.module.js';
import { RequirePermissions } from '../src/modules/auth/auth.decorators.js';
import type { ResolvedIdentityRecord } from '../src/modules/auth/auth.types.js';
import {
  IDENTITY_STORE_PORT,
  type IdentityStorePort,
} from '../src/modules/auth/identity-resolution.service.js';
import { SUPABASE_JWKS_RESOLVER } from '../src/modules/auth/supabase-jwt-verifier.service.js';

@Controller('test-protected')
class TestProtectedController {
  @Get('approve-document')
  @RequirePermissions('document:approve')
  approveDocument() {
    return { approved: true };
  }
}

@Module({
  controllers: [TestProtectedController],
})
class TestProtectedRoutesModule {}

const TENANT_1 = '10000000-0000-4000-8000-000000000001';
const TENANT_2 = '10000000-0000-4000-8000-000000000002';
const COMPANY_A = '20000000-0000-4000-8000-000000000001';
const COMPANY_B = '20000000-0000-4000-8000-000000000002';

const USERS = {
  unknownAuthId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  pendingAuthId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  suspendedAuthId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  deactivatedAuthId: '77777777-7777-4777-8777-777777777777',
  companyManagerAuthId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  platformSuperAdminAuthId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  platformSupportReservedAuthId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  inviteeAuthId: '99999999-9999-4999-8999-999999999999',
};

describe('Authentication, Identity Resolution, RBAC & Platform Boundary (e2e)', () => {
  let app: INestApplication;
  let signingKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  let pendingActivated = false;

  const originalEnv = { ...process.env };

  async function signToken(params: {
    sub: string;
    email?: string;
    aal?: 'aal1' | 'aal2';
    iss?: string;
    aud?: string;
    exp?: string;
  }): Promise<string> {
    return new SignJWT({
      email: params.email ?? 'user@example.test',
      aal: params.aal ?? 'aal1',
      session_id: 'sess-e2e',
    })
      .setProtectedHeader({ alg: 'ES256', kid: 'e2e-es256' })
      .setSubject(params.sub)
      .setIssuer(params.iss ?? 'https://e2e-project.supabase.co/auth/v1')
      .setAudience(params.aud ?? 'authenticated')
      .setExpirationTime(params.exp ?? '10m')
      .sign(signingKey);
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    signingKey = pair.privateKey;
    const jwk = await exportJWK(pair.publicKey);
    jwk.kid = 'e2e-es256';
    jwk.alg = 'ES256';
    jwk.use = 'sig';
    const jwksResolver = createLocalJWKSet({ keys: [jwk] });

    process.env.NODE_ENV = 'test';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.SUPABASE_URL = 'https://e2e-project.supabase.co';
    delete process.env.DATABASE_URL;

    const fakeStore: IdentityStorePort = {
      async findIdentityByAuthUserId(authUserId): Promise<ResolvedIdentityRecord | null> {
        switch (authUserId) {
          case USERS.pendingAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000001',
              authUserId,
              displayName: 'Pending User',
              firstName: null,
              lastName: null,
              accountStatus: pendingActivated ? 'active' : 'pending_activation',
              lastLoginAt: null,
              platformAssignment: {
                id: '02000000-0000-4000-8000-000000000099',
                platformRole: 'platform_super_admin',
                status: 'active',
              },
            };
          case USERS.deactivatedAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000077',
              authUserId,
              displayName: 'Deactivated User',
              firstName: null,
              lastName: null,
              accountStatus: 'deactivated',
              lastLoginAt: null,
              platformAssignment: null,
            };
          case USERS.suspendedAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000002',
              authUserId,
              displayName: 'Suspended User',
              firstName: null,
              lastName: null,
              accountStatus: 'suspended',
              lastLoginAt: null,
              platformAssignment: null,
            };
          case USERS.companyManagerAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000003',
              authUserId,
              displayName: 'Company A Manager',
              firstName: 'Alex',
              lastName: 'Morgan',
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: null,
            };
          case USERS.platformSuperAdminAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000004',
              authUserId,
              displayName: 'Platform Operator',
              firstName: 'Jordan',
              lastName: 'Reed',
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: {
                id: '02000000-0000-4000-8000-000000000001',
                platformRole: 'platform_super_admin',
                status: 'active',
              },
            };
          case USERS.platformSupportReservedAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000005',
              authUserId,
              displayName: 'Reserved Support Role',
              firstName: null,
              lastName: null,
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: {
                id: '02000000-0000-4000-8000-000000000002',
                platformRole: 'platform_support_admin',
                status: 'active',
              },
            };
          default:
            return null;
        }
      },

      async listWorkspacesForUser(userProfileId) {
        if (userProfileId === '01000000-0000-4000-8000-000000000003') {
          return [
            {
              workspaceType: 'tenant',
              tenantId: TENANT_1,
              tenantName: 'Meridian Holdings (Demo)',
              tenantSlug: 'meridian-demo',
              lifecycleStatus: 'active',
              membershipId: '03000000-0000-4000-8000-000000000001',
              platformRole: null,
              roles: [
                {
                  assignmentId: '04000000-0000-4000-8000-000000000001',
                  scopeLevel: 'company',
                  companyId: COMPANY_A,
                  companyName: 'Company Alpha',
                  departmentId: null,
                  departmentName: null,
                  roleCode: 'company_manager',
                  roleName: 'Company Manager',
                },
              ],
            },
          ];
        }
        return [];
      },

      async evaluatePermissions({ tenantId, userProfileId, companyId }) {
        if (
          tenantId === TENANT_1 &&
          userProfileId === '01000000-0000-4000-8000-000000000003' &&
          (!companyId || companyId === COMPANY_A)
        ) {
          return ['document:approve', 'document:read', 'tenant:read'];
        }
        return [];
      },

      async activateProfile({ authUserId, displayName }) {
        if (authUserId === USERS.pendingAuthId) {
          pendingActivated = true;
        }
        return {
          id: '01000000-0000-4000-8000-000000000001',
          status: 'active',
          displayName: displayName ?? 'Pending User',
        };
      },

      async acceptInvitation({ authUserId, emailNormalized }) {
        if (authUserId !== USERS.inviteeAuthId || emailNormalized !== 'invited@example.test') {
          throw new NotFoundException({
            code: 'INVITATION_INVALID',
            message: 'No valid pending invitation exists for your account.',
          });
        }
        return {
          userProfileId: '01000000-0000-4000-8000-000000000099',
          tenantId: TENANT_1,
          membershipId: '03000000-0000-4000-8000-000000000099',
          invitationId: '05000000-0000-4000-8000-000000000099',
        };
      },

      async recordLogin() {
        return;
      },

      async getPlatformOverviewStats() {
        return { bootstrapCompleted: true, tenantCount: 2 };
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, TestProtectedRoutesModule],
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(jwksResolver)
      .overrideProvider(IDENTITY_STORE_PORT)
      .useValue(fakeStore)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = originalEnv;
  });

  it('keeps /api/v1/health public while rejecting unauthenticated /me and /platform calls (401)', async () => {
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(app.getHttpServer()).get('/api/v1/me').expect(401);
    await request(app.getHttpServer()).get('/api/v1/platform/overview').expect(401);
    await request(app.getHttpServer()).get('/api/v1/test-protected/approve-document').expect(401);
  });

  it('rejects valid Supabase JWT when no linked Docstor profile exists (403 IDENTITY_UNLINKED)', async () => {
    const token = await signToken({ sub: USERS.unknownAuthId, email: 'stranger@example.test' });
    const res = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.code).toBe('IDENTITY_UNLINKED');
  });

  it('blocks suspended accounts cleanly (403 ACCOUNT_SUSPENDED)', async () => {
    const token = await signToken({ sub: USERS.suspendedAuthId });
    const res = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
    expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
  });

  it('supports pending_activation isolation and explicit profile activation', async () => {
    const token = await signToken({ sub: USERS.pendingAuthId, email: 'pending@example.test' });

    const meBefore = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(meBefore.body.accountStatus).toBe('pending_activation');
    expect(meBefore.body.effectivePermissions).toEqual([]);
    expect(meBefore.body.availableWorkspaces).toEqual([]);
    expect(meBefore.body.platformAssignment).toBeNull();

    // Pending activation accounts are blocked on all non-activation endpoints
    await request(app.getHttpServer())
      .get('/api/v1/me/workspaces')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    // Deactivated account is rejected completely
    const deactivatedToken = await signToken({ sub: USERS.deactivatedAuthId });
    const deactivatedRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${deactivatedToken}`)
      .expect(403);
    expect(deactivatedRes.body.code).toBe('ACCOUNT_DEACTIVATED');

    // Audit logout works safely
    const logoutRes = await request(app.getHttpServer())
      .post('/api/v1/auth/logout-audit')
      .set('Authorization', `Bearer ${token}`)
      .expect(201);
    expect(logoutRes.body.status).toBe('recorded');

    const activated = await request(app.getHttpServer())
      .post('/api/v1/auth/activate')
      .set('Authorization', `Bearer ${token}`)
      .send({ displayName: 'Activated Operator' })
      .expect(201);
    expect(activated.body.status).toBe('active');
  });

  it('binds invitation acceptance strictly to verified JWT email claim', async () => {
    const wrongInvitee = await signToken({ sub: USERS.inviteeAuthId, email: 'wrong@example.test' });
    await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .set('Authorization', `Bearer ${wrongInvitee}`)
      .send({})
      .expect(404);

    const validInvitee = await signToken({
      sub: USERS.inviteeAuthId,
      email: 'invited@example.test',
    });
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/accept-invitation')
      .set('Authorization', `Bearer ${validInvitee}`)
      .send({ displayName: 'Invited User' })
      .expect(201);
    expect(res.body.tenantId).toBe(TENANT_1);
  });

  it('enforces Platform Admin MFA, active role status, and strict tenant boundary', async () => {
    const tenantUserToken = await signToken({ sub: USERS.companyManagerAuthId, aal: 'aal2' });
    await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${tenantUserToken}`)
      .expect(403);

    const adminAal1Token = await signToken({ sub: USERS.platformSuperAdminAuthId, aal: 'aal1' });
    const aal1Res = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${adminAal1Token}`)
      .expect(403);
    expect(aal1Res.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    const reservedRoleToken = await signToken({
      sub: USERS.platformSupportReservedAuthId,
      aal: 'aal2',
    });
    await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${reservedRoleToken}`)
      .expect(403);

    const adminAal2Token = await signToken({ sub: USERS.platformSuperAdminAuthId, aal: 'aal2' });
    const overview = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${adminAal2Token}`)
      .expect(200);
    expect(overview.body.activePlatformRole).toBe('platform_super_admin');
    expect(overview.body.inactiveReservedRoles).toEqual([
      'platform_support_admin',
      'platform_security_auditor',
    ]);

    // Platform Admin console authority cannot be used to call tenant endpoints.
    await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${adminAal2Token}`)
      .set('X-Workspace-Scope', 'platform')
      .expect(403);
  });

  it('enforces cross-tenant membership denial and company-scoped RBAC isolation', async () => {
    const token = await signToken({ sub: USERS.companyManagerAuthId, aal: 'aal2' });

    // Cross-tenant header rejected
    const crossTenant = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_2)
      .expect(403);
    expect(crossTenant.body.code).toBe('WORKSPACE_FORBIDDEN');

    // Authorised company allowed
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_1)
      .set('X-Company-Id', COMPANY_A)
      .expect(200);
    expect(allowed.body.approved).toBe(true);

    // Unauthorised sibling company inside same tenant denied
    const siblingDenied = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_1)
      .set('X-Company-Id', COMPANY_B)
      .expect(403);
    expect(siblingDenied.body.code).toBe('INSUFFICIENT_PERMISSION');
  });
});
