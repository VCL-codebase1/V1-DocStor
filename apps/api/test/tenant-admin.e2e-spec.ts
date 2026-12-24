import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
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
import type { DatabaseService } from '../src/modules/database/database.service.js';
import { MembershipsService } from '../src/modules/tenant-admin/memberships.service.js';
import { OrganisationService } from '../src/modules/tenant-admin/organisation.service.js';
import { RolesService } from '../src/modules/tenant-admin/roles.service.js';
import { TenantAdminService } from '../src/modules/tenant-admin/tenant-admin.service.js';
import { TenantInvitationsService } from '../src/modules/tenant-admin/tenant-invitations.service.js';
import {
  TenantScopeService,
  translateTenantDbError,
  type TenantScopedAuthority,
} from '../src/modules/tenant-admin/tenant-scope.service.js';

const TENANT_ID = '10000000-0000-4000-8000-000000000099';
const COMPANY_A_ID = '20000000-0000-4000-8000-000000000001';
const COMPANY_B_ID = '20000000-0000-4000-8000-000000000002';
const DEPT_A_ID = '21000000-0000-4000-8000-000000000001';
const ROLE_ID = '22000000-0000-4000-8000-000000000001';
const INVITE_ID = '23000000-0000-4000-8000-000000000001';

const TENANT_ADMIN_AUTH_ID = 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa01';
const TENANT_ADMIN_PROFILE_ID = '01000000-0000-4000-8000-000000000901';
const PLATFORM_ONLY_AUTH_ID = 'bbbb2222-bbbb-4bbb-8bbb-bbbbbbbbbb02';
const PLATFORM_ONLY_PROFILE_ID = '01000000-0000-4000-8000-000000000902';

