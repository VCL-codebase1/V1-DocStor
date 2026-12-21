import { BadRequestException, Injectable, Inject, NotFoundException } from '@nestjs/common';
import type {
  PaginatedResponse,
  TenantAdminOverview,
  TenantAuditEventItem,
  TenantAuditQuery,
  TenantDashboardOverview,
  TenantOnboardingChecklist,
  TenantSettingsItem,
  UpdateTenantSettingsInput,
} from '@v1-docstor/contracts';
import {
  buildDocumentVisibilityContextFromScoped,
  visibleAuditDocument,
  dbGetDocumentDashboardStats,
  dbGetMembershipClearanceMap,
  dbGetReservedBytesForTenant,
  dbGetTenantCounts,
  dbGetTenantSettings,
  dbListAuthorisedDocumentAuditEvents,
  dbListTenantAuditEvents,
  dbRecordTenantAuditEvent,
  eq,
  sql,
  tenantSettings,
  tenants,
  type DbAuditEventRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService, translateTenantDbError } from './tenant-scope.service.js';

function mapAuditRow(row: DbAuditEventRow): TenantAuditEventItem {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    actorUserId: row.actor_user_id,
    actorDisplayName: row.actor_display_name,
    actorType: row.actor_type,
    eventType: row.event_type,
    targetEntityType: row.target_entity_type,
    targetEntityId: row.target_entity_id,
    outcome: row.outcome,
    correlationId: row.correlation_id,
    metadata: {},
    beforeState: null,
    afterState: null,
    occurredAt: new Date(row.occurred_at).toISOString(),
  };
}

