import { Controller, Get, type INestApplication, Module, NotFoundException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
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
import {
  EMAIL_TRANSPORT_CLIENT,
  type EmailTransportClient,
} from '../src/modules/email/email.service.js';
import {
  SUPABASE_ADMIN_PORT,
  type SupabaseAdminPort,
} from '../src/modules/platform/supabase-admin.service.js';

// This permission probe belongs only to the guard tests.
@ApiExcludeController()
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
  mfaEnforcedTenantUserAuthId: '12121212-1212-4121-8121-121212121212',
  privilegedTenantAdminOptionalMfaAuthId: '34343434-3434-4343-8343-343434343434',
  alwaysPendingRecoveryAuthId: '56565656-5656-4565-8565-565656565656',
};

describe('Authentication, Identity Resolution, RBAC & Platform Boundary (e2e)', () => {
  let app: INestApplication;
  let signingKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  let pendingActivated = false;
  let recoveryEmailMode: 'sent' | 'failed' = 'sent';
  let sentRecoveryEmails: Array<{ to: string[]; subject: string; html: string }> = [];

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
    process.env.APP_BASE_URL = 'http://localhost:3000';
    process.env.RESEND_API_KEY = 're_test_key_placeholder';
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
          case USERS.mfaEnforcedTenantUserAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000006',
              authUserId,
              displayName: 'MFA Enforced Tenant Admin',
              firstName: 'Sam',
              lastName: 'Taylor',
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: null,
            };
          case USERS.privilegedTenantAdminOptionalMfaAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000007',
              authUserId,
              displayName: 'Privileged Admin Optional Tenant MFA',
              firstName: 'Casey',
              lastName: 'Brooks',
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: null,
            };
          case USERS.alwaysPendingRecoveryAuthId:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000008',
              authUserId,
              displayName: 'Still Pending User',
              firstName: null,
              lastName: null,
              accountStatus: 'pending_activation',
              lastLoginAt: null,
              platformAssignment: null,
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
              mfaRequired: false,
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
        if (userProfileId === '01000000-0000-4000-8000-000000000006') {
          return [
            {
              workspaceType: 'tenant',
              tenantId: TENANT_2,
              tenantName: 'Helios Infrastructure Group',
              tenantSlug: 'helios-group',
              lifecycleStatus: 'active',
              membershipId: '03000000-0000-4000-8000-000000000006',
              platformRole: null,
              mfaRequired: true,
              roles: [
                {
                  assignmentId: '04000000-0000-4000-8000-000000000006',
                  scopeLevel: 'tenant',
                  companyId: null,
                  companyName: null,
                  departmentId: null,
                  departmentName: null,
                  roleCode: 'tenant_admin',
                  roleName: 'Tenant Administrator',
                },
              ],
            },
          ];
        }
        if (userProfileId === '01000000-0000-4000-8000-000000000007') {
          return [
            {
              workspaceType: 'tenant',
              tenantId: TENANT_1,
              tenantName: 'Meridian Holdings (Demo)',
              tenantSlug: 'meridian-demo',
              lifecycleStatus: 'active',
              membershipId: '03000000-0000-4000-8000-000000000007',
              platformRole: null,
              mfaRequired: false,
              roles: [
                {
                  assignmentId: '04000000-0000-4000-8000-000000000007',
                  scopeLevel: 'tenant',
                  companyId: null,
                  companyName: null,
                  departmentId: null,
                  departmentName: null,
                  roleCode: 'custom_admin',
                  roleName: 'Custom Workspace Admin',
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
        if (tenantId === TENANT_2 && userProfileId === '01000000-0000-4000-8000-000000000006') {
          return ['document:approve', 'document:read', 'tenant:read'];
        }
        if (tenantId === TENANT_1 && userProfileId === '01000000-0000-4000-8000-000000000007') {
          return [
            'tenant:configure',
            'rbac:manage',
            'document:read',
            'document:approve',
            'tenant:read',
          ];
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

    const fakeEmailClient: EmailTransportClient = {
      async send(payload) {
        if (recoveryEmailMode === 'failed') {
          return {
            error: {
              name: 'validation_error',
              message: 'SMTP/API temporary outage',
              statusCode: 503,
            },
          };
        }
        sentRecoveryEmails.push({ to: payload.to, subject: payload.subject, html: payload.html });
        return { id: 're_recovery_123', error: null };
      },
    };

    const fakeSupabaseAdmin: SupabaseAdminPort = {
      isConfigured: () => true,
      async findUserByEmail(email) {
        if (email === 'active.recovery@example.test') {
          return {
            id: USERS.companyManagerAuthId,
            email,
            isConfirmed: true,
            factorsCount: 0,
            hasVerifiedTotp: false,
          };
        }
        if (email === 'suspended.recovery@example.test') {
          return {
            id: USERS.suspendedAuthId,
            email,
            isConfirmed: true,
            factorsCount: 0,
            hasVerifiedTotp: false,
          };
        }
        if (email === 'deactivated.recovery@example.test') {
          return {
            id: USERS.deactivatedAuthId,
            email,
            isConfirmed: true,
            factorsCount: 0,
            hasVerifiedTotp: false,
          };
        }
        if (email === 'pending.recovery@example.test') {
          return {
            id: USERS.alwaysPendingRecoveryAuthId,
            email,
            isConfirmed: true,
            factorsCount: 0,
            hasVerifiedTotp: false,
          };
        }
        if (email === 'unconfirmed.recovery@example.test') {
          return {
            id: USERS.companyManagerAuthId,
            email,
            isConfirmed: false,
            factorsCount: 0,
            hasVerifiedTotp: false,
          };
        }
        return null;
      },
      async generateInviteLink() {
        return { authUserId: null, actionLink: null };
      },
      async generateRecoveryLink(params) {
        return {
          authUserId: USERS.companyManagerAuthId,
          actionLink: `https://e2e-project.supabase.co/auth/v1/verify?redirect_to=${encodeURIComponent(params.redirectTo)}`,
          hashedToken: 'hashed-recovery-tok-123',
        };
      },
      async listAuthUsersMap() {
        return new Map();
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, TestProtectedRoutesModule],
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(jwksResolver)
      .overrideProvider(IDENTITY_STORE_PORT)
      .useValue(fakeStore)
      .overrideProvider(SUPABASE_ADMIN_PORT)
      .useValue(fakeSupabaseAdmin)
      .overrideProvider(EMAIL_TRANSPORT_CLIENT)
      .useValue(fakeEmailClient)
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

  it('enforces tenant mfaRequired policy across /me, workspace selection, and protected tenant routes', async () => {
    const optionalMfaToken = await signToken({ sub: USERS.companyManagerAuthId, aal: 'aal1' });
    const meOptional = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${optionalMfaToken}`)
      .expect(200);
    expect(meOptional.body.activeWorkspace.mfaRequired).toBe(false);

    await request(app.getHttpServer())
      .post('/api/v1/auth/workspace')
      .set('Authorization', `Bearer ${optionalMfaToken}`)
      .send({ workspaceType: 'tenant', tenantId: TENANT_1 })
      .expect(201);

    await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${optionalMfaToken}`)
      .set('X-Tenant-Id', TENANT_1)
      .set('X-Company-Id', COMPANY_A)
      .expect(200);

    const adminAal2Token = await signToken({ sub: USERS.platformSuperAdminAuthId, aal: 'aal2' });
    const meAdmin = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${adminAal2Token}`)
      .expect(200);
    expect(meAdmin.body.activeWorkspace.mfaRequired).toBe(true);

    const enforcedAal1Token = await signToken({
      sub: USERS.mfaEnforcedTenantUserAuthId,
      aal: 'aal1',
    });
    const meEnforced = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${enforcedAal1Token}`)
      .expect(200);
    expect(meEnforced.body.activeWorkspace.mfaRequired).toBe(true);

    const wsDenied = await request(app.getHttpServer())
      .post('/api/v1/auth/workspace')
      .set('Authorization', `Bearer ${enforcedAal1Token}`)
      .send({ workspaceType: 'tenant', tenantId: TENANT_2 })
      .expect(403);
    expect(wsDenied.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    const routeDenied = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${enforcedAal1Token}`)
      .set('X-Tenant-Id', TENANT_2)
      .expect(403);
    expect(routeDenied.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    const enforcedAal2Token = await signToken({
      sub: USERS.mfaEnforcedTenantUserAuthId,
      aal: 'aal2',
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/workspace')
      .set('Authorization', `Bearer ${enforcedAal2Token}`)
      .send({ workspaceType: 'tenant', tenantId: TENANT_2 })
      .expect(201);

    const routeAllowed = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${enforcedAal2Token}`)
      .set('X-Tenant-Id', TENANT_2)
      .expect(200);
    expect(routeAllowed.body.approved).toBe(true);
  });

  it('mandates MFA (AAL2) for privileged tenant administrators even when tenant-wide mfaRequired is false', async () => {
    const privAdminAal1 = await signToken({
      sub: USERS.privilegedTenantAdminOptionalMfaAuthId,
      aal: 'aal1',
    });

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${privAdminAal1}`)
      .expect(200);
    expect(meRes.body.activeWorkspace.mfaRequired).toBe(true);

    const wsDenied = await request(app.getHttpServer())
      .post('/api/v1/auth/workspace')
      .set('Authorization', `Bearer ${privAdminAal1}`)
      .send({ workspaceType: 'tenant', tenantId: TENANT_1 })
      .expect(403);
    expect(wsDenied.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    const routeDenied = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${privAdminAal1}`)
      .set('X-Tenant-Id', TENANT_1)
      .expect(403);
    expect(routeDenied.body.code).toBe('MFA_VERIFICATION_REQUIRED');

    const privAdminAal2 = await signToken({
      sub: USERS.privilegedTenantAdminOptionalMfaAuthId,
      aal: 'aal2',
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/workspace')
      .set('Authorization', `Bearer ${privAdminAal2}`)
      .send({ workspaceType: 'tenant', tenantId: TENANT_1 })
      .expect(201);

    const routeAllowed = await request(app.getHttpServer())
      .get('/api/v1/test-protected/approve-document')
      .set('Authorization', `Bearer ${privAdminAal2}`)
      .set('X-Tenant-Id', TENANT_1)
      .expect(200);
    expect(routeAllowed.body.approved).toBe(true);
  });

  it('dispatches branded password recovery email via Resend without enumerating accounts and surfaces delivery failures', async () => {
    recoveryEmailMode = 'sent';
    sentRecoveryEmails = [];

    // Invalid email rejected with 400
    const invalidRes = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'not-an-email' })
      .expect(400);
    expect(invalidRes.body.code).toBe('VALIDATION_FAILED');
    expect(sentRecoveryEmails).toHaveLength(0);

    // Unknown, unconfirmed, suspended, deactivated, and pending accounts return generic 200 and send 0 emails
    for (const email of [
      'unknown@example.test',
      'unconfirmed.recovery@example.test',
      'suspended.recovery@example.test',
      'deactivated.recovery@example.test',
      'pending.recovery@example.test',
    ]) {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/forgot-password')
        .send({ email })
        .expect(200);
      expect(res.body.status).toBe('accepted');
    }
    expect(sentRecoveryEmails).toHaveLength(0);

    // Active confirmed account dispatches branded Resend email containing token_hash recovery link
    const okRes = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'Active.Recovery@Example.Test' })
      .expect(200);
    expect(okRes.body.status).toBe('accepted');
    expect(sentRecoveryEmails).toHaveLength(1);
    expect(sentRecoveryEmails[0]?.to).toEqual(['active.recovery@example.test']);
    expect(sentRecoveryEmails[0]?.subject).toBe('Docstor Security: Reset Your Password');
    expect(sentRecoveryEmails[0]?.html).toContain(
      '/reset-password?token_hash=hashed-recovery-tok-123&amp;type=recovery',
    );

    // Provider delivery error surfaces honest 503 EMAIL_DELIVERY_FAILED instead of silent success
    recoveryEmailMode = 'failed';
    const failRes = await request(app.getHttpServer())
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'active.recovery@example.test' })
      .expect(503);
    expect(failRes.body.code).toBe('EMAIL_DELIVERY_FAILED');
  });
});