describe('Tenant Administration, Organisation Management & Dynamic RBAC API (e2e)', () => {
  let app: INestApplication;
  let signingKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  const originalEnv = { ...process.env };

  async function signToken(params: {
    sub: string;
    email?: string;
    aal?: 'aal1' | 'aal2';
    mfaOffsetSeconds?: number | null;
    sessionId?: string;
  }): Promise<string> {
    const nowSec = Math.floor(Date.now() / 1000);
    const mfaTs =
      params.mfaOffsetSeconds === null ? null : nowSec - (params.mfaOffsetSeconds ?? 10);
    const payload: Record<string, unknown> = {
      email: params.email ?? 'tadmin@v1-docstor.test',
      aal: params.aal ?? 'aal2',
      session_id: params.sessionId ?? 'sess-tadmin-e2e',
      amr:
        (params.aal ?? 'aal2') === 'aal2' && mfaTs !== null
          ? [
              { method: 'password', timestamp: nowSec - 60 },
              { method: 'totp', timestamp: mfaTs },
            ]
          : [{ method: 'password', timestamp: nowSec - 60 }],
    };

    return new SignJWT(payload)
      .setProtectedHeader({ alg: 'ES256', kid: 'tadmin-e2e-es256' })
      .setSubject(params.sub)
      .setIssuer('https://e2e-tadmin.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setIssuedAt(nowSec - 10)
      .setExpirationTime('1h')
      .sign(signingKey);
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    signingKey = pair.privateKey;
    const jwk = await exportJWK(pair.publicKey);
    jwk.kid = 'tadmin-e2e-es256';
    jwk.alg = 'ES256';
    jwk.use = 'sig';

    process.env.NODE_ENV = 'test';
    process.env.SWAGGER_ENABLED = 'true';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.SUPABASE_URL = 'https://e2e-tadmin.supabase.co';
    process.env.APP_BASE_URL = 'http://localhost:3000';
    process.env.PRIVILEGED_SESSION_IDLE_MINUTES = '30';
    process.env.PRIVILEGED_SESSION_MAX_HOURS = '12';
    process.env.STEP_UP_MAX_AGE_MINUTES = '15';
    delete process.env.DATABASE_URL;

    const fakeIdentityStore: IdentityStorePort = {
      async findIdentityByAuthUserId(authUserId): Promise<ResolvedIdentityRecord | null> {
        if (authUserId === TENANT_ADMIN_AUTH_ID) {
          return {
            userProfileId: TENANT_ADMIN_PROFILE_ID,
            authUserId,
            displayName: 'Tenant Admin E2E',
            firstName: 'Tenant',
            lastName: 'Admin',
            accountStatus: 'active',
            lastLoginAt: null,
            platformAssignment: null,
          };
        }
        if (authUserId === PLATFORM_ONLY_AUTH_ID) {
          return {
            userProfileId: PLATFORM_ONLY_PROFILE_ID,
            authUserId,
            displayName: 'Platform Only E2E',
            firstName: 'Platform',
            lastName: 'Only',
            accountStatus: 'active',
            lastLoginAt: null,
            platformAssignment: {
              id: '02000000-0000-4000-8000-000000000902',
              platformRole: 'platform_super_admin',
              status: 'active',
            },
          };
        }
        return null;
      },
      async listWorkspacesForUser(userProfileId) {
        if (userProfileId === TENANT_ADMIN_PROFILE_ID) {
          return [
            {
              workspaceType: 'tenant',
              tenantId: TENANT_ID,
              tenantSlug: 'clean-real-tenant',
              tenantName: 'Clean Real Tenant',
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
              mfaRequired: false,
            },
          ];
        }
        return [];
      },
      async evaluatePermissions() {
        return [
          'tenant:read',
          'tenant:configure',
          'organisation:manage',
          'rbac:manage',
          'rbac:delegate',
          'membership:manage',
          'audit:read',
          'dashboard:read',
        ];
      },
      async activateProfile() {
        return { id: TENANT_ADMIN_PROFILE_ID, status: 'active', displayName: 'Tenant Admin E2E' };
      },
      async acceptInvitation() {
        return {
          userProfileId: TENANT_ADMIN_PROFILE_ID,
          tenantId: TENANT_ID,
          membershipId: '03000000-0000-4000-8000-000000000001',
          invitationId: INVITE_ID,
        };
      },
      async recordLogin() {},
      async getPlatformOverviewStats() {
        return { bootstrapCompleted: true, tenantCount: 1 };
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(createLocalJWKSet({ keys: [jwk] }))
      .overrideProvider(IDENTITY_STORE_PORT)
      .useValue(fakeIdentityStore)
      .overrideProvider(TenantAdminService)
      .useValue({
        getOverview: async () => ({
          tenantId: TENANT_ID,
          tenantName: 'Clean Real Tenant',
          tenantSlug: 'clean-real-tenant',
          tenantStatus: 'active',
          scopeType: 'tenant',
          totalCompanies: 0,
          activeCompanies: 0,
          totalDepartments: 0,
          totalBranches: 0,
          activeMembers: 1,
          pendingInvitations: 0,
          configuredRoles: 6,
          allocatedQuotaBytes: '10737418240',
          usedBytes: '0',
          onboarding: {
            completedCount: 1,
            totalActionableCount: 8,
            percentComplete: 13,
            milestones: [
              {
                key: 'admin_activated',
                title: 'Administrator activated',
                description: 'Initial administrator is active.',
                status: 'completed',
                href: null,
              },
              {
                key: 'document_library_setup',
                title: 'Document library setup',
                description: 'Upcoming document module.',
                status: 'upcoming',
                href: null,
              },
            ],
          },
          recentActivity: [],
        }),
        getSettings: async () => ({
          tenantId: TENANT_ID,
          slug: 'clean-real-tenant',
          displayName: 'Clean Real Tenant',
          legalName: 'Clean Real Tenant Ltd',
          tenantType: 'enterprise',
          status: 'active',
          countryCode: 'NG',
          timezone: 'Africa/Lagos',
          locale: 'en-GB',
          mfaRequired: false,
          sessionTimeoutMinutes: 480,
          defaultReviewCycleDays: 365,
          invitationExpiryHours: 72,
          allowCompanyBrandingOverride: false,
          allowCompanyReviewOverride: false,
          allocatedQuotaBytes: '10737418240',
          usedBytes: '0',
          settingsReviewedAt: null,
          updatedAt: new Date().toISOString(),
        }),
        updateSettings: async (_p: unknown, body: Record<string, unknown>) => ({
          tenantId: TENANT_ID,
          displayName: body.displayName ?? 'Clean Real Tenant',
          settingsReviewedAt: new Date().toISOString(),
        }),
        getOnboarding: async () => ({
          completedCount: 1,
          totalActionableCount: 8,
          percentComplete: 13,
          milestones: [],
        }),
        getDashboardOverview: async () => ({
          tenantId: TENANT_ID,
          tenantName: 'Clean Real Tenant',
          tenantStatus: 'active',
          scopeType: 'tenant',
          companiesCount: 0,
          activeCompaniesCount: 0,
          departmentsCount: 0,
          branchesCount: 0,
          activeMembersCount: 1,
          pendingInvitationsCount: 0,
          configuredRolesCount: 6,
          allocatedQuotaBytes: '10737418240',
          usedBytes: '0',
          documentsStatus: 'upcoming',
          onboarding: null,
          recentActivity: [],
        }),
        listAuditEvents: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
      })
      .overrideProvider(OrganisationService)
      .useValue({
        listCompanies: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
        createCompany: async () => {
          throw new ConflictException({
            code: 'HIERARCHY_CYCLE_DETECTED',
            message: 'That parent assignment would create a circular organisational hierarchy.',
          });
        },
        transitionCompanyStatus: async (_p: unknown, id: string, action: string) => ({
          id,
          status: action === 'suspend' ? 'suspended' : 'active',
        }),
      })
      .overrideProvider(MembershipsService)
      .useValue({
        listMemberships: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
        transitionMembershipStatus: async () => {
          throw new ConflictException({
            code: 'LAST_TENANT_ADMIN_PROTECTED',
            message:
              'Cannot complete this operation because at least one eligible active Tenant Administrator must remain.',
          });
        },
      })
      .overrideProvider(RolesService)
      .useValue({
        listPermissions: async () => [],
        listRoles: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
        createRole: async (_p: unknown, body: Record<string, unknown>) => ({
          id: ROLE_ID,
          name: body.name,
          code: body.code,
          isSystemTemplate: false,
          status: 'active',
        }),
        updateRole: async () => {
          throw new ForbiddenException({
            code: 'SYSTEM_ROLE_PROTECTED',
            message: 'System role templates cannot be modified directly.',
          });
        },
        assignRole: async () => {
          throw new ForbiddenException({
            code: 'SELF_ELEVATION_DENIED',
            message: 'You cannot assign roles to yourself to elevate authority.',
          });
        },
      })
      .overrideProvider(TenantInvitationsService)
      .useValue({
        checkTenantInvitationEmail: async (_principal: unknown, email: string) => ({
          available: email !== 'taken@example.test',
        }),
        listInvitations: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
        createInvitation: async () => ({
          invitationId: INVITE_ID,
          deliveryStatus: 'sent',
          deliveryError: null,
          expiresAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
        }),
        resendInvitation: async () => ({
          invitationId: INVITE_ID,
          deliveryStatus: 'reconciled_existing_user',
          deliveryError: null,
        }),
        revokeInvitation: async () => ({ id: INVITE_ID, status: 'revoked' }),
      })
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = originalEnv;
  });

  it('denies unauthenticated access (401) across tenant administration routes', async () => {
    const routes = [
      '/api/v1/tenant/overview',
      '/api/v1/tenant/settings',
      '/api/v1/tenant/onboarding',
      '/api/v1/dashboard/overview',
      '/api/v1/audit/events',
      '/api/v1/companies',
      '/api/v1/departments',
      '/api/v1/branches',
      '/api/v1/memberships',
      '/api/v1/permissions',
      '/api/v1/roles',
      '/api/v1/invitations',
    ];
    for (const route of routes) {
      await request(app.getHttpServer()).get(route).expect(401);
    }
  });

  it('denies Platform-only Super Admin without tenant membership on tenant endpoints', async () => {
    const token = await signToken({ sub: PLATFORM_ONLY_AUTH_ID });
    await request(app.getHttpServer())
      .get('/api/v1/tenant/overview')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .expect(403);
  });

  it('accepts a single comparison scope and rejects a mixed company and department', async () => {
    const token = await signToken({ sub: TENANT_ADMIN_AUTH_ID, aal: 'aal2' });
    const catalogue = () =>
      request(app.getHttpServer())
        .get('/api/v1/permissions')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Tenant-Id', TENANT_ID);
    await catalogue().expect(200);
    await catalogue().query({ companyId: COMPANY_A_ID }).expect(200);
    await catalogue().query({ departmentId: DEPT_A_ID }).expect(200);
    await catalogue().query({ companyId: COMPANY_A_ID, departmentId: DEPT_A_ID }).expect(400);
  });

  it('enforces mandatory AAL2 MFA for privileged Tenant Admin even when tenant mfa_required=false', async () => {
    const aal1Token = await signToken({ sub: TENANT_ADMIN_AUTH_ID, aal: 'aal1' });
    const res = await request(app.getHttpServer())
      .get('/api/v1/tenant/overview')
      .set('Authorization', `Bearer ${aal1Token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .expect(403);
    expect(res.body.code).toBe('MFA_VERIFICATION_REQUIRED');
  });

  it('enforces fresh Step-Up MFA (15m window) on sensitive tenant mutations', async () => {
    const staleToken = await signToken({
      sub: TENANT_ADMIN_AUTH_ID,
      aal: 'aal2',
      mfaOffsetSeconds: 1800,
    });
    const freshToken = await signToken({
      sub: TENANT_ADMIN_AUTH_ID,
      aal: 'aal2',
      mfaOffsetSeconds: 15,
    });

    const staleRes = await request(app.getHttpServer())
      .patch('/api/v1/tenant/settings')
      .set('Authorization', `Bearer ${staleToken}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({ displayName: 'Updated Tenant Name' })
      .expect(403);
    expect(staleRes.body.code).toBe('STEP_UP_MFA_REQUIRED');

    await request(app.getHttpServer())
      .patch('/api/v1/tenant/settings')
      .set('Authorization', `Bearer ${freshToken}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({ displayName: 'Updated Tenant Name' })
      .expect(200);
  });

  it('returns honest empty dashboard with documentsStatus=upcoming and zero demo fallback', async () => {
    const token = await signToken({ sub: TENANT_ADMIN_AUTH_ID });
    const res = await request(app.getHttpServer())
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .expect(200);
    expect(res.body.documentsStatus).toBe('upcoming');
    expect(res.body.companiesCount).toBe(0);
    expect(res.body.usedBytes).toBe('0');
  });

  it('surfaces HIERARCHY_CYCLE_DETECTED, LAST_TENANT_ADMIN_PROTECTED, SYSTEM_ROLE_PROTECTED, and SELF_ELEVATION_DENIED', async () => {
    const token = await signToken({ sub: TENANT_ADMIN_AUTH_ID });

    const cycleRes = await request(app.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({
        displayName: 'Loop Co',
        legalName: 'Loop Co Ltd',
        companyCode: 'LOOP',
        countryCode: 'NG',
      })
      .expect(409);
    expect(cycleRes.body.code).toBe('HIERARCHY_CYCLE_DETECTED');

    const lastAdminRes = await request(app.getHttpServer())
      .post(`/api/v1/memberships/${ROLE_ID}/suspend`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({ reason: 'Testing last tenant admin guard' })
      .expect(409);
    expect(lastAdminRes.body.code).toBe('LAST_TENANT_ADMIN_PROTECTED');

    const sysRoleRes = await request(app.getHttpServer())
      .patch(`/api/v1/roles/${ROLE_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({ name: 'Hacked Template' })
      .expect(403);
    expect(sysRoleRes.body.code).toBe('SYSTEM_ROLE_PROTECTED');

    const selfElevRes = await request(app.getHttpServer())
      .post(`/api/v1/memberships/${ROLE_ID}/role-assignments`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({ roleId: ROLE_ID, scopeType: 'tenant' })
      .expect(403);
    expect(selfElevRes.body.code).toBe('SELF_ELEVATION_DENIED');
  });

  it('normalizes and validates employee email availability requests', async () => {
    const token = await signToken({ sub: TENANT_ADMIN_AUTH_ID });
    const lookup = (email: string) =>
      request(app.getHttpServer())
        .post('/api/v1/invitations/check-email')
        .set('Authorization', `Bearer ${token}`)
        .set('X-Tenant-Id', TENANT_ID)
        .send({ email });
    await lookup('bad').expect(400);
    await lookup('  Taken@Example.Test  ').expect(200, { available: false });
    await lookup('new@example.test').expect(200, { available: true });
  });

  it('validates invitation payload and separates delivery status from acceptance', async () => {
    const token = await signToken({ sub: TENANT_ADMIN_AUTH_ID });

    await request(app.getHttpServer())
      .post('/api/v1/invitations')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({
        email: 'bad-email',
        displayName: 'Invalid User',
        roleAssignments: [],
      })
      .expect(400);

    const created = await request(app.getHttpServer())
      .post('/api/v1/invitations')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({
        email: 'employee@clean-tenant.test',
        displayName: 'Clean Employee',
        membershipType: 'employee',
        roleAssignments: [{ roleId: ROLE_ID, scopeType: 'tenant' }],
      })
      .expect(201);
    expect(created.body.deliveryStatus).toBe('sent');

    const resent = await request(app.getHttpServer())
      .post(`/api/v1/invitations/${INVITE_ID}/resend`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Tenant-Id', TENANT_ID)
      .send({})
      .expect(201);
    expect(resent.body.deliveryStatus).toBe('reconciled_existing_user');
  });

  it('enforces TenantScopeService delegation ceiling, scope boundaries, and DB error translation', async () => {
    const scopeSvc = new TenantScopeService({ isConfigured: () => false } as DatabaseService);

    const companyAdminAuth: TenantScopedAuthority = {
      membershipId: '00000000-0000-4000-8000-000000000001',
      tenantId: TENANT_ID,
      actorUserId: TENANT_ADMIN_PROFILE_ID,
      correlationId: 'corr-1',
      scoped: {
        tenantPermissions: [],
        companyPermissions: {
          [COMPANY_A_ID]: ['rbac:role_assign', 'document:read'],
        },
        departmentPermissions: {
          [DEPT_A_ID]: ['document:create'],
        },
        allPermissions: ['rbac:role_assign', 'document:read', 'document:create'],
      },
      hasTenantWideOrgRead: false,
      hasTenantWideMemberRead: false,
      authorisedCompanyIds: [COMPANY_A_ID],
      authorisedDepartmentIds: [DEPT_A_ID],
    };

    expect(scopeSvc.hasTenantPermission(companyAdminAuth, 'document:read')).toBe(false);
    expect(scopeSvc.hasCompanyPermission(companyAdminAuth, COMPANY_A_ID, 'document:read')).toBe(
      true,
    );
    expect(scopeSvc.hasCompanyPermission(companyAdminAuth, COMPANY_B_ID, 'document:read')).toBe(
      false,
    );
    expect(
      scopeSvc.hasDepartmentPermission(
        companyAdminAuth,
        COMPANY_A_ID,
        DEPT_A_ID,
        'document:create',
      ),
    ).toBe(true);
    expect(scopeSvc.getDelegablePermissionSet(companyAdminAuth, 'tenant').size).toBe(0);

    const mockDb = {
      execute: async () => ({ rows: [] }),
    } as never;

    await expect(
      scopeSvc.assertDelegationCeiling(mockDb, companyAdminAuth, {
        scopeType: 'company',
        companyId: COMPANY_A_ID,
        permissionCodes: ['document:delete'],
        delegableCatalog: new Map([['document:delete', { isDelegable: true }]]),
        targetEntityType: 'role',
        targetEntityId: ROLE_ID,
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      scopeSvc.assertDelegationCeiling(mockDb, companyAdminAuth, {
        scopeType: 'company',
        companyId: COMPANY_A_ID,
        permissionCodes: ['platform:tenant_create'],
        delegableCatalog: new Map(),
        targetEntityType: 'role',
        targetEntityId: ROLE_ID,
      }),
    ).rejects.toThrow(ForbiddenException);

    expect(() =>
      translateTenantDbError(new Error('LAST_TENANT_ADMIN_PROTECTED'), 'fallback'),
    ).toThrow(ConflictException);
    expect(() => translateTenantDbError(new Error('hierarchy cycle detected'), 'fallback')).toThrow(
      ConflictException,
    );
    expect(() => translateTenantDbError({ code: '23505' }, 'fallback')).toThrow(ConflictException);
    expect(() => translateTenantDbError({ code: '23503' }, 'fallback')).toThrow(
      BadRequestException,
    );
    expect(() => translateTenantDbError({ code: '42501' }, 'fallback')).toThrow(ForbiddenException);
  });
});
