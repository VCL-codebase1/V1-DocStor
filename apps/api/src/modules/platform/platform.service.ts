import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { checkInvitationConflict, emailUnavailable } from '../auth/invitation-email.js';
import { ConfigService } from '@nestjs/config';
import type {
  AdminListQuery,
  CreateTenantInput,
  EmailDeliveryStatus,
  InvitationListQuery,
  InvitePlatformAdminInput,
  InviteTenantAdminInput,
  LivePlatformOverview,
  PaginatedResponse,
  PlatformAdminItem,
  PlatformAuditEventItem,
  PlatformAuditQuery,
  PlatformInvitationItem,
  PlatformRole,
  PlatformSettingsState,
  TenantDetailItem,
  TenantLifecycleStatus,
  TenantListQuery,
  TenantSummaryItem,
  TenantType,
  UpdatePlatformSettingsInput,
  UpdateTenantInput,
} from '@v1-docstor/contracts';
import {
  type DbPlatformAdminRow,
  type DbPlatformAuditRow,
  type DbPlatformInvitationRow,
  type DbPlatformOverviewRow,
  type DbPlatformSettingsRow,
  type DbPlatformTenantDetailRow,
  type DbPlatformTenantRow,
  type DbResendInvitationRow,
  dbPlatformCreateAdminInvitation,
  dbPlatformCreateTenant,
  dbPlatformCreateTenantAdminInvitation,
  dbPlatformGetAdministrator,
  dbPlatformGetOverview,
  dbInvitationEmailAvailable,
  dbPlatformGetSettings,
  dbPlatformGetTenant,
  dbPlatformListAdministrators,
  dbPlatformListAuditEvents,
  dbPlatformListInvitations,
  dbPlatformListTenants,
  dbPlatformPrepareResendInvitation,
  dbPlatformRevokeInvitation,
  dbPlatformTransitionAdminAssignment,
  dbPlatformTransitionTenantStatus,
  dbPlatformUpdateInvitationDelivery,
  dbPlatformUpdateSettings,
  dbPlatformUpdateTenant,
} from '@v1-docstor/database';
import { createHash, randomBytes } from 'node:crypto';
import type { ApiEnv } from '../../config/env.schema.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { IdentityResolutionService } from '../auth/identity-resolution.service.js';
import { DatabaseService } from '../database/database.service.js';
import { EmailService } from '../email/email.service.js';
import {
  renderPlatformAdminInvitationEmail,
  renderTenantAdminInvitationEmail,
} from '../email/email-templates.js';
import { SupabaseAdminService } from './supabase-admin.service.js';

export const PLATFORM_STORE_PORT = Symbol('PLATFORM_STORE_PORT');

