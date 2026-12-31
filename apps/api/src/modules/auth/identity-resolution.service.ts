import { checkInvitationConflict } from './invitation-email.js';
import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  type AccountStatus,
  hasPrivilegedTenantAdminPermission,
  type PlatformRole,
  type RoleAssignmentSummary,
  type WorkspaceSummary,
} from '@v1-docstor/contracts';
import {
  acceptPendingInvitation as dbAcceptPendingInvitation,
  activateUserProfile as dbActivateUserProfile,
  dbAcceptPlatformInvitation,
  dbListAuthorisedCompaniesLite,
  evaluateTenantPermissions as dbEvaluateTenantPermissions,
  getPlatformBootstrapStatus as dbGetPlatformBootstrapStatus,
  readTenantAccess,
  permissionsForScope,
  groupPermissions,
  lookupRequestIdentity,
  type DbIdentityLookupRow,
  getTenantStorageSummary as dbGetTenantStorageSummary,
  listActiveRoleAssignments as dbListActiveRoleAssignments,
  listUserWorkspaces as dbListUserWorkspaces,
  lookupUserIdentity as dbLookupUserIdentity,
  recordUserLogin as dbRecordUserLogin,
} from '@v1-docstor/database';
import { DatabaseService } from '../database/database.service.js';
import type { ResolvedIdentityRecord } from './auth.types.js';

export const IDENTITY_STORE_PORT = Symbol('IDENTITY_STORE_PORT');

export interface IdentityStorePort {
  findIdentityByAuthUserId(authUserId: string): Promise<ResolvedIdentityRecord | null>;
  listWorkspacesForUser(userProfileId: string): Promise<WorkspaceSummary[]>;
  evaluatePermissions(params: {
    tenantId: string;
    userProfileId: string;
    companyId?: string | null;
    departmentId?: string | null;
    strictTenantScope?: boolean;
  }): Promise<string[]>;
  activateProfile(params: {
    authUserId: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{ id: string; status: AccountStatus; displayName: string }>;
  acceptInvitation(params: {
    authUserId: string;
    emailNormalized: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
    invitationId?: string;
  }): Promise<{
    userProfileId: string;
    tenantId: string;
    membershipId: string;
    invitationId: string;
  }>;
  acceptPlatformInvitation?(params: {
    authUserId: string;
    emailNormalized: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
    invitationId?: string;
  }): Promise<{
    userProfileId: string;
    assignmentId: string;
    platformRole: string;
    invitationId: string;
  }>;
  recordLogin(userProfileId: string): Promise<void>;
  getPlatformOverviewStats(): Promise<{ bootstrapCompleted: boolean; tenantCount: number }>;
}

@Injectable()
export class IdentityResolutionService {
  constructor(
    @Inject(DatabaseService)
    private readonly databaseService: DatabaseService,
    @Optional()
    @Inject(IDENTITY_STORE_PORT)
    private readonly customStore?: IdentityStorePort,
  ) {}

  private ensureDbConfigured(): void {
    if (!this.customStore && !this.databaseService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Identity resolution store is not configured.',
      });
    }
  }

  async findIdentityByAuthUserId(authUserId: string): Promise<ResolvedIdentityRecord | null> {
    if (this.customStore) {
      return this.customStore.findIdentityByAuthUserId(authUserId);
    }
    this.ensureDbConfigured();

    return this.toIdentity(
      await this.databaseService.singleStatement((db) => dbLookupUserIdentity(db, authUserId)),
    );
  }

  async lookupRequest(authUserId: string) {
    if (this.customStore) {
      const identity = await this.customStore.findIdentityByAuthUserId(authUserId);
      return { identity, workspaceIds: undefined };
    }
    this.ensureDbConfigured();
    const row = await this.databaseService.singleStatement((db) =>
      lookupRequestIdentity(db, authUserId),
    );
    return { identity: this.toIdentity(row), workspaceIds: row?.workspace_ids };
  }

  private toIdentity(row: DbIdentityLookupRow | null | undefined): ResolvedIdentityRecord | null {
    if (!row) {
      return null;
    }

    return {
      userProfileId: row.id,
      authUserId: row.auth_user_id,
      displayName: row.display_name,
      firstName: row.first_name,
      lastName: row.last_name,
      accountStatus: row.status as AccountStatus,
      lastLoginAt: row.last_login_at ? new Date(row.last_login_at) : null,
      platformAssignment:
        row.platform_assignment_id && row.platform_role && row.platform_status
          ? {
              id: row.platform_assignment_id,
              platformRole: row.platform_role as PlatformRole,
              status: row.platform_status,
            }
          : null,
    };
  }

