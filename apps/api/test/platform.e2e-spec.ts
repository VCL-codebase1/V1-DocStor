import type { INestApplication } from '@nestjs/common';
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
import {
  EMAIL_TRANSPORT_CLIENT,
  type EmailTransportClient,
} from '../src/modules/email/email.service.js';
import {
  PLATFORM_STORE_PORT,
  type PlatformStorePort,
} from '../src/modules/platform/platform.service.js';
import {
  SUPABASE_ADMIN_PORT,
  type SupabaseAdminPort,
} from '../src/modules/platform/supabase-admin.service.js';

const PLATFORM_ADMIN_PROFILE_ID = '01000000-0000-4000-8000-000000000101';
const PLATFORM_ADMIN_AUTH_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01';
const PLATFORM_ADMIN_ASSIGNMENT_ID = '02000000-0000-4000-8000-000000000101';
const SECOND_ADMIN_ASSIGNMENT_ID = '02000000-0000-4000-8000-000000000102';

const RESERVED_SUPPORT_AUTH_ID = 'ffffffff-ffff-4fff-8fff-ffffffffff02';
const RESERVED_AUDITOR_AUTH_ID = 'ffffffff-ffff-4fff-8fff-ffffffffff03';
const TENANT_USER_AUTH_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddd04';
const PENDING_ADMIN_AUTH_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb05';

const EXISTING_TENANT_ID = '10000000-0000-4000-8000-000000000011';
const CREATED_TENANT_ID = '10000000-0000-4000-8000-000000000022';
const PLATFORM_INVITE_ID = '30000000-0000-4000-8000-000000000001';
const TENANT_INVITE_ID = '30000000-0000-4000-8000-000000000002';

