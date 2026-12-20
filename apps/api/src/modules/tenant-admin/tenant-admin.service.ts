import { BadRequestException, Injectable, Inject, NotFoundException } from '@nestjs/common';
import type {
  PaginatedResponse,
  TenantAdminOverview,
  TenantAuditEventItem,
  TenantAuditQuery,
  TenantDashboardOverview,
  TenantOnboardingChecklist,
  TenantOnboardingMilestone,
  TenantSettingsItem,
  UpdateTenantSettingsInput,
} from '@v1-docstor/contracts';
import {
  buildDocumentVisibilityContextFromScoped,
  dbGetAuthorisedDocumentIds,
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
    metadata: row.metadata ?? {},
    beforeState: row.before_state ?? null,
    afterState: row.after_state ?? null,
    occurredAt: new Date(row.occurred_at).toISOString(),
  };
}

function buildOnboardingChecklist(params: {
  settingsReviewedAt: Date | string | null;
  totalCompanies: number;
  totalDepartments: number;
  totalBranches: number;
  customRoles: number;
  totalInvitations: number;
  activeMembers: number;
  totalLibraries?: number;
}): TenantOnboardingChecklist {
  const milestones: TenantOnboardingMilestone[] = [
    {
      key: 'admin_activated',
      title: 'Tenant Administrator account activated',
      description: 'Initial administrator identity verified with mandatory MFA.',
      status: 'completed',
      href: '/auth/mfa/enrol',
    },
    {
      key: 'settings_reviewed',
      title: 'Tenant settings reviewed',
      description: 'Confirm workspace timezone, locale, MFA policy and invitation expiry.',
      status: params.settingsReviewedAt ? 'completed' : 'pending',
      href: '/settings',
    },
    {
      key: 'first_company_created',
      title: 'First company created',
      description: 'Create your primary operating entity or corporate subsidiary.',
      status: params.totalCompanies > 0 ? 'completed' : 'pending',
      href: '/organisation/companies',
    },
    {
      key: 'first_department_created',
      title: 'First department created',
      description: 'Configure at least one department inside a company.',
      status: params.totalDepartments > 0 ? 'completed' : 'pending',
      href: '/organisation/departments',
    },
    {
      key: 'structure_configured',
      title: 'Organisational structure configured',
      description: 'Add at least one operational branch or office location.',
      status: params.totalBranches > 0 ? 'completed' : 'pending',
      href: '/organisation/branches',
    },
    {
      key: 'roles_reviewed',
      title: 'Roles reviewed or configured',
      description: 'Create a custom role or tailor permissions for your organisation.',
      status: params.customRoles > 0 ? 'completed' : 'pending',
      href: '/administration/roles',
    },
    {
      key: 'first_employee_invited',
      title: 'First employee invited',
      description: 'Send a scoped invitation to a colleague via Docstor branded email.',
      status: params.totalInvitations > 0 ? 'completed' : 'pending',
      href: '/administration/invitations',
    },
    {
      key: 'employee_activated',
      title: 'Employee membership activated',
      description: 'At least two active members collaborating inside this tenant.',
      status: params.activeMembers > 1 ? 'completed' : 'pending',
      href: '/administration/users',
    },
    {
      key: 'document_library_setup',
      title: 'Document Library setup',
      description: 'Create your first tenant or company document library for controlled files.',
      status: (params.totalLibraries ?? 0) > 0 ? 'completed' : 'pending',
      href: '/documents/libraries',
    },
  ];

  const actionable = milestones.filter((m) => m.status !== 'upcoming');
  const completedCount = actionable.filter((m) => m.status === 'completed').length;
  return {
    completedCount,
    totalActionableCount: actionable.length,
    percentComplete:
      actionable.length > 0 ? Math.round((completedCount / actionable.length) * 100) : 0,
    milestones,
  };
}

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
      const allowedCompanyIds = isTenantScope ? null : auth.authorisedCompanyIds;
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
        activeMembers,
        pendingInvitations: isTenantScope ? Number(counts.pending_invitations) : 0,
        configuredRoles: isTenantScope ? Number(counts.configured_roles) : 0,
        allocatedQuotaBytes: isTenantScope ? settings.allocated_quota_bytes : '0',
        usedBytes: isTenantScope ? settings.used_bytes : '0',
        onboarding: buildOnboardingChecklist({
          settingsReviewedAt: settings.settings_reviewed_at,
          totalCompanies,
          totalDepartments,
          totalBranches,
          customRoles: Number(counts.custom_roles),
          totalInvitations: Number(counts.total_invitations),
          activeMembers,
        }),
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

  async getOnboarding(principal: AuthenticatedPrincipal): Promise<TenantOnboardingChecklist> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'tenant_onboarding',
        auth.tenantId,
        'tenant:read',
        'tenant:configure',
        'dashboard:read',
      );
      const settings = await dbGetTenantSettings(db, auth.tenantId);
      const counts = await dbGetTenantCounts(db, auth.tenantId, null);
      const libRes = await db.execute(sql`
        SELECT count(*)::int AS cnt FROM app.document_libraries
        WHERE tenant_id = ${auth.tenantId}::uuid AND status = 'active'
      `);
      const totalLibraries = Number((libRes.rows[0] as { cnt: number } | undefined)?.cnt ?? 0);
      return buildOnboardingChecklist({
        settingsReviewedAt: settings?.settings_reviewed_at ?? null,
        totalCompanies: Number(counts.total_companies),
        totalDepartments: Number(counts.total_departments),
        totalBranches: Number(counts.total_branches),
        customRoles: Number(counts.custom_roles),
        totalInvitations: Number(counts.total_invitations),
        activeMembers: Number(counts.active_members),
        totalLibraries,
      });
    });
  }

  async getDashboardOverview(principal: AuthenticatedPrincipal): Promise<TenantDashboardOverview> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const hasTenantDashboard = this.scope.hasTenantPermission(
        auth,
        'dashboard:read',
        'tenant:read',
        'tenant:configure',
      );
      const companyIds = hasTenantDashboard ? null : auth.authorisedCompanyIds;
      const settings = await dbGetTenantSettings(db, auth.tenantId);
      if (!settings) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Tenant not found.' });
      }
      const counts = await dbGetTenantCounts(db, auth.tenantId, companyIds);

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

      const canManageTenantOnboarding = this.scope.hasTenantPermission(
        auth,
        'tenant:configure',
        'company:create',
        'rbac:manage',
      );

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
              allowedLibraryCompanyIds: allowedLibCompanyIds,
            })
          : {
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
      const canReadDocAudit =
        this.scope.hasTenantPermission(auth, 'document:audit_read', 'audit:read') ||
        (this.scope.getAuthorisedCompanyIdsFor(auth, 'document:audit_read', 'audit:read')?.length ??
          0) > 0;
      const recentDocumentRows =
        canReadDocAudit && visibility
          ? ((await dbListAuthorisedDocumentAuditEvents(db, {
              tenantId: auth.tenantId,
              visibility,
              limit: 6,
            })) as unknown as DbAuditEventRow[])
          : [];
      const filteredRecentRows = await this.filterConfidentialDocumentAuditRows(
        db,
        auth.tenantId,
        visibility,
        recentRows,
      );

      return {
        tenantId: settings.tenant_id,
        tenantName: settings.display_name,
        tenantStatus: settings.status,
        scopeType: hasTenantDashboard ? 'tenant' : 'company',
        companiesCount: totalCompanies,
        activeCompaniesCount: Number(counts.active_companies),
        departmentsCount: totalDepartments,
        branchesCount: totalBranches,
        activeMembersCount: activeMembers,
        pendingInvitationsCount: hasTenantDashboard ? Number(counts.pending_invitations) : 0,
        configuredRolesCount: hasTenantDashboard ? Number(counts.configured_roles) : 0,
        allocatedQuotaBytes: hasTenantDashboard ? settings.allocated_quota_bytes : null,
        usedBytes: hasTenantDashboard ? settings.used_bytes : null,
        reservedBytes,
        documentsStatus: 'live',
        totalDocuments: docStats.totalDocuments,
        totalLibraries: docStats.totalLibraries,
        filesAwaitingProcessing: canManageTenantOnboarding ? docStats.filesAwaitingProcessing : 0,
        quarantinedOrFailedFiles: canManageTenantOnboarding ? docStats.quarantinedOrFailedFiles : 0,
        documentsByCompany: docStats.documentsByCompany,
        documentsByCategory: docStats.documentsByCategory,
        recentDocumentActivity: recentDocumentRows.map(mapAuditRow),
        onboarding: canManageTenantOnboarding
          ? buildOnboardingChecklist({
              settingsReviewedAt: settings.settings_reviewed_at,
              totalCompanies,
              totalDepartments,
              totalBranches,
              customRoles: Number(counts.custom_roles),
              totalInvitations: Number(counts.total_invitations),
              activeMembers,
              totalLibraries: docStats.totalLibraries,
            })
          : null,
        recentActivity: filteredRecentRows.map(mapAuditRow),
      };
    });
  }

  private async filterConfidentialDocumentAuditRows(
    db: Parameters<typeof dbGetAuthorisedDocumentIds>[0],
    tenantId: string,
    visibility: ReturnType<typeof buildDocumentVisibilityContextFromScoped> | null,
    rows: DbAuditEventRow[],
  ): Promise<DbAuditEventRow[]> {
    const docEventTypes = new Set([
      'document',
      'document_file',
      'document_version',
      'document_access_grant',
    ]);
    const getDocId = (row: DbAuditEventRow): string | null => {
      if (row.target_entity_type === 'document' && row.target_entity_id) {
        return row.target_entity_id;
      }
      const metaDocId = row.metadata?.document_id;
      return typeof metaDocId === 'string' ? metaDocId : null;
    };
    const candidateIds = rows
      .filter((r) => docEventTypes.has(r.target_entity_type) || Boolean(r.metadata?.document_id))
      .map(getDocId)
      .filter((id): id is string => Boolean(id));
    if (candidateIds.length === 0) return rows;
    if (!visibility) {
      return rows.filter(
        (r) => !docEventTypes.has(r.target_entity_type) && !r.metadata?.document_id,
      );
    }
    const authorisedIds = await dbGetAuthorisedDocumentIds(db, tenantId, visibility, candidateIds);
    return rows.filter((r) => {
      const isDoc = docEventTypes.has(r.target_entity_type) || Boolean(r.metadata?.document_id);
      if (!isDoc) return true;
      const docId = getDocId(r);
      return Boolean(docId && authorisedIds.has(docId));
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
      const rows = await dbListTenantAuditEvents(db, {
        tenantId: auth.tenantId,
        allowedCompanyIds,
        eventType: query.eventType,
        outcome: query.outcome,
        fromDate: query.fromDate,
        toDate: query.toDate,
        search: query.search,
        limit: query.pageSize,
        offset,
      });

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
      const filteredRows = await this.filterConfidentialDocumentAuditRows(
        db,
        auth.tenantId,
        visibility,
        rows,
      );

      return {
        items: filteredRows.map(mapAuditRow),
        total: Math.max(0, Number(rows[0]?.total_count ?? 0) - (rows.length - filteredRows.length)),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }
}