  async resolveTenantRequest(
    params: { userProfileId: string; tenantId: string; companyId?: string; departmentId?: string },
    summaries: WorkspaceSummary[],
  ) {
    if (this.customStore) {
      const workspace = summaries.find((ws) => ws.tenantId === params.tenantId);
      if (!workspace) throw new ForbiddenException('Workspace access denied.');
      return {
        mfaRequired: workspace.mfaRequired,
        effectivePermissions: await this.customStore.evaluatePermissions(params),
      };
    }
    return this.databaseService.withTenantContext(
      params.tenantId,
      async (db) => {
        const access = await readTenantAccess(db, params);
        if (!access)
          throw new ForbiddenException({
            code: 'WORKSPACE_FORBIDDEN',
            message: 'Active workspace membership required.',
          });
        const all = permissionsForScope(access.grants, {});
        return {
          mfaRequired: access.mfaRequired || hasPrivilegedTenantAdminPermission(all),
          effectivePermissions: permissionsForScope(access.grants, params),
        };
      },
      params.userProfileId,
    );
  }
  async listWorkspacesForUser(
    userProfileId: string,
    permissionsByTenant?: Map<string, string[]>,
  ): Promise<WorkspaceSummary[]> {
    if (this.customStore) {
      return this.customStore.listWorkspacesForUser(userProfileId);
    }
    this.ensureDbConfigured();

    const rawWorkspaces = await this.databaseService.singleStatement((db) =>
      dbListUserWorkspaces(db, userProfileId),
    );

    const summaries: WorkspaceSummary[] = [];
    for (const ws of rawWorkspaces) {
      const { assignments, mfaRequired, storageSummary, authorisedCompanies } =
        await this.databaseService.withTenantContext(
          ws.tenant_id,
          async (db) => {
            const rows = await dbListActiveRoleAssignments(db, {
              tenantId: ws.tenant_id,
              membershipId: ws.membership_id,
            });
            const access = await readTenantAccess(db, { tenantId: ws.tenant_id, userProfileId });
            if (!access || access.membershipId !== ws.membership_id)
              throw new ForbiddenException('Workspace membership changed.');
            const tenantMfaRequired = access.mfaRequired;
            const { allPermissions: tenantPermissions, tenantPermissions: strictTenantPerms } =
              groupPermissions(access.grants);
            permissionsByTenant?.set(ws.tenant_id, tenantPermissions);
            const canReadAllCompanies = strictTenantPerms.some((p) =>
              ['organisation:read', 'organisation:manage', 'tenant:configure'].includes(p),
            );
            const allowedCompanyIds = canReadAllCompanies
              ? null
              : Array.from(
                  new Set(rows.map((r) => r.companyId).filter((id): id is string => Boolean(id))),
                );
            const companiesLite = await dbListAuthorisedCompaniesLite(
              db,
              ws.tenant_id,
              allowedCompanyIds,
            );
            return {
              assignments: rows.map<RoleAssignmentSummary>((row) => ({
                assignmentId: row.assignmentId,
                scopeLevel: row.scopeLevel as RoleAssignmentSummary['scopeLevel'],
                companyId: row.companyId,
                companyName: row.companyName,
                departmentId: row.departmentId,
                departmentName: row.departmentName,
                roleCode: row.roleCode,
                roleName: row.roleName,
              })),
              mfaRequired:
                tenantMfaRequired || hasPrivilegedTenantAdminPermission(tenantPermissions),
              storageSummary: strictTenantPerms.some(
                (p) => p === 'tenant:read' || p === 'tenant:configure',
              )
                ? await dbGetTenantStorageSummary(db, ws.tenant_id)
                : null,
              authorisedCompanies: companiesLite,
            };
          },
          userProfileId,
        );

      summaries.push({
        workspaceType: 'tenant',
        tenantId: ws.tenant_id,
        tenantName: ws.tenant_name,
        tenantSlug: ws.tenant_slug,
        lifecycleStatus: ws.tenant_lifecycle_status,
        membershipId: ws.membership_id,
        roles: assignments,
        platformRole: null,
        mfaRequired,
        storageSummary,
        authorisedCompanies,
      });
    }

    return summaries;
  }

  async evaluatePermissions(params: {
    tenantId: string;
    userProfileId: string;
    companyId?: string | null;
    departmentId?: string | null;
    strictTenantScope?: boolean;
  }): Promise<string[]> {
    if (this.customStore) {
      return this.customStore.evaluatePermissions(params);
    }
    this.ensureDbConfigured();

    return this.databaseService.withTenantContext(
      params.tenantId,
      (db) => dbEvaluateTenantPermissions(db, params),
      params.userProfileId,
    );
  }