export interface PlatformStorePort {
  invitationEmailAvailable(email: string): Promise<boolean>;
  getOverview(actorUserId: string): Promise<DbPlatformOverviewRow>;
  listTenants(params: {
    actorUserId: string;
    search?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<DbPlatformTenantRow[]>;
  getTenant(actorUserId: string, tenantId: string): Promise<DbPlatformTenantDetailRow | null>;
  createTenant(params: {
    actorUserId: string;
    displayName: string;
    legalName: string;
    slug: string;
    tenantType: string;
    countryCode: string;
    timezone: string;
    locale: string;
    allocatedQuotaBytes: string;
    mfaRequired: boolean;
    sessionTimeoutMinutes: number;
    defaultReviewCycleDays: number;
    brandingConfig: Record<string, unknown>;
    correlationId?: string;
  }): Promise<string>;
  updateTenant(params: {
    actorUserId: string;
    tenantId: string;
    displayName?: string;
    legalName?: string;
    countryCode?: string;
    timezone?: string;
    locale?: string;
    allocatedQuotaBytes?: string;
    sessionTimeoutMinutes?: number;
    defaultReviewCycleDays?: number;
    correlationId?: string;
  }): Promise<void>;
  transitionTenantStatus(params: {
    actorUserId: string;
    tenantId: string;
    targetStatus: 'active' | 'suspended' | 'archived';
    reason: string;
    correlationId?: string;
  }): Promise<string>;
  listAdministrators(params: {
    actorUserId: string;
    search?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<DbPlatformAdminRow[]>;
  getAdministrator(actorUserId: string, assignmentId: string): Promise<DbPlatformAdminRow | null>;
  transitionAdminAssignment(params: {
    actorUserId: string;
    assignmentId: string;
    action: 'suspend' | 'reactivate' | 'revoke';
    reason: string;
    correlationId?: string;
  }): Promise<string>;
  createAdminInvitation(params: {
    actorUserId: string;
    emailNormalized: string;
    displayName: string;
    firstName?: string;
    lastName?: string;
    tokenHash: string;
    message?: string;
    expiresAt: Date;
    correlationId?: string;
  }): Promise<string>;
  createTenantAdminInvitation(params: {
    actorUserId: string;
    tenantId: string;
    emailNormalized: string;
    displayName: string;
    tokenHash: string;
    message?: string;
    expiresAt: Date;
    correlationId?: string;
  }): Promise<string>;
  updateInvitationDelivery(params: {
    actorUserId: string;
    scope: 'platform' | 'tenant';
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    providerRef?: string;
    deliveryError?: string;
    correlationId?: string;
  }): Promise<void>;
  listInvitations(params: {
    actorUserId: string;
    scope?: 'platform' | 'tenant';
    status?: string;
    tenantId?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<DbPlatformInvitationRow[]>;
  prepareResendInvitation(params: {
    actorUserId: string;
    invitationId: string;
    newTokenHash: string;
    newExpiresAt: Date;
    correlationId?: string;
  }): Promise<DbResendInvitationRow | null>;
  revokeInvitation(params: {
    actorUserId: string;
    invitationId: string;
    reason: string;
    correlationId?: string;
  }): Promise<string>;
  listAuditEvents(params: {
    actorUserId: string;
    eventType?: string;
    outcome?: string;
    tenantId?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<DbPlatformAuditRow[]>;
  getSettings(actorUserId: string): Promise<DbPlatformSettingsRow | null>;
  updateSettings(params: {
    actorUserId: string;
    defaultTenantQuotaGb?: number;
    invitationExpiryHours?: number;
    privilegedIdleTimeoutMinutes?: number;
    privilegedMaxSessionHours?: number;
    stepUpMaxAgeMinutes?: number;
    correlationId?: string;
  }): Promise<void>;
}

const BYTES_PER_GB = BigInt(1024) * BigInt(1024) * BigInt(1024);

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIsoString(value: Date | string | null): string | null {
  return value === null ? null : toIsoString(value);
}

function buildInvitationTokenHash(): string {
  return createHash('sha256').update(randomBytes(32)).digest('hex');
}

@Injectable()
export class PlatformService {
  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
    @Inject(ConfigService)
    private readonly configService: ConfigService<ApiEnv, true>,
    @Inject(EmailService)
    private readonly emailService: EmailService,
    @Inject(SupabaseAdminService)
    private readonly supabaseAdmin: SupabaseAdminService,
    @Inject(IdentityResolutionService)
    private readonly identityResolution: IdentityResolutionService,
    @Optional()
    @Inject(PLATFORM_STORE_PORT)
    private readonly customStore?: PlatformStorePort,
  ) {}

  private ensureStoreAvailable(): void {
    if (!this.customStore && !this.databaseService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database connection is not configured for platform administration.',
      });
    }
  }

  private async runStore<T>(fn: (store: PlatformStorePort) => Promise<T>): Promise<T> {
    if (this.customStore) {
      try {
        return await fn(this.customStore);
      } catch (error) {
        this.rethrowMappedDatabaseError(error);
      }
    }

    this.ensureStoreAvailable();
    try {
      return await this.databaseService.withTransaction(async (db) => {
        const dbStore: PlatformStorePort = {
          invitationEmailAvailable: (email) => dbInvitationEmailAvailable(db, email),
          getOverview: (actorUserId) => dbPlatformGetOverview(db, actorUserId),
          listTenants: (p) => dbPlatformListTenants(db, p),
          getTenant: (actorUserId, tenantId) => dbPlatformGetTenant(db, actorUserId, tenantId),
          createTenant: (p) => dbPlatformCreateTenant(db, p),
          updateTenant: (p) => dbPlatformUpdateTenant(db, p),
          transitionTenantStatus: (p) => dbPlatformTransitionTenantStatus(db, p),
          listAdministrators: (p) => dbPlatformListAdministrators(db, p),
          getAdministrator: (actorUserId, assignmentId) =>
            dbPlatformGetAdministrator(db, actorUserId, assignmentId),
          transitionAdminAssignment: (p) => dbPlatformTransitionAdminAssignment(db, p),
          createAdminInvitation: (p) => dbPlatformCreateAdminInvitation(db, p),
          createTenantAdminInvitation: (p) => dbPlatformCreateTenantAdminInvitation(db, p),
          updateInvitationDelivery: (p) => dbPlatformUpdateInvitationDelivery(db, p),
          listInvitations: (p) => dbPlatformListInvitations(db, p),
          prepareResendInvitation: (p) => dbPlatformPrepareResendInvitation(db, p),
          revokeInvitation: (p) => dbPlatformRevokeInvitation(db, p),
          listAuditEvents: (p) => dbPlatformListAuditEvents(db, p),
          getSettings: (actorUserId) => dbPlatformGetSettings(db, actorUserId),
          updateSettings: (p) => dbPlatformUpdateSettings(db, p),
        };
        return await fn(dbStore);
      });
    } catch (error) {
      this.rethrowMappedDatabaseError(error);
    }
  }

  private rethrowMappedDatabaseError(error: unknown): never {
    checkInvitationConflict(error);
    if (
      error instanceof BadRequestException ||
      error instanceof ConflictException ||
      error instanceof ForbiddenException ||
      error instanceof NotFoundException ||
      error instanceof ServiceUnavailableException
    ) {
      throw error;
    }

    const pgError = error as { code?: string; message?: string };
    const message = pgError.message ?? 'Unexpected platform persistence error.';

    if (pgError.code === '42501') {
      if (message.toLowerCase().includes('last active platform super administrator')) {
        throw new ConflictException({
          code: 'LAST_PLATFORM_ADMIN_PROTECTED',
          message: 'The last active Platform Super Administrator cannot be suspended or revoked.',
        });
      }
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSION',
        message,
      });
    }

    if (pgError.code === '23505') {
      throw new ConflictException({
        code: 'DUPLICATE_CONFLICT',
        message: 'A record or pending invitation with this unique identifier already exists.',
      });
    }

    if (pgError.code === 'P0002') {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message,
      });
    }

    if (pgError.code === '22023' || pgError.code === '23514') {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message,
      });
    }