describe('Platform Administration Console & Branded Email API (e2e)', () => {
  let app: INestApplication;
  let signingKey: Awaited<ReturnType<typeof generateKeyPair>>['privateKey'];
  const originalEnv = { ...process.env };

  let emailMode: 'sent' | 'failed' | 'not_configured' = 'sent';
  let emailExistingUser: 'none' | 'confirmed' | 'unconfirmed' = 'none';
  let includeArchivedArtifact = false;
  let activeAdminCount = 2;
  let tenantStatus = 'active';
  let invitationDeliveryRecords: Array<{
    invitationId: string;
    deliveryStatus: string;
    deliveryError?: string;
  }> = [];
  let sentEmails: Array<{ to: string[]; subject: string; html: string }> = [];

  async function signToken(params: {
    sub: string;
    email?: string;
    aal?: 'aal1' | 'aal2';
    sessionId?: string;
    iatOffsetSeconds?: number;
    passwordOffsetSeconds?: number;
    mfaOffsetSeconds?: number | null;
    mfaMethod?: string;
  }): Promise<string> {
    const nowSec = Math.floor(Date.now() / 1000);
    const iat = nowSec - (params.iatOffsetSeconds ?? 5);
    const passwordTs = nowSec - (params.passwordOffsetSeconds ?? params.iatOffsetSeconds ?? 5);
    const mfaTs = params.mfaOffsetSeconds === null ? null : nowSec - (params.mfaOffsetSeconds ?? 5);

    const payload: Record<string, unknown> = {
      email: params.email ?? 'admin@v1-docstor.test',
      aal: params.aal ?? 'aal2',
      session_id: params.sessionId ?? 'sess-platform-e2e',
      amr:
        (params.aal ?? 'aal2') === 'aal2' && mfaTs !== null
          ? [
              { method: 'password', timestamp: passwordTs },
              { method: params.mfaMethod ?? 'totp', timestamp: mfaTs },
            ]
          : [{ method: 'password', timestamp: passwordTs }],
    };

    return new SignJWT(payload)
      .setProtectedHeader({ alg: 'ES256', kid: 'platform-e2e-es256' })
      .setSubject(params.sub)
      .setIssuer('https://e2e-platform.supabase.co/auth/v1')
      .setAudience('authenticated')
      .setIssuedAt(iat)
      .setExpirationTime('1h')
      .sign(signingKey);
  }

  beforeAll(async () => {
    const pair = await generateKeyPair('ES256');
    signingKey = pair.privateKey;
    const jwk = await exportJWK(pair.publicKey);
    jwk.kid = 'platform-e2e-es256';
    jwk.alg = 'ES256';
    jwk.use = 'sig';

    process.env.NODE_ENV = 'test';
    process.env.SWAGGER_ENABLED = 'true';
    process.env.CORS_ORIGIN = 'http://localhost:3000';
    process.env.SUPABASE_URL = 'https://e2e-platform.supabase.co';
    process.env.APP_BASE_URL = 'http://localhost:3000';
    process.env.RESEND_API_KEY = 're_test_key_placeholder';
    process.env.PRIVILEGED_SESSION_IDLE_MINUTES = '30';
    process.env.PRIVILEGED_SESSION_MAX_HOURS = '12';
    process.env.STEP_UP_MAX_AGE_MINUTES = '15';
    delete process.env.DATABASE_URL;

    const fakeIdentityStore: IdentityStorePort = {
      async findIdentityByAuthUserId(authUserId): Promise<ResolvedIdentityRecord | null> {
        switch (authUserId) {
          case PLATFORM_ADMIN_AUTH_ID:
            return {
              userProfileId: PLATFORM_ADMIN_PROFILE_ID,
              authUserId,
              displayName: 'Platform Operator',
              firstName: 'Platform',
              lastName: 'Operator',
              accountStatus: 'active',
              lastLoginAt: new Date(),
              platformAssignment: {
                id: PLATFORM_ADMIN_ASSIGNMENT_ID,
                platformRole: 'platform_super_admin',
                status: 'active',
              },
            };
          case RESERVED_SUPPORT_AUTH_ID:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000102',
              authUserId,
              displayName: 'Reserved Support',
              firstName: null,
              lastName: null,
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: {
                id: '02000000-0000-4000-8000-000000000202',
                platformRole: 'platform_support_admin',
                status: 'active',
              },
            };
          case RESERVED_AUDITOR_AUTH_ID:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000103',
              authUserId,
              displayName: 'Reserved Auditor',
              firstName: null,
              lastName: null,
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: {
                id: '02000000-0000-4000-8000-000000000203',
                platformRole: 'platform_security_auditor',
                status: 'active',
              },
            };
          case TENANT_USER_AUTH_ID:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000104',
              authUserId,
              displayName: 'Tenant User',
              firstName: null,
              lastName: null,
              accountStatus: 'active',
              lastLoginAt: null,
              platformAssignment: null,
            };
          case PENDING_ADMIN_AUTH_ID:
            return {
              userProfileId: '01000000-0000-4000-8000-000000000105',
              authUserId,
              displayName: 'Pending Admin',
              firstName: null,
              lastName: null,
              accountStatus: 'pending_activation',
              lastLoginAt: null,
              platformAssignment: {
                id: '02000000-0000-4000-8000-000000000205',
                platformRole: 'platform_super_admin',
                status: 'active',
              },
            };
          default:
            return null;
        }
      },
      async listWorkspacesForUser() {
        return [];
      },
      async evaluatePermissions() {
        return [];
      },
      async activateProfile(params) {
        return {
          id: PLATFORM_ADMIN_PROFILE_ID,
          status: 'active',
          displayName: params.displayName ?? 'Activated',
        };
      },
      async acceptInvitation() {
        return {
          userProfileId: PLATFORM_ADMIN_PROFILE_ID,
          tenantId: EXISTING_TENANT_ID,
          membershipId: '40000000-0000-4000-8000-000000000001',
          invitationId: TENANT_INVITE_ID,
        };
      },
      async recordLogin() {},
      async getPlatformOverviewStats() {
        return { bootstrapCompleted: true, tenantCount: 2 };
      },
    };

    const fakePlatformStore: PlatformStorePort = {
      async invitationEmailAvailable(email) {
        return emailExistingUser === 'none' || email !== 'existing.user@docstor.test';
      },
      async getOverview() {
        return {
          bootstrap_completed: true,
          tenant_count: includeArchivedArtifact ? '3' : '2',
          active_tenants: '2',
          suspended_tenants: '0',
          active_platform_admins: String(activeAdminCount),
          pending_invitations: '1',
          total_allocated_bytes: includeArchivedArtifact ? '161061273600' : '107374182400',
          total_used_bytes: '0',
          lifecycle_breakdown: includeArchivedArtifact
            ? [
                { status: 'active', count: 2 },
                { status: 'archived', count: 1 },
              ]
            : [{ status: 'active', count: 2 }],
        };
      },
      async listTenants(params) {
        const archivedRow = {
          id: '10000000-0000-4000-8000-000000000099',
          display_name: 'Integration Synthetic Tenant',
          legal_name: 'Integration Synthetic Tenant Ltd',
          slug: 'it-synthetic-archived',
          tenant_type: 'enterprise',
          status: 'archived',
          country_code: 'NG',
          timezone: 'Africa/Lagos',
          locale: 'en-GB',
          allocated_quota_bytes: '53687091200',
          used_bytes: '0',
          active_member_count: '0',
          pending_admin_invitations: '0',
          created_at: new Date(),
          updated_at: new Date(),
          total_count: '1',
        };
        if (params?.status === 'archived') {
          return includeArchivedArtifact ? [archivedRow] : [];
        }
        const activeRow = {
          id: EXISTING_TENANT_ID,
          display_name: 'Meridian Holdings (Demo)',
          legal_name: 'Meridian Holdings Limited',
          slug: 'meridian-holdings-demo',
          tenant_type: 'enterprise',
          status: tenantStatus,
          country_code: 'NG',
          timezone: 'Africa/Lagos',
          locale: 'en-GB',
          allocated_quota_bytes: '53687091200',
          used_bytes: '0',
          active_member_count: '0',
          pending_admin_invitations: '0',
          created_at: new Date(),
          updated_at: new Date(),
          total_count: includeArchivedArtifact ? '2' : '1',
        };
        return includeArchivedArtifact ? [archivedRow, activeRow] : [activeRow];
      },
      async getTenant(_actorId, tenantId) {
        if (tenantId !== EXISTING_TENANT_ID && tenantId !== CREATED_TENANT_ID) {
          return null;
        }
        return {
          id: tenantId,
          display_name:
            tenantId === CREATED_TENANT_ID ? 'Apex Energy Group' : 'Meridian Holdings (Demo)',
          legal_name:
            tenantId === CREATED_TENANT_ID ? 'Apex Energy Group Ltd' : 'Meridian Holdings Limited',
          slug: tenantId === CREATED_TENANT_ID ? 'apex-energy-group' : 'meridian-holdings-demo',
          tenant_type: 'enterprise',
          status: tenantStatus,
          country_code: 'NG',
          timezone: 'Africa/Lagos',
          locale: 'en-GB',
          allocated_quota_bytes: '53687091200',
          used_bytes: '0',
          active_member_count: '0',
          pending_admin_invitations: tenantId === CREATED_TENANT_ID ? '1' : '0',
          session_timeout_minutes: 480,
          mfa_required: true,
          default_review_cycle_days: 365,
          branding_config: { primaryBrandColor: '#764E01', secondaryBrandColor: '#CE962F' },
          created_at: new Date(),
          updated_at: new Date(),
        };
      },
      async createTenant(params) {
        if (params.slug === 'meridian-holdings-demo') {
          const dupErr = new Error('duplicate key value violates unique constraint');
          (dupErr as Error & { code: string }).code = '23505';
          throw dupErr;
        }
        return CREATED_TENANT_ID;
      },
      async updateTenant() {},
      async transitionTenantStatus(params) {
        tenantStatus = params.targetStatus;
        return params.targetStatus;
      },
      async listAdministrators() {
        return [
          {
            assignment_id: PLATFORM_ADMIN_ASSIGNMENT_ID,
            user_profile_id: PLATFORM_ADMIN_PROFILE_ID,
            auth_user_id: PLATFORM_ADMIN_AUTH_ID,
            display_name: 'Platform Operator',
            account_status: 'active',
            platform_role: 'platform_super_admin',
            assignment_status: 'active',
            granted_at: new Date(),
            last_login_at: new Date(),
            revoked_at: null,
            revocation_reason: null,
            total_count: '1',
          },
        ];
      },
      async getAdministrator(_actor, id) {
        if (id !== PLATFORM_ADMIN_ASSIGNMENT_ID) return null;
        return {
          assignment_id: PLATFORM_ADMIN_ASSIGNMENT_ID,
          user_profile_id: PLATFORM_ADMIN_PROFILE_ID,
          auth_user_id: PLATFORM_ADMIN_AUTH_ID,
          display_name: 'Platform Operator',
          account_status: 'active',
          platform_role: 'platform_super_admin',
          assignment_status: 'active',
          granted_at: new Date(),
          last_login_at: new Date(),
          revoked_at: null,
          revocation_reason: null,
        };
      },
      async transitionAdminAssignment(params) {
        if (activeAdminCount <= 1 && (params.action === 'suspend' || params.action === 'revoke')) {
          const err = new Error(
            'Cannot suspend or revoke the last active platform super administrator',
          );
          (err as Error & { code: string }).code = '42501';
          throw err;
        }
        return params.action === 'suspend'
          ? 'suspended'
          : params.action === 'revoke'
            ? 'revoked'
            : 'active';
      },
      async createAdminInvitation() {
        return PLATFORM_INVITE_ID;
      },
      async createTenantAdminInvitation() {
        return TENANT_INVITE_ID;
      },
      async updateInvitationDelivery(params) {
        invitationDeliveryRecords.push({
          invitationId: params.invitationId,
          deliveryStatus: params.deliveryStatus,
          deliveryError: params.deliveryError,
        });
      },
      async listInvitations() {
        return [
          {
            id: PLATFORM_INVITE_ID,
            scope: 'platform',
            tenant_id: null,
            tenant_name: null,
            email_normalized: 'second.admin@docstor.test',
            invited_display_name: 'Second Admin',
            intended_role: 'platform_super_admin',
            status: 'pending',
            delivery_status: 'sent',
            delivery_error: null,
            delivery_attempts: 1,
            invited_by_display_name: 'Platform Operator',
            expires_at: new Date(Date.now() + 86_400_000),
            accepted_at: null,
            revoked_at: null,
            created_at: new Date(),
            total_count: '1',
          },
        ];
      },
      async prepareResendInvitation() {
        return {
          scope: 'platform',
          tenant_id: null,
          tenant_name: null,
          email_normalized: 'second.admin@docstor.test',
          invited_display_name: 'Second Admin',
          intended_role: 'platform_super_admin',
          invitation_message: 'Resent invitation',
        };
      },
      async revokeInvitation() {
        return 'platform';
      },
      async listAuditEvents() {
        return [
          {
            id: '50000000-0000-4000-8000-000000000001',
            tenant_id: null,
            tenant_name: null,
            actor_user_id: PLATFORM_ADMIN_PROFILE_ID,
            actor_display_name: 'Platform Operator',
            actor_type: 'platform_admin',
            event_type: 'platform.overview.viewed',
            target_entity_type: 'platform_console',
            target_entity_id: 'overview',
            outcome: 'success',
            correlation_id: 'corr-1',
            metadata: {},
            occurred_at: new Date(),
            total_count: '1',
          },
        ];
      },
      async getSettings() {
        return {
          default_tenant_quota_gb: 50,
          invitation_expiry_hours: 72,
          privileged_idle_timeout_minutes: 30,
          privileged_max_session_hours: 12,
          step_up_max_age_minutes: 15,
          updated_at: new Date(),
        };
      },
      async updateSettings() {},
    };

    const fakeEmailClient: EmailTransportClient = {
      async send(payload) {
        if (emailMode === 'failed') {
          return {
            error: {
              name: 'validation_error',
              message: 'Domain rate limit exceeded',
              statusCode: 429,
            },
          };
        }
        sentEmails.push({ to: payload.to, subject: payload.subject, html: payload.html });
        return { id: 're_msg_12345', error: null };
      },
    };

    const fakeSupabaseAdmin: SupabaseAdminPort = {
      isConfigured: () => true,
      async findUserByEmail(email) {
        if (emailExistingUser === 'confirmed' || emailExistingUser === 'unconfirmed') {
          return {
            id: 'existing-auth-user-uuid',
            email,
            isConfirmed: emailExistingUser === 'confirmed',
            factorsCount: emailExistingUser === 'confirmed' ? 1 : 0,
            hasVerifiedTotp: emailExistingUser === 'confirmed',
          };
        }
        return null;
      },
      async generateInviteLink(params) {
        return {
          authUserId: 'new-auth-user-uuid',
          actionLink: `https://e2e-platform.supabase.co/auth/v1/verify?redirect_to=${encodeURIComponent(params.redirectTo)}`,
          hashedToken: params.existingUnconfirmed ? 'hashed-magic-tok' : 'hashed-invite-tok',
          verificationType: params.existingUnconfirmed ? 'magiclink' : 'invite',
        };
      },
      async listAuthUsersMap() {
        return new Map([
          [
            PLATFORM_ADMIN_AUTH_ID,
            {
              id: PLATFORM_ADMIN_AUTH_ID,
              email: 'admin@v1-docstor.test',
              isConfirmed: true,
              factorsCount: 1,
              hasVerifiedTotp: true,
            },
          ],
        ]);
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(SUPABASE_JWKS_RESOLVER)
      .useValue(createLocalJWKSet({ keys: [jwk] }))
      .overrideProvider(IDENTITY_STORE_PORT)
      .useValue(fakeIdentityStore)
      .overrideProvider(PLATFORM_STORE_PORT)
      .useValue(fakePlatformStore)
      .overrideProvider(EMAIL_TRANSPORT_CLIENT)
      .useValue(fakeEmailClient)
      .overrideProvider(SUPABASE_ADMIN_PORT)
      .useValue(fakeSupabaseAdmin)
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    emailMode = 'sent';
    emailExistingUser = 'none';
    activeAdminCount = 2;
    tenantStatus = 'active';
    invitationDeliveryRecords = [];
    sentEmails = [];
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    process.env = originalEnv;
  });

  it('rejects unauthenticated requests to platform endpoints with 401', async () => {
    await request(app.getHttpServer()).get('/api/v1/platform/overview').expect(401);
    await request(app.getHttpServer()).get('/api/v1/platform/tenants').expect(401);
    await request(app.getHttpServer()).get('/api/v1/platform/administrators').expect(401);
    await request(app.getHttpServer()).get('/api/v1/platform/invitations').expect(401);
    await request(app.getHttpServer()).get('/api/v1/platform/audit-events').expect(401);
    await request(app.getHttpServer()).get('/api/v1/platform/settings').expect(401);
  });

  it('rejects tenant users, pending admins, reserved roles, and aal1 tokens', async () => {
    const tenantToken = await signToken({ sub: TENANT_USER_AUTH_ID, aal: 'aal2' });
    const supportToken = await signToken({ sub: RESERVED_SUPPORT_AUTH_ID, aal: 'aal2' });
    const auditorToken = await signToken({ sub: RESERVED_AUDITOR_AUTH_ID, aal: 'aal2' });
    const pendingToken = await signToken({ sub: PENDING_ADMIN_AUTH_ID, aal: 'aal2' });
    const aal1AdminToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal1' });

    await request(app.getHttpServer())
      .get('/api/v1/platform/tenants')
      .set('Authorization', `Bearer ${tenantToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/platform/tenants')
      .set('Authorization', `Bearer ${supportToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/platform/audit-events')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${pendingToken}`)
      .expect(403);

    const aal1Res = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${aal1AdminToken}`)
      .expect(403);
    expect(aal1Res.body.code).toBe('MFA_VERIFICATION_REQUIRED');
  });

  it('returns active platformPermissions on /api/v1/me and live overview telemetry at aal2', async () => {
    const adminToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(meRes.body.platformPermissions).toContain('platform:tenant_create');
    expect(meRes.body.platformPermissions).toHaveLength(19);

    const overviewRes = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(overviewRes.body.activePlatformAdmins).toBe(2);
    expect(overviewRes.body.serviceHealth.emailProvider).toBe('configured');
  });

  it('enforces max privileged session age and fresh step-up MFA on sensitive mutations', async () => {
    const expiredAgeToken = await signToken({
      sub: PLATFORM_ADMIN_AUTH_ID,
      aal: 'aal2',
      iatOffsetSeconds: 13 * 3600,
      sessionId: 'sess-expired-max-age',
    });
    const expiredAgeRes = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${expiredAgeToken}`)
      .expect(401);
    expect(expiredAgeRes.body.code).toBe('SESSION_EXPIRED');

    const staleMfaToken = await signToken({
      sub: PLATFORM_ADMIN_AUTH_ID,
      aal: 'aal2',
      mfaOffsetSeconds: 20 * 60,
    });
    const stepUpRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/tenants/${EXISTING_TENANT_ID}/suspend`)
      .set('Authorization', `Bearer ${staleMfaToken}`)
      .send({ reason: 'Compliance hold' })
      .expect(403);
    expect(stepUpRes.body.code).toBe('STEP_UP_MFA_REQUIRED');

    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });
    await request(app.getHttpServer())
      .post(`/api/v1/platform/tenants/${EXISTING_TENANT_ID}/suspend`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ reason: 'Compliance hold' })
      .expect(201);

    // Refreshed access token (recent iat) must NOT bypass 12h max session age from original amr login.
    const refreshedAgedSessionToken = await signToken({
      sub: PLATFORM_ADMIN_AUTH_ID,
      aal: 'aal2',
      iatOffsetSeconds: 5,
      passwordOffsetSeconds: 13 * 3600,
      mfaOffsetSeconds: 10,
      sessionId: 'sess-aged-refreshed',
    });
    const refreshedAgedRes = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${refreshedAgedSessionToken}`)
      .expect(401);
    expect(refreshedAgedRes.body.code).toBe('SESSION_EXPIRED');

    // Refreshed access token with stale TOTP amr (25m old) must fail step-up MFA.
    const refreshedStaleMfaToken = await signToken({
      sub: PLATFORM_ADMIN_AUTH_ID,
      aal: 'aal2',
      iatOffsetSeconds: 5,
      passwordOffsetSeconds: 25 * 60,
      mfaOffsetSeconds: 25 * 60,
      sessionId: 'sess-stale-mfa-refreshed',
    });
    const refreshedStepUpRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/tenants/${EXISTING_TENANT_ID}/reactivate`)
      .set('Authorization', `Bearer ${refreshedStaleMfaToken}`)
      .send({ reason: 'Stale MFA refresh test' })
      .expect(403);
    expect(refreshedStepUpRes.body.code).toBe('STEP_UP_MFA_REQUIRED');

    // aal2 claim with NO MFA amr entry cannot fabricate freshness from iat.
    const noMfaAmrToken = await signToken({
      sub: PLATFORM_ADMIN_AUTH_ID,
      aal: 'aal2',
      iatOffsetSeconds: 5,
      mfaOffsetSeconds: null,
      sessionId: 'sess-no-mfa-amr',
    });
    const noAmrRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/tenants/${EXISTING_TENANT_ID}/reactivate`)
      .set('Authorization', `Bearer ${noMfaAmrToken}`)
      .send({ reason: 'Missing MFA AMR check' })
      .expect(403);
    expect(noAmrRes.body.code).toBe('STEP_UP_MFA_REQUIRED');

    // Recognises Supabase mfa/totp method string for valid fresh step-up.
    const mfaPrefixToken = await signToken({
      sub: PLATFORM_ADMIN_AUTH_ID,
      aal: 'aal2',
      mfaMethod: 'mfa/totp',
      sessionId: 'sess-mfa-prefix',
    });
    await request(app.getHttpServer())
      .post(`/api/v1/platform/tenants/${EXISTING_TENANT_ID}/reactivate`)
      .set('Authorization', `Bearer ${mfaPrefixToken}`)
      .send({ reason: 'Valid mfa/totp prefix step-up' })
      .expect(201);
  });

  it('excludes archived artifacts from operational overview tenant count, storage totals, and recentTenants', async () => {
    includeArchivedArtifact = true;
    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });

    const overviewRes = await request(app.getHttpServer())
      .get('/api/v1/platform/overview')
      .set('Authorization', `Bearer ${freshToken}`)
      .expect(200);

    expect(overviewRes.body.tenantCount).toBe(2);
    expect(overviewRes.body.totalAllocatedStorageBytes).toBe('107374182400');
    expect(
      overviewRes.body.recentTenants.every((t: { status: string }) => t.status !== 'archived'),
    ).toBe(true);
    includeArchivedArtifact = false;
  });

  it('provisions tenant and dispatches branded Resend invitation, preserving tenant if email fails', async () => {
    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });

    const okRes = await request(app.getHttpServer())
      .post('/api/v1/platform/tenants')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({
        displayName: 'Apex Energy Group',
        legalName: 'Apex Energy Group Limited',
        slug: 'apex-energy-group',
        countryCode: 'NG',
        storageQuotaGb: 100,
        initialAdmin: {
          email: 'owner@apex-energy.test',
          displayName: 'Chidi Okafor',
        },
      })
      .expect(201);
    expect(okRes.body.tenant.id).toBe(CREATED_TENANT_ID);
    expect(okRes.body.initialInvitation.deliveryStatus).toBe('sent');
    expect(sentEmails[0]?.subject).toContain('Apex Energy Group');

    // Simulate Resend delivery failure on subsequent tenant creation
    emailMode = 'failed';
    const failedEmailRes = await request(app.getHttpServer())
      .post('/api/v1/platform/tenants')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({
        displayName: 'Borealis Logistics',
        legalName: 'Borealis Logistics Plc',
        slug: 'borealis-logistics',
        countryCode: 'GB',
        storageQuotaGb: 50,
        initialAdmin: {
          email: 'ops@borealis.test',
          displayName: 'Adaeze Eze',
        },
      })
      .expect(201);
    expect(failedEmailRes.body.tenant.id).toBe(CREATED_TENANT_ID);
    expect(failedEmailRes.body.initialInvitation.deliveryStatus).toBe('failed');
    expect(invitationDeliveryRecords.at(-1)?.deliveryError).toContain('rate limit');
  });

  it('restricts availability checks and rejects reused addresses across all provisioning routes before delivery', async () => {
    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });
    const path = '/api/v1/platform/invitations/check-email';
    const post = (route: string) =>
      request(app.getHttpServer()).post(route).set('Authorization', `Bearer ${freshToken}`);
    const email = 'existing.user@docstor.test';
    const admin = { email, displayName: 'Existing Operator' };
    await request(app.getHttpServer()).post(path).send({ email }).expect(401);
    await post(path).send({ email: 'bad' }).expect(400);
    await post(path).send({ email }).expect(200, { available: true });
    emailExistingUser = 'confirmed';
    await post(path)
      .send({ email: '  EXISTING.User@Docstor.Test  ' })
      .expect(200, { available: false });
    const attempts = [
      post('/api/v1/platform/administrators/invite').send({
        ...admin,
        platformRole: 'platform_super_admin',
      }),
      post(`/api/v1/platform/tenants/${CREATED_TENANT_ID}/invitations/tenant-admin`).send(admin),
      post('/api/v1/platform/tenants').send({
        displayName: 'Apex Energy Group',
        legalName: 'Apex Energy Group Limited',
        slug: 'apex-energy-group',
        countryCode: 'NG',
        storageQuotaGb: 100,
        initialAdmin: admin,
      }),
    ];
    for (const attempt of attempts) {
      const result = await attempt.expect(409);
      expect(result.body.code).toBe('INVITATION_EMAIL_UNAVAILABLE');
    }
    expect(sentEmails).toHaveLength(0);
  });

  it('regenerates the activation link when resending an existing unconfirmed invitation', async () => {
    emailExistingUser = 'unconfirmed';
    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });
    const unconfirmedRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/invitations/${PLATFORM_INVITE_ID}/resend`)
      .set('Authorization', `Bearer ${freshToken}`)
      .expect(201);
    expect(unconfirmedRes.body.deliveryStatus).toBe('sent');
    expect(sentEmails[0]?.html).toContain('/auth/activate?token_hash=hashed-magic-tok');
    expect(sentEmails[0]?.html).toContain('type=magiclink');
  });

  it('enforces LAST_PLATFORM_ADMIN_PROTECTED conflict (409) when attempting to revoke sole admin', async () => {
    activeAdminCount = 1;
    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });

    const res = await request(app.getHttpServer())
      .post(`/api/v1/platform/administrators/${SECOND_ADMIN_ASSIGNMENT_ID}/revoke`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ reason: 'Testing last admin safeguard' })
      .expect(409);

    expect(res.body.code).toBe('LAST_PLATFORM_ADMIN_PROTECTED');
  });

  it('supports invitation listing, resend, revoke, audit log query, settings update, and Swagger docs', async () => {
    const freshToken = await signToken({ sub: PLATFORM_ADMIN_AUTH_ID, aal: 'aal2' });

    const listInvites = await request(app.getHttpServer())
      .get('/api/v1/platform/invitations')
      .set('Authorization', `Bearer ${freshToken}`)
      .expect(200);
    expect(listInvites.body.items).toHaveLength(1);

    const resendRes = await request(app.getHttpServer())
      .post(`/api/v1/platform/invitations/${PLATFORM_INVITE_ID}/resend`)
      .set('Authorization', `Bearer ${freshToken}`)
      .expect(201);
    expect(resendRes.body.deliveryStatus).toBe('sent');

    await request(app.getHttpServer())
      .post(`/api/v1/platform/invitations/${PLATFORM_INVITE_ID}/revoke`)
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ reason: 'Cancelled onboarding' })
      .expect(201);

    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/platform/audit-events')
      .set('Authorization', `Bearer ${freshToken}`)
      .expect(200);
    expect(auditRes.body.items[0]?.eventType).toBe('platform.overview.viewed');

    const settingsRes = await request(app.getHttpServer())
      .patch('/api/v1/platform/settings')
      .set('Authorization', `Bearer ${freshToken}`)
      .send({ defaultTenantQuotaGb: 100, invitationExpiryHours: 48 })
      .expect(200);
    expect(settingsRes.body.emailFromAddress).toBe('security@docstor.vctl.ng');

    const swaggerJson = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(swaggerJson.body.openapi).toBeDefined();
    expect(swaggerJson.body.paths['/api/v1/platform/tenants']).toBeDefined();

    await request(app.getHttpServer()).get('/api/docs').expect(200);
  });

  it('enforces idle expiry without silent revival and immediate logout revocation for privileged sessions', async () => {
    const idleSessionId = 'sess-idle-revoke-test';
    const baseNow = Date.now();
    const originalDateNow = Date.now;
    let mockedNow = baseNow;
    Date.now = () => mockedNow;

    try {
      const token = await signToken({
        sub: PLATFORM_ADMIN_AUTH_ID,
        aal: 'aal2',
        sessionId: idleSessionId,
      });

      await request(app.getHttpServer())
        .get('/api/v1/platform/overview')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      // Advance clock 31 minutes past lastSeen (exceeding 30-minute idle timeout).
      mockedNow = baseNow + 31 * 60_000;
      const idleToken = await signToken({
        sub: PLATFORM_ADMIN_AUTH_ID,
        aal: 'aal2',
        sessionId: idleSessionId,
      });
      const idleRes = await request(app.getHttpServer())
        .get('/api/v1/platform/overview')
        .set('Authorization', `Bearer ${idleToken}`)
        .expect(401);
      expect(idleRes.body.code).toBe('SESSION_IDLE_EXPIRED');

      // Follow-up request must NOT revive the expired privileged session.
      const reviveRes = await request(app.getHttpServer())
        .get('/api/v1/platform/overview')
        .set('Authorization', `Bearer ${idleToken}`)
        .expect(401);
      expect(reviveRes.body.code).toBe('SESSION_EXPIRED');

      // Fresh session revoked immediately upon logout-audit.
      mockedNow = baseNow;
      const logoutSessionId = 'sess-explicit-logout-test';
      const logoutToken = await signToken({
        sub: PLATFORM_ADMIN_AUTH_ID,
        aal: 'aal2',
        sessionId: logoutSessionId,
      });
      await request(app.getHttpServer())
        .get('/api/v1/platform/overview')
        .set('Authorization', `Bearer ${logoutToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post('/api/v1/auth/logout-audit')
        .set('Authorization', `Bearer ${logoutToken}`)
        .expect(201);

      const postLogoutRes = await request(app.getHttpServer())
        .get('/api/v1/platform/overview')
        .set('Authorization', `Bearer ${logoutToken}`)
        .expect(401);
      expect(postLogoutRes.body.code).toBe('SESSION_EXPIRED');
    } finally {
      Date.now = originalDateNow;
    }
  });
});