import { workspaceSetup } from './workspace-setup.js';
@Injectable()
export class TenantAdminService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
  ) {}

  async getOverview(principal: AuthenticatedPrincipal): Promise<TenantAdminOverview> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const settings = await dbGetTenantSettings(db, auth.tenantId);
      if (!settings) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tenant settings not found.' });
      }

      const isTenantScope = this.scope.hasTenantPermission(
        auth,
        'tenant:read',
        'tenant:configure',
        'organisation:read',
        'organisation:manage',
      );
      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'tenant:configure',
        'tenant:read',
        'organisation:read',
        'organisation:manage',
      );
      const accounting = this.scope.hasTenantPermission(auth, 'tenant:configure', 'tenant:read');
      const counts = await dbGetTenantCounts(db, auth.tenantId, allowedCompanyIds);

      const canReadAudit =
        this.scope.hasTenantPermission(auth, 'audit:read') ||
        (this.scope.getAuthorisedCompanyIdsFor(auth, 'audit:read')?.length ?? 0) > 0;
      const auditCompanyIds = this.scope.getAuthorisedCompanyIdsFor(auth, 'audit:read');
      const recentRows = canReadAudit
        ? await dbListTenantAuditEvents(db, {
            tenantId: auth.tenantId,
            allowedCompanyIds: auditCompanyIds,
            limit: 6,
            offset: 0,
          })
        : [];

      const totalCompanies = Number(counts.total_companies);
      const totalDepartments = Number(counts.total_departments);
      const totalBranches = Number(counts.total_branches);
      const activeMembers = Number(counts.active_members);

      return {
        tenantId: settings.tenant_id,
        tenantName: settings.display_name,
        tenantSlug: settings.slug,
        tenantStatus: settings.status,
        scopeType: isTenantScope ? 'tenant' : 'company',
        totalCompanies,
        activeCompanies: Number(counts.active_companies),
        totalDepartments,
        totalBranches,
        canViewOrganisation: allowedCompanyIds === null || allowedCompanyIds.length > 0,
        activeMembers: this.scope.hasTenantPermission(auth, 'membership:read', 'tenant:configure')
          ? activeMembers
          : null,
        pendingInvitations: this.scope.hasTenantPermission(
          auth,
          'invitation:read',
          'tenant:configure',
        )
          ? Number(counts.pending_invitations)
          : null,
        configuredRoles: this.scope.hasTenantPermission(auth, 'rbac:read', 'rbac:manage')
          ? Number(counts.configured_roles)
          : null,
        allocatedQuotaBytes: accounting ? settings.allocated_quota_bytes : null,
        usedBytes: accounting ? settings.used_bytes : null,
        onboarding: this.scope.hasTenantPermission(auth, 'tenant:configure')
          ? await workspaceSetup(db, auth.tenantId, counts)
          : null,
        recentActivity: recentRows.map(mapAuditRow),
      };
    });
  }

  async getSettings(principal: AuthenticatedPrincipal): Promise<TenantSettingsItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'tenant_settings',
        auth.tenantId,
        'tenant:read',
        'tenant:configure',
      );
      const row = await dbGetTenantSettings(db, auth.tenantId);
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tenant settings not found.' });
      }
      return {
        tenantId: row.tenant_id,
        slug: row.slug,
        displayName: row.display_name,
        legalName: row.legal_name,
        tenantType: row.tenant_type,
        status: row.status,
        countryCode: row.country_code,
        timezone: row.timezone,
        locale: row.locale,
        mfaRequired: row.mfa_required,
        sessionTimeoutMinutes: row.session_timeout_minutes,
        defaultReviewCycleDays: row.default_review_cycle_days,
        invitationExpiryHours: row.invitation_expiry_hours,
        allowCompanyBrandingOverride: row.allow_company_branding_override,
        allowCompanyReviewOverride: row.allow_company_review_override,
        allocatedQuotaBytes: row.allocated_quota_bytes,
        usedBytes: row.used_bytes,
        settingsReviewedAt: row.settings_reviewed_at
          ? new Date(row.settings_reviewed_at).toISOString()
          : null,
        updatedAt: new Date(row.updated_at).toISOString(),
      };
    });
  }

  async updateSettings(
    principal: AuthenticatedPrincipal,
    input: UpdateTenantSettingsInput,
  ): Promise<TenantSettingsItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'tenant_settings',
        auth.tenantId,
        'tenant:configure',
      );

      const before = await dbGetTenantSettings(db, auth.tenantId);
      if (!before) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tenant settings not found.' });
      }

      try {
        const tenantPatch: Record<string, unknown> = { updatedAt: new Date() };
        if (input.displayName !== undefined) tenantPatch.displayName = input.displayName;
        if (input.legalName !== undefined) tenantPatch.legalName = input.legalName;
        if (input.timezone !== undefined) tenantPatch.timezone = input.timezone;
        if (input.locale !== undefined) tenantPatch.locale = input.locale;

        await db.update(tenants).set(tenantPatch).where(eq(tenants.id, auth.tenantId));

        const settingsPatch: Record<string, unknown> = {
          settingsReviewedAt: new Date(),
          updatedAt: new Date(),
        };
        if (input.mfaRequired !== undefined) settingsPatch.mfaRequired = input.mfaRequired;
        if (input.sessionTimeoutMinutes !== undefined)
          settingsPatch.sessionTimeoutMinutes = input.sessionTimeoutMinutes;
        if (input.defaultReviewCycleDays !== undefined)
          settingsPatch.defaultReviewCycleDays = input.defaultReviewCycleDays;
        if (input.invitationExpiryHours !== undefined)
          settingsPatch.invitationExpiryHours = input.invitationExpiryHours;
        if (input.allowCompanyBrandingOverride !== undefined)
          settingsPatch.allowCompanyBrandingOverride = input.allowCompanyBrandingOverride;
        if (input.allowCompanyReviewOverride !== undefined)
          settingsPatch.allowCompanyReviewOverride = input.allowCompanyReviewOverride;

        await db
          .update(tenantSettings)
          .set(settingsPatch)
          .where(eq(tenantSettings.tenantId, auth.tenantId));

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'tenant.settings.updated',
          targetEntityType: 'tenant_settings',
          targetEntityId: auth.tenantId,
          outcome: 'success',
          correlationId: auth.correlationId,
          beforeState: {
            displayName: before.display_name,
            timezone: before.timezone,
            locale: before.locale,
            mfaRequired: before.mfa_required,
            sessionTimeoutMinutes: before.session_timeout_minutes,
            invitationExpiryHours: before.invitation_expiry_hours,
          },
          afterState: { ...input },
        });
      } catch (err) {
        translateTenantDbError(err, 'Unable to update tenant settings.');
      }

      const updated = await dbGetTenantSettings(db, auth.tenantId);
      if (!updated) {
        throw new BadRequestException({ code: 'VALIDATION_FAILED', message: 'Settings missing.' });
      }
      return {
        tenantId: updated.tenant_id,
        slug: updated.slug,
        displayName: updated.display_name,
        legalName: updated.legal_name,
        tenantType: updated.tenant_type,
        status: updated.status,
        countryCode: updated.country_code,
        timezone: updated.timezone,
        locale: updated.locale,
        mfaRequired: updated.mfa_required,
        sessionTimeoutMinutes: updated.session_timeout_minutes,
        defaultReviewCycleDays: updated.default_review_cycle_days,
        invitationExpiryHours: updated.invitation_expiry_hours,
        allowCompanyBrandingOverride: updated.allow_company_branding_override,
        allowCompanyReviewOverride: updated.allow_company_review_override,
        allocatedQuotaBytes: updated.allocated_quota_bytes,
        usedBytes: updated.used_bytes,
        settingsReviewedAt: updated.settings_reviewed_at
          ? new Date(updated.settings_reviewed_at).toISOString()
          : null,
        updatedAt: new Date(updated.updated_at).toISOString(),
      };
    });
  }

  async getOnboarding(
    principal: AuthenticatedPrincipal,
    dismiss = false,
  ): Promise<TenantOnboardingChecklist> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'tenant_onboarding',
        auth.tenantId,
        'tenant:configure',
      );
      return workspaceSetup(
        db,
        auth.tenantId,
        await dbGetTenantCounts(db, auth.tenantId, null),
        dismiss,
      );
    });
  }
  async getDashboardOverview(
    principal: AuthenticatedPrincipal,
    report = false,
    companyId?: string,
  ): Promise<TenantDashboardOverview> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const reportScope = report ? await this.scope.reportScope(db, auth) : undefined;
      const hasTenantDashboard =
        !reportScope && this.scope.hasTenantPermission(auth, 'tenant:read', 'tenant:configure');
      const orgIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'organisation:read',
        'organisation:manage',
        'tenant:configure',
        'tenant:read',
      );
      const companyIds = reportScope
        ? reportScope.companies.filter((id) => !orgIds || orgIds.includes(id))
        : orgIds;
      const canViewOrganisation = companyIds === null || companyIds.length > 0;
      const canViewMembers =
        !reportScope && this.scope.hasTenantPermission(auth, 'membership:read', 'tenant:configure');
      const canViewInvitations =
        !reportScope && this.scope.hasTenantPermission(auth, 'invitation:read', 'tenant:configure');
      const settings = await dbGetTenantSettings(db, auth.tenantId);
      if (!settings) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tenant not found.' });
      }
      const counts = await dbGetTenantCounts(db, auth.tenantId, companyIds);

      const canReadAudit =
        this.scope.hasTenantPermission(auth, 'audit:read') ||
        (this.scope.getAuthorisedCompanyIdsFor(auth, 'audit:read')?.length ?? 0) > 0;
      const auditCompanyIds = this.scope.getAuthorisedCompanyIdsFor(auth, 'audit:read');
      const recentRows =
        !report && canReadAudit
          ? await dbListTenantAuditEvents(db, {
              tenantId: auth.tenantId,
              allowedCompanyIds: auditCompanyIds,
              limit: 6,
              offset: 0,
            })
          : [];

      const totalCompanies = Number(counts.total_companies);
      const activeMembers = Number(counts.active_members);

      const canManageTenantOnboarding =
        !report && this.scope.hasTenantPermission(auth, 'tenant:configure');
      // Authoritative live document & storage stats scoped to caller's permissions and clearance.
      const memRes = await db.execute(sql`
        SELECT id FROM app.tenant_memberships
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND user_profile_id = ${auth.actorUserId}::uuid
          AND status = 'active'
        LIMIT 1
      `);
      const membershipId = (memRes.rows[0] as { id: string } | undefined)?.id ?? null;
      const clearance = membershipId
        ? await dbGetMembershipClearanceMap(db, auth.tenantId, membershipId)
        : { tenantRank: 2, companyRanks: {}, departmentRanks: {} };
      const visibility = membershipId
        ? buildDocumentVisibilityContextFromScoped({
            membershipId,
            tenantPermissions: auth.scoped.tenantPermissions,
            companyPermissions: auth.scoped.companyPermissions,
            departmentPermissions: auth.scoped.departmentPermissions,
            clearance,
          })
        : null;
      const includeTenantLibs = this.scope.hasTenantPermission(
        auth,
        'library:read',
        'library:create',
      );
      const allowedLibCompanyIds = includeTenantLibs
        ? null
        : (this.scope.getAuthorisedCompanyIdsFor(auth, 'library:read', 'library:create') ?? []);
      const docStats =
        membershipId && visibility
          ? await dbGetDocumentDashboardStats(db, {
              tenantId: auth.tenantId,
              membershipId,
              hasTenantRead: visibility.hasTenantRead,
              allowedCompanyIds: visibility.allowedCompanyIds,
              allowedDepartmentIds: visibility.allowedDepartmentIds,
              canUseExplicitGrants: visibility.canUseExplicitGrants,
              tenantClearanceRank: visibility.tenantClearanceRank,
              companyClearanceRanks: visibility.companyClearanceRanks,
              departmentClearanceRanks: visibility.departmentClearanceRanks,
              includeTenantLibraries: includeTenantLibs,
              report,
              reportScope,
              companyId,
              allowedLibraryCompanyIds: allowedLibCompanyIds,
            })
          : {
              metrics: {
                drafts: 0,
                available: 0,
                archived: 0,
                recent: 0,
                owned: 0,
                favourites: 0,
                lifecycle: {},
                trend: {},
              },
              totalDocuments: 0,
              totalLibraries: 0,
              filesAwaitingProcessing: 0,
              quarantinedOrFailedFiles: 0,
              documentsByCompany: [],
              documentsByCategory: [],
            };
      const reservedBytes = hasTenantDashboard
        ? await dbGetReservedBytesForTenant(db, auth.tenantId)
        : null;
      const recentDocumentRows =
        !report && visibility?.canUseExplicitGrants
          ? ((await dbListAuthorisedDocumentAuditEvents(db, {
              tenantId: auth.tenantId,
              visibility,
              companyId,
              includeLibraryEvents:
                !companyId && this.scope.hasTenantPermission(auth, 'library:read'),
            })) as unknown as DbAuditEventRow[])
          : [];
      return {
        tenantId: settings.tenant_id,
        tenantName: settings.display_name,
        tenantStatus: settings.status,
        scopeType: hasTenantDashboard ? 'tenant' : 'company',
        companiesCount: totalCompanies,
        activeCompaniesCount: Number(counts.active_companies),
        departmentsCount: Number(counts.active_departments),
        branchesCount: Number(counts.active_branches),
        activeMembersCount: canViewMembers ? activeMembers : 0,
        pendingInvitationsCount: canViewInvitations ? Number(counts.pending_invitations) : 0,
        configuredRolesCount:
          !reportScope && this.scope.hasTenantPermission(auth, 'rbac:read', 'rbac:manage')
            ? Number(counts.configured_roles)
            : null,
        allocatedQuotaBytes: hasTenantDashboard ? settings.allocated_quota_bytes : null,
        usedBytes: hasTenantDashboard ? settings.used_bytes : null,
        reservedBytes,
        generatedAt: new Date().toISOString(),
        canViewOrganisation,
        canViewMembers,
        canViewInvitations,
        canReadAudit,
        canViewDocuments: Boolean(visibility?.canUseExplicitGrants),
        metrics: docStats.metrics,
        documentsStatus: 'live',
        totalDocuments: docStats.totalDocuments,
        totalLibraries: reportScope ? 0 : docStats.totalLibraries,
        filesAwaitingProcessing: canManageTenantOnboarding ? docStats.filesAwaitingProcessing : 0,
        quarantinedOrFailedFiles: canManageTenantOnboarding ? docStats.quarantinedOrFailedFiles : 0,
        documentsByCompany: docStats.documentsByCompany,
        documentsByCategory: docStats.documentsByCategory,
        recentDocumentActivity: recentDocumentRows.map(mapAuditRow),
        onboarding: canManageTenantOnboarding
          ? await workspaceSetup(db, auth.tenantId, counts)
          : null,
        recentActivity: recentRows.map(mapAuditRow),
      };
    });
  }

  async listAuditEvents(
    principal: AuthenticatedPrincipal,
    query: TenantAuditQuery,
  ): Promise<PaginatedResponse<TenantAuditEventItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(auth, 'audit:read');
      if (allowedCompanyIds !== null && allowedCompanyIds.length === 0) {
        await this.scope.assertTenantPermission(db, auth, 'audit_events', null, 'audit:read');
      }

      const offset = (query.page - 1) * query.pageSize;
      const memRes = await db.execute(sql`
        SELECT id FROM app.tenant_memberships
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND user_profile_id = ${auth.actorUserId}::uuid
          AND status = 'active'
        LIMIT 1
      `);
      const membershipId = (memRes.rows[0] as { id: string } | undefined)?.id ?? null;
      const clearance = membershipId
        ? await dbGetMembershipClearanceMap(db, auth.tenantId, membershipId)
        : null;
      const visibility =
        membershipId && clearance
          ? buildDocumentVisibilityContextFromScoped({
              membershipId,
              tenantPermissions: auth.scoped.tenantPermissions,
              companyPermissions: auth.scoped.companyPermissions,
              departmentPermissions: auth.scoped.departmentPermissions,
              clearance,
            })
          : null;
      const rows = await dbListTenantAuditEvents(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds,
        actor: query.actor,
        category: query.category,
        resource: query.resource,
        companyId: query.companyId,
        documentPredicate: visibility ? visibleAuditDocument(visibility) : undefined,
        eventType: query.eventType,
        outcome: query.outcome,
        fromDate: query.fromDate,
        toDate: query.toDate,
        search: query.search,
        limit: query.pageSize,
        offset,
      });

      return {
        items: rows.map(mapAuditRow),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }
}