  async activateProfile(params: {
    authUserId: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
  }): Promise<{ id: string; status: AccountStatus; displayName: string }> {
    if (this.customStore) {
      return this.customStore.activateProfile(params);
    }
    this.ensureDbConfigured();

    try {
      return await this.databaseService.withTransaction(async (db) => {
        const row = await dbActivateUserProfile(db, params);
        if (!row) {
          throw new NotFoundException({
            code: 'IDENTITY_UNLINKED',
            message: 'No provisioned Docstor profile matches this account.',
          });
        }
        return {
          id: row.id,
          status: row.status as AccountStatus,
          displayName: row.display_name,
        };
      });
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code === 'P0002') {
        throw new NotFoundException({
          code: 'IDENTITY_UNLINKED',
          message: 'No provisioned Docstor profile matches this account.',
        });
      }
      if (code === '42501') {
        throw new ForbiddenException({
          code: 'ACCOUNT_SUSPENDED',
          message: 'This account is suspended or deactivated and cannot be activated.',
        });
      }
      throw error;
    }
  }

  async acceptInvitation(params: {
    authUserId: string;
    emailNormalized: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
    invitationId?: string;
  }): Promise<{
    userProfileId: string;
    tenantId: string;
    membershipId: string;
    invitationId: string;
  }> {
    if (this.customStore) {
      return this.customStore.acceptInvitation(params);
    }
    this.ensureDbConfigured();

    try {
      return await this.databaseService.withTransaction(async (db) => {
        const row = await dbAcceptPendingInvitation(db, params);
        if (!row) {
          throw new NotFoundException({
            code: 'INVITATION_INVALID',
            message: 'No valid pending invitation exists for your account.',
          });
        }
        return {
          userProfileId: row.user_profile_id,
          tenantId: row.tenant_id,
          membershipId: row.membership_id,
          invitationId: row.invitation_id,
        };
      });
    } catch (error) {
      checkInvitationConflict(error);
      const code = (error as { code?: string }).code;
      if (code === 'P0002') {
        throw new NotFoundException({
          code: 'INVITATION_INVALID',
          message: 'No valid pending invitation exists for your account.',
        });
      }
      if (code === '42501') {
        throw new ForbiddenException({
          code: 'ACCOUNT_SUSPENDED',
          message: 'Your account or workspace membership is not eligible for activation.',
        });
      }
      throw error;
    }
  }

  async acceptPlatformInvitation(params: {
    authUserId: string;
    emailNormalized: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
    invitationId?: string;
  }): Promise<{
    scope: 'platform';
    userProfileId: string;
    assignmentId: string;
    platformRole: string;
    invitationId: string;
  }> {
    if (this.customStore) {
      if (!this.customStore.acceptPlatformInvitation) {
        throw new NotFoundException({
          code: 'INVITATION_INVALID',
          message: 'No valid pending platform invitation exists for your account.',
        });
      }
      const result = await this.customStore.acceptPlatformInvitation(params);
      return { scope: 'platform', ...result };
    }
    this.ensureDbConfigured();

    try {
      return await this.databaseService.withTransaction(async (db) => {
        const row = await dbAcceptPlatformInvitation(db, params);
        if (!row) {
          throw new NotFoundException({
            code: 'INVITATION_INVALID',
            message: 'No valid pending platform invitation exists for your account.',
          });
        }
        return {
          scope: 'platform' as const,
          userProfileId: row.user_profile_id,
          assignmentId: row.assignment_id,
          platformRole: 'platform_super_admin',
          invitationId: row.invitation_id,
        };
      });
    } catch (error) {
      checkInvitationConflict(error);
      const code = (error as { code?: string }).code;
      if (code === 'P0002') {
        throw new NotFoundException({
          code: 'INVITATION_INVALID',
          message: 'No valid pending platform invitation exists for your account.',
        });
      }
      if (code === '42501') {
        throw new ForbiddenException({
          code: 'ACCOUNT_SUSPENDED',
          message: 'Your account or platform role assignment is not eligible for activation.',
        });
      }
      throw error;
    }
  }

  async recordLogin(userProfileId: string): Promise<void> {
    if (this.customStore) {
      await this.customStore.recordLogin(userProfileId);
      return;
    }
    if (!this.databaseService.isConfigured()) {
      return;
    }
    await this.databaseService.singleStatement((db) => dbRecordUserLogin(db, userProfileId));
  }

  async getPlatformOverviewStats(): Promise<{
    bootstrapCompleted: boolean;
    tenantCount: number;
  }> {
    if (this.customStore) {
      return this.customStore.getPlatformOverviewStats();
    }
    this.ensureDbConfigured();

    return this.databaseService.singleStatement((db) => dbGetPlatformBootstrapStatus(db));
  }
}