    throw error;
  }

  private mapTenantSummary(row: DbPlatformTenantRow): TenantSummaryItem {
    const activeMembers = Number(row.active_member_count ?? 0);
    const pendingInvites = Number(row.pending_admin_invitations ?? 0);
    const onboardingStatus: TenantSummaryItem['onboardingStatus'] =
      activeMembers > 0 ? 'active_admin' : pendingInvites > 0 ? 'invitation_pending' : 'unassigned';

    return {
      id: row.id,
      displayName: row.display_name,
      legalName: row.legal_name,
      slug: row.slug,
      tenantType: row.tenant_type as TenantType,
      status: row.status as TenantLifecycleStatus,
      countryCode: row.country_code,
      timezone: row.timezone,
      locale: row.locale,
      allocatedQuotaBytes: String(row.allocated_quota_bytes),
      usedBytes: String(row.used_bytes),
      activeMemberCount: activeMembers,
      pendingAdminInvitations: pendingInvites,
      onboardingStatus,
      isDemoFixture: row.slug.endsWith('-demo'),
      createdAt: toIsoString(row.created_at),
      updatedAt: toIsoString(row.updated_at),
    };
  }

  private mapInvitation(row: DbPlatformInvitationRow): PlatformInvitationItem {
    return {
      id: row.id,
      scope: row.scope,
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      emailNormalized: row.email_normalized,
      invitedDisplayName: row.invited_display_name,
      intendedRole: row.intended_role,
      status: row.status,
      deliveryStatus: row.delivery_status,
      deliveryError: row.delivery_error,
      deliveryAttempts: Number(row.delivery_attempts ?? 0),
      invitedByDisplayName: row.invited_by_display_name,
      expiresAt: toIsoString(row.expires_at),
      acceptedAt: toNullableIsoString(row.accepted_at),
      revokedAt: toNullableIsoString(row.revoked_at),
      createdAt: toIsoString(row.created_at),
    };
  }

  private mapAuditEvent(row: DbPlatformAuditRow): PlatformAuditEventItem {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      actorUserId: row.actor_user_id,
      actorDisplayName: row.actor_display_name,
      actorType: row.actor_type,
      eventType: row.event_type,
      targetEntityType: row.target_entity_type,
      targetEntityId: row.target_entity_id,
      outcome: row.outcome,
      correlationId: row.correlation_id,
      metadata: {},
      occurredAt: toIsoString(row.occurred_at),
    };
  }

  async getOverview(principal: AuthenticatedPrincipal): Promise<LivePlatformOverview> {
    const emailProviderStatus = this.emailService.isConfigured() ? 'configured' : 'not_configured';

    if (!this.customStore && !this.databaseService.isConfigured()) {
      const stats = await this.identityResolution.getPlatformOverviewStats();
      return {
        status: 'authenticated_platform_console',
        activePlatformRole: 'platform_super_admin',
        inactiveReservedRoles: ['platform_support_admin', 'platform_security_auditor'],
        boundaryStatement:
          'Platform Administration provides tenant lifecycle governance only and grants zero automatic access to tenant documents, customer content, or tenant approvals.',
        bootstrapCompleted: stats.bootstrapCompleted,
        tenantCount: stats.tenantCount,
        activeTenants: stats.tenantCount,
        suspendedTenants: 0,
        activePlatformAdmins: 1,
        pendingInvitations: 0,
        totalAllocatedStorageBytes: '0',
        totalUsedStorageBytes: '0',
        serviceHealth: {
          api: 'ok',
          database: 'not_configured',
          emailProvider: emailProviderStatus,
        },
        lifecycleBreakdown: [],
        recentTenants: [],
        recentActivity: [],
      };
    }

    const actorUserId = principal.identity.userProfileId;
    const { overview, tenantRows, auditRows, archivedRows } = await this.runStore(async (store) => {
      const ov = await store.getOverview(actorUserId);
      const tenants = await store.listTenants({ actorUserId, limit: 10, offset: 0 });
      const audits = await store.listAuditEvents({ actorUserId, limit: 8, offset: 0 });
      const breakdown = Array.isArray(ov.lifecycle_breakdown) ? ov.lifecycle_breakdown : [];
      const hasArchived = breakdown.some(
        (item) => String(item.status) === 'archived' && Number(item.count ?? 0) > 0,
      );
      const archived = hasArchived
        ? await store.listTenants({ actorUserId, status: 'archived', limit: 100, offset: 0 })
        : [];
      return {
        overview: ov,
        tenantRows: tenants,
        auditRows: audits,
        archivedRows: archived.filter((row) => row.status === 'archived'),
      };
    });

    const lifecycleBreakdown = Array.isArray(overview.lifecycle_breakdown)
      ? overview.lifecycle_breakdown.map((item) => ({
          status: String(item.status),
          count: Number(item.count ?? 0),
        }))
      : [];

    const archivedCount = lifecycleBreakdown.find((b) => b.status === 'archived')?.count ?? 0;
    const operationalTenantCount = Math.max(0, Number(overview.tenant_count ?? 0) - archivedCount);

    let archivedAllocatedBytes = 0n;
    let archivedUsedBytes = 0n;
    for (const row of archivedRows) {
      archivedAllocatedBytes += BigInt(row.allocated_quota_bytes ?? '0');
      archivedUsedBytes += BigInt(row.used_bytes ?? '0');
    }

    const rawAllocatedBytes = BigInt(overview.total_allocated_bytes ?? '0');
    const rawUsedBytes = BigInt(overview.total_used_bytes ?? '0');
    const operationalAllocatedBytes =
      rawAllocatedBytes > archivedAllocatedBytes ? rawAllocatedBytes - archivedAllocatedBytes : 0n;
    const operationalUsedBytes =
      rawUsedBytes > archivedUsedBytes ? rawUsedBytes - archivedUsedBytes : 0n;

    return {
      status: 'authenticated_platform_console',
      activePlatformRole: 'platform_super_admin',
      inactiveReservedRoles: ['platform_support_admin', 'platform_security_auditor'],
      boundaryStatement:
        'Platform Administration provides tenant lifecycle governance only and grants zero automatic access to tenant documents, customer content, or tenant approvals.',
      bootstrapCompleted: overview.bootstrap_completed,
      tenantCount: operationalTenantCount,
      activeTenants: Number(overview.active_tenants ?? 0),
      suspendedTenants: Number(overview.suspended_tenants ?? 0),
      activePlatformAdmins: Number(overview.active_platform_admins ?? 0),
      pendingInvitations: Number(overview.pending_invitations ?? 0),
      totalAllocatedStorageBytes: operationalAllocatedBytes.toString(),
      totalUsedStorageBytes: operationalUsedBytes.toString(),
      serviceHealth: {
        api: 'ok',
        database: 'connected',
        emailProvider: emailProviderStatus,
      },
      lifecycleBreakdown,
      recentTenants: tenantRows
        .filter((row) => row.status !== 'archived')
        .slice(0, 5)
        .map((row) => this.mapTenantSummary(row)),
      recentActivity: auditRows.map((row) => this.mapAuditEvent(row)),
    };
  }

  async listTenants(
    principal: AuthenticatedPrincipal,
    query: TenantListQuery,
  ): Promise<PaginatedResponse<TenantSummaryItem>> {
    const offset = (query.page - 1) * query.pageSize;
    const rows = await this.runStore((store) =>
      store.listTenants({
        actorUserId: principal.identity.userProfileId,
        search: query.search,
        status: query.status,
        limit: query.pageSize,
        offset,
      }),
    );

    const total = Number(rows[0]?.total_count ?? 0);
    return {
      items: rows.map((row) => this.mapTenantSummary(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getTenant(principal: AuthenticatedPrincipal, tenantId: string): Promise<TenantDetailItem> {
    const row = await this.runStore((store) =>
      store.getTenant(principal.identity.userProfileId, tenantId),
    );
    if (!row) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Tenant not found.',
      });
    }

    const summary = this.mapTenantSummary({ ...row, total_count: '1' });
    return {
      ...summary,
      sessionTimeoutMinutes: row.session_timeout_minutes,
      mfaRequired: row.mfa_required,
      defaultReviewCycleDays: row.default_review_cycle_days,
      brandingConfig: row.branding_config ?? {},
    };
  }

  private async getConfiguredExpiryHours(actorUserId: string): Promise<number> {
    try {
      const settings = await this.runStore((store) => store.getSettings(actorUserId));
      return settings?.invitation_expiry_hours ?? 72;
    } catch {
      return 72;
    }
  }

  private async dispatchInvitationEmail(params: {
    actorUserId: string;
    scope: 'platform' | 'tenant';
    invitationId: string;
    recipientEmail: string;
    recipientName: string;
    invitedByDisplayName: string;
    tenantName?: string | null;
    customMessage?: string | null;
    expiresHours: number;
    correlationId: string;
    attemptNumber: number;
    resend?: boolean;
  }): Promise<{ deliveryStatus: EmailDeliveryStatus; deliveryError: string | null }> {
    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const normalizedEmail = params.recipientEmail.trim().toLowerCase();

    if (!this.emailService.isConfigured()) {
      const message = 'Resend API key is not configured. Configure RESEND_API_KEY and retry.';
      await this.runStore((store) =>
        store.updateInvitationDelivery({
          actorUserId: params.actorUserId,
          scope: params.scope,
          invitationId: params.invitationId,
          deliveryStatus: 'not_configured',
          deliveryError: message,
          correlationId: params.correlationId,
        }),
      );
      return { deliveryStatus: 'not_configured', deliveryError: message };
    }

    const existingAuthUser = params.resend
      ? await this.supabaseAdmin.findUserByEmail(normalizedEmail)
      : null;
    let actionUrl: string | null = null;
    const activatePath = `/auth/activate?invitation=${encodeURIComponent(params.invitationId)}&scope=${params.scope}`;
    const redirectTo = `${appBaseUrl}${activatePath}`;
    const generated = existingAuthUser?.isConfirmed
      ? {
          error: 'This email is already associated with an account.',
          actionLink: null,
          hashedToken: null,
        }
      : await this.supabaseAdmin.generateInviteLink({
          email: normalizedEmail,
          redirectTo,
          metadata: {
            docstor_invitation_id: params.invitationId,
            docstor_scope: params.scope,
          },
          existingUnconfirmed: Boolean(existingAuthUser),
        });

    if (generated.hashedToken) {
      const verificationType = generated.verificationType ?? 'invite';
      actionUrl = `${appBaseUrl}/auth/activate?token_hash=${encodeURIComponent(generated.hashedToken)}&type=${verificationType}&invitation=${encodeURIComponent(params.invitationId)}&scope=${params.scope}`;
    } else if (generated.actionLink) {
      actionUrl = generated.actionLink;
    } else {
      const errMsg = generated.error ?? 'Unable to generate Supabase Auth onboarding link.';
      await this.runStore((store) =>
        store.updateInvitationDelivery({
          actorUserId: params.actorUserId,
          scope: params.scope,
          invitationId: params.invitationId,
          deliveryStatus: 'failed',
          deliveryError: errMsg,
          correlationId: params.correlationId,
        }),
      );
      return { deliveryStatus: 'failed', deliveryError: errMsg };
    }

    const template =
      params.scope === 'platform'
        ? renderPlatformAdminInvitationEmail({
            recipientName: params.recipientName,
            invitedByDisplayName: params.invitedByDisplayName,
            actionUrl,
            expiresHours: params.expiresHours,
            customMessage: params.customMessage,
          })
        : renderTenantAdminInvitationEmail({
            recipientName: params.recipientName,
            tenantName: params.tenantName ?? 'your organisation',
            invitedByDisplayName: params.invitedByDisplayName,
            actionUrl,
            expiresHours: params.expiresHours,
            customMessage: params.customMessage,
          });

    const sendResult = await this.emailService.sendEmail({
      to: normalizedEmail,
      template,
      channel: 'security',
      idempotencyKey: `invite-${params.scope}-${params.invitationId}-${params.attemptNumber}`,
    });

    if (sendResult.status === 'sent') {
      await this.runStore((store) =>
        store.updateInvitationDelivery({
          actorUserId: params.actorUserId,
          scope: params.scope,
          invitationId: params.invitationId,
          deliveryStatus: 'sent',
          providerRef: sendResult.providerRef ?? undefined,
          correlationId: params.correlationId,
        }),
      );
      return { deliveryStatus: 'sent', deliveryError: null };
    }

    const errStatus: EmailDeliveryStatus =
      sendResult.status === 'not_configured' ? 'not_configured' : 'failed';
    await this.runStore((store) =>
      store.updateInvitationDelivery({
        actorUserId: params.actorUserId,
        scope: params.scope,
        invitationId: params.invitationId,
        deliveryStatus: errStatus,
        deliveryError: sendResult.error,
        correlationId: params.correlationId,
      }),
    );
    return { deliveryStatus: errStatus, deliveryError: sendResult.error };
  }

  async checkPlatformInvitationEmail(email: string) {
    return this.runStore(async (store) => ({
      available: await store.invitationEmailAvailable(email),
    }));
  }
  private async assertEmailAvailable(store: PlatformStorePort, email: string) {
    if (!(await store.invitationEmailAvailable(email.trim().toLowerCase()))) emailUnavailable();
  }
  async createTenant(
    principal: AuthenticatedPrincipal,
    input: CreateTenantInput,
  ): Promise<{
    tenant: TenantDetailItem;
    initialInvitation: {
      invitationId: string;
      deliveryStatus: EmailDeliveryStatus;
      deliveryError: string | null;
    } | null;
  }> {
    const actorUserId = principal.identity.userProfileId;
    const allocatedQuotaBytes = (BigInt(input.storageQuotaGb) * BYTES_PER_GB).toString();
    const expiryHours = await this.getConfiguredExpiryHours(actorUserId);

    const created = await this.runStore(async (store) => {
      if (input.initialAdmin) await this.assertEmailAvailable(store, input.initialAdmin.email);
      const tenantId = await store.createTenant({
        actorUserId,
        displayName: input.displayName,
        legalName: input.legalName,
        slug: input.slug,
        tenantType: input.tenantType,
        countryCode: input.countryCode,
        timezone: input.timezone,
        locale: input.locale,
        allocatedQuotaBytes,
        mfaRequired: input.mfaRequired,
        sessionTimeoutMinutes: input.sessionTimeoutMinutes,
        defaultReviewCycleDays: input.defaultReviewCycleDays,
        brandingConfig: {
          primaryBrandColor: input.primaryBrandColor,
          secondaryBrandColor: input.secondaryBrandColor,
        },
        correlationId: principal.correlationId,
      });

      let invitationId: string | null = null;
      if (input.initialAdmin) {
        invitationId = await store.createTenantAdminInvitation({
          actorUserId,
          tenantId,
          emailNormalized: input.initialAdmin.email.trim().toLowerCase(),
          displayName: input.initialAdmin.displayName,
          tokenHash: buildInvitationTokenHash(),
          message: input.initialAdmin.message,
          expiresAt: new Date(Date.now() + expiryHours * 3_600_000),
          correlationId: principal.correlationId,
        });
      }

      return { tenantId, invitationId };
    });

    let initialInvitation: {
      invitationId: string;
      deliveryStatus: EmailDeliveryStatus;
      deliveryError: string | null;
    } | null = null;

    if (created.invitationId && input.initialAdmin) {
      const delivery = await this.dispatchInvitationEmail({
        actorUserId,
        scope: 'tenant',
        invitationId: created.invitationId,
        recipientEmail: input.initialAdmin.email,
        recipientName: input.initialAdmin.displayName,
        invitedByDisplayName: principal.identity.displayName,
        tenantName: input.displayName,
        customMessage: input.initialAdmin.message,
        expiresHours: expiryHours,
        correlationId: principal.correlationId,
        attemptNumber: 1,
      });
      initialInvitation = {
        invitationId: created.invitationId,
        ...delivery,
      };
    }

    const tenant = await this.getTenant(principal, created.tenantId);
    return { tenant, initialInvitation };
  }

  async updateTenant(
    principal: AuthenticatedPrincipal,
    tenantId: string,
    input: UpdateTenantInput,
  ): Promise<TenantDetailItem> {
    const allocatedQuotaBytes =
      input.storageQuotaGb !== undefined
        ? (BigInt(input.storageQuotaGb) * BYTES_PER_GB).toString()
        : undefined;

    await this.runStore((store) =>
      store.updateTenant({
        actorUserId: principal.identity.userProfileId,
        tenantId,
        displayName: input.displayName,
        legalName: input.legalName,
        countryCode: input.countryCode,
        timezone: input.timezone,
        locale: input.locale,
        allocatedQuotaBytes,
        sessionTimeoutMinutes: input.sessionTimeoutMinutes,
        defaultReviewCycleDays: input.defaultReviewCycleDays,
        correlationId: principal.correlationId,
      }),
    );

    return this.getTenant(principal, tenantId);
  }

  async transitionTenantStatus(
    principal: AuthenticatedPrincipal,
    tenantId: string,
    targetStatus: 'active' | 'suspended' | 'archived',
    reason: string,
  ): Promise<{ tenantId: string; status: string }> {
    const status = await this.runStore((store) =>
      store.transitionTenantStatus({
        actorUserId: principal.identity.userProfileId,
        tenantId,
        targetStatus,
        reason,
        correlationId: principal.correlationId,
      }),
    );
    return { tenantId, status };
  }

  async inviteTenantAdmin(
    principal: AuthenticatedPrincipal,
    tenantId: string,
    input: InviteTenantAdminInput,
  ): Promise<{
    invitationId: string;
    tenantId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }> {
    const actorUserId = principal.identity.userProfileId;
    const tenant = await this.getTenant(principal, tenantId);
    const expiryHours = await this.getConfiguredExpiryHours(actorUserId);

    const invitationId = await this.runStore(async (store) => {
      await this.assertEmailAvailable(store, input.email);
      return store.createTenantAdminInvitation({
        actorUserId,
        tenantId,
        emailNormalized: input.email.trim().toLowerCase(),
        displayName: input.displayName,
        tokenHash: buildInvitationTokenHash(),
        message: input.message,
        expiresAt: new Date(Date.now() + expiryHours * 3_600_000),
        correlationId: principal.correlationId,
      });
    });

    const delivery = await this.dispatchInvitationEmail({
      actorUserId,
      scope: 'tenant',
      invitationId,
      recipientEmail: input.email,
      recipientName: input.displayName,
      invitedByDisplayName: principal.identity.displayName,
      tenantName: tenant.displayName,
      customMessage: input.message,
      expiresHours: expiryHours,
      correlationId: principal.correlationId,
      attemptNumber: 1,
    });

    return {
      invitationId,
      tenantId,
      ...delivery,
    };
  }

  async listAdministrators(
    principal: AuthenticatedPrincipal,
    query: AdminListQuery,
  ): Promise<PaginatedResponse<PlatformAdminItem>> {
    const offset = (query.page - 1) * query.pageSize;
    const [rows, authUsersMap] = await Promise.all([
      this.runStore((store) =>
        store.listAdministrators({
          actorUserId: principal.identity.userProfileId,
          search: query.search,
          status: query.status,
          limit: query.pageSize,
          offset,
        }),
      ),
      this.supabaseAdmin.listAuthUsersMap().catch(() => new Map()),
    ]);

    const total = Number(rows[0]?.total_count ?? 0);
    return {
      items: rows.map((row) => {
        const authMeta = authUsersMap.get(row.auth_user_id);
        return {
          assignmentId: row.assignment_id,
          userProfileId: row.user_profile_id,
          authUserId: row.auth_user_id,
          displayName: row.display_name,
          email: authMeta?.email ?? null,
          accountStatus: row.account_status,
          platformRole: row.platform_role as PlatformRole,
          assignmentStatus: row.assignment_status,
          mfaEnrolled: authMeta ? authMeta.hasVerifiedTotp : null,
          grantedAt: toIsoString(row.granted_at),
          lastLoginAt: toNullableIsoString(row.last_login_at),
          revokedAt: toNullableIsoString(row.revoked_at),
          revocationReason: row.revocation_reason,
        };
      }),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getAdministrator(
    principal: AuthenticatedPrincipal,
    assignmentId: string,
  ): Promise<PlatformAdminItem> {
    const [row, authUsersMap] = await Promise.all([
      this.runStore((store) =>
        store.getAdministrator(principal.identity.userProfileId, assignmentId),
      ),
      this.supabaseAdmin.listAuthUsersMap().catch(() => new Map()),
    ]);

    if (!row) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Platform administrator assignment not found.',
      });
    }

    const authMeta = authUsersMap.get(row.auth_user_id);
    return {
      assignmentId: row.assignment_id,
      userProfileId: row.user_profile_id,
      authUserId: row.auth_user_id,
      displayName: row.display_name,
      email: authMeta?.email ?? null,
      accountStatus: row.account_status,
      platformRole: row.platform_role as PlatformRole,
      assignmentStatus: row.assignment_status,
      mfaEnrolled: authMeta ? authMeta.hasVerifiedTotp : null,
      grantedAt: toIsoString(row.granted_at),
      lastLoginAt: toNullableIsoString(row.last_login_at),
      revokedAt: toNullableIsoString(row.revoked_at),
      revocationReason: row.revocation_reason,
    };
  }

  async invitePlatformAdmin(
    principal: AuthenticatedPrincipal,
    input: InvitePlatformAdminInput,
  ): Promise<{
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }> {
    const actorUserId = principal.identity.userProfileId;
    const expiryHours = await this.getConfiguredExpiryHours(actorUserId);

    const invitationId = await this.runStore(async (store) => {
      await this.assertEmailAvailable(store, input.email);
      return store.createAdminInvitation({
        actorUserId,
        emailNormalized: input.email.trim().toLowerCase(),
        displayName: input.displayName,
        firstName: input.firstName,
        lastName: input.lastName,
        tokenHash: buildInvitationTokenHash(),
        message: input.message,
        expiresAt: new Date(Date.now() + expiryHours * 3_600_000),
        correlationId: principal.correlationId,
      });
    });

    const delivery = await this.dispatchInvitationEmail({
      actorUserId,
      scope: 'platform',
      invitationId,
      recipientEmail: input.email,
      recipientName: input.displayName,
      invitedByDisplayName: principal.identity.displayName,
      customMessage: input.message,
      expiresHours: expiryHours,
      correlationId: principal.correlationId,
      attemptNumber: 1,
    });

    return {
      invitationId,
      ...delivery,
    };
  }

  async transitionAdminAssignment(
    principal: AuthenticatedPrincipal,
    assignmentId: string,
    action: 'suspend' | 'reactivate' | 'revoke',
    reason: string,
  ): Promise<{ assignmentId: string; status: string }> {
    const status = await this.runStore((store) =>
      store.transitionAdminAssignment({
        actorUserId: principal.identity.userProfileId,
        assignmentId,
        action,
        reason,
        correlationId: principal.correlationId,
      }),
    );
    return { assignmentId, status };
  }

  async listInvitations(
    principal: AuthenticatedPrincipal,
    query: InvitationListQuery,
  ): Promise<PaginatedResponse<PlatformInvitationItem>> {
    const offset = (query.page - 1) * query.pageSize;
    const rows = await this.runStore((store) =>
      store.listInvitations({
        actorUserId: principal.identity.userProfileId,
        scope: query.scope,
        status: query.status,
        tenantId: query.tenantId,
        search: query.search,
        limit: query.pageSize,
        offset,
      }),
    );

    const total = Number(rows[0]?.total_count ?? 0);
    return {
      items: rows.map((row) => this.mapInvitation(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async resendInvitation(
    principal: AuthenticatedPrincipal,
    invitationId: string,
  ): Promise<{
    invitationId: string;
    scope: 'platform' | 'tenant';
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }> {
    const actorUserId = principal.identity.userProfileId;
    const expiryHours = await this.getConfiguredExpiryHours(actorUserId);

    const prepared = await this.runStore((store) =>
      store.prepareResendInvitation({
        actorUserId,
        invitationId,
        newTokenHash: buildInvitationTokenHash(),
        newExpiresAt: new Date(Date.now() + expiryHours * 3_600_000),
        correlationId: principal.correlationId,
      }),
    );

    if (!prepared) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'Pending invitation not found or no longer eligible for resend.',
      });
    }

    const delivery = await this.dispatchInvitationEmail({
      actorUserId,
      scope: prepared.scope,
      invitationId,
      recipientEmail: prepared.email_normalized,
      recipientName: prepared.invited_display_name ?? prepared.email_normalized,
      invitedByDisplayName: principal.identity.displayName,
      tenantName: prepared.tenant_name,
      customMessage: prepared.invitation_message,
      expiresHours: expiryHours,
      correlationId: principal.correlationId,
      attemptNumber: Date.now(),
      resend: true,
    });

    return {
      invitationId,
      scope: prepared.scope,
      ...delivery,
    };
  }

  async revokeInvitation(
    principal: AuthenticatedPrincipal,
    invitationId: string,
    reason: string,
  ): Promise<{ invitationId: string; scope: string; status: 'revoked' }> {
    const scope = await this.runStore((store) =>
      store.revokeInvitation({
        actorUserId: principal.identity.userProfileId,
        invitationId,
        reason,
        correlationId: principal.correlationId,
      }),
    );
    return { invitationId, scope, status: 'revoked' };
  }

  async listAuditEvents(
    principal: AuthenticatedPrincipal,
    query: PlatformAuditQuery,
  ): Promise<PaginatedResponse<PlatformAuditEventItem>> {
    const offset = (query.page - 1) * query.pageSize;
    const rows = await this.runStore((store) =>
      store.listAuditEvents({
        actorUserId: principal.identity.userProfileId,
        eventType: query.eventType,
        outcome: query.outcome,
        tenantId: query.tenantId,
        fromDate: query.fromDate,
        toDate: query.toDate,
        search: query.search,
        limit: query.pageSize,
        offset,
      }),
    );

    const total = Number(rows[0]?.total_count ?? 0);
    return {
      items: rows.map((row) => this.mapAuditEvent(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async getSettings(principal: AuthenticatedPrincipal): Promise<PlatformSettingsState> {
    const row = await this.runStore((store) => store.getSettings(principal.identity.userProfileId));
    const sender = this.emailService.getSenderSummary();

    return {
      defaultTenantQuotaGb: row?.default_tenant_quota_gb ?? 50,
      invitationExpiryHours: row?.invitation_expiry_hours ?? 72,
      privilegedIdleTimeoutMinutes: row?.privileged_idle_timeout_minutes ?? 30,
      privilegedMaxSessionHours: row?.privileged_max_session_hours ?? 12,
      stepUpMaxAgeMinutes: row?.step_up_max_age_minutes ?? 15,
      emailProviderConfigured: sender.configured,
      emailFromAddress: sender.securityFromAddress,
      emailFromName: sender.securityFromName,
      emailNotificationsFrom: sender.notificationsFrom,
      updatedAt: row ? toIsoString(row.updated_at) : new Date().toISOString(),
    };
  }

  async updateSettings(
    principal: AuthenticatedPrincipal,
    input: UpdatePlatformSettingsInput,
  ): Promise<PlatformSettingsState> {
    await this.runStore((store) =>
      store.updateSettings({
        actorUserId: principal.identity.userProfileId,
        defaultTenantQuotaGb: input.defaultTenantQuotaGb,
        invitationExpiryHours: input.invitationExpiryHours,
        privilegedIdleTimeoutMinutes: input.privilegedIdleTimeoutMinutes,
        privilegedMaxSessionHours: input.privilegedMaxSessionHours,
        stepUpMaxAgeMinutes: input.stepUpMaxAgeMinutes,
        correlationId: principal.correlationId,
      }),
    );
    return this.getSettings(principal);
  }
}
