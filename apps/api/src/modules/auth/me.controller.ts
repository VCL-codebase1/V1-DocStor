import { Controller, ForbiddenException, Get, Inject, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  type AuthenticatedUserContext,
  hasPrivilegedTenantAdminPermission,
  type PermissionsResponse,
  resolvePlatformPermissions,
  type WorkspacesResponse,
  type WorkspaceSummary,
} from '@v1-docstor/contracts';
import { z } from 'zod';
import { AuthAuditService } from './auth-audit.service.js';
import { AllowPendingActivation, AllowUnassigned, CurrentPrincipal } from './auth.decorators.js';
import type { AuthenticatedPrincipal } from './auth.types.js';
import { IdentityResolutionService } from './identity-resolution.service.js';

const permissionQuerySchema = z.object({
  tenantId: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

@ApiTags('Identity & Context')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(
    @Inject(IdentityResolutionService)
    private readonly identityResolution: IdentityResolutionService,
    @Inject(AuthAuditService)
    private readonly authAudit: AuthAuditService,
  ) {}

  @Get()
  @AllowPendingActivation()
  @AllowUnassigned()
  @ApiOperation({
    summary:
      'Resolve verified Supabase user to Docstor application profile, workspaces and permissions',
  })
  @ApiQuery({ name: 'tenantId', required: false, format: 'uuid' })
  @ApiOkResponse({ description: 'Verified user profile and workspace capabilities.' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer JWT.' })
  @ApiForbiddenResponse({ description: 'Unlinked, suspended, or unauthorised workspace context.' })
  async getMe(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query('tenantId') requestedTenantId?: string,
  ): Promise<AuthenticatedUserContext> {
    const parsedQuery = permissionQuerySchema.safeParse({ tenantId: requestedTenantId });
    const targetTenantId =
      (parsedQuery.success ? parsedQuery.data.tenantId : undefined) ?? principal.activeTenantId;

    const platformWorkspace: WorkspaceSummary | null =
      principal.identity.accountStatus === 'active' &&
      principal.identity.platformAssignment?.platformRole === 'platform_super_admin'
        ? {
            workspaceType: 'platform',
            tenantId: null,
            tenantName: 'Platform Operations Console',
            tenantSlug: null,
            lifecycleStatus: 'active',
            membershipId: null,
            roles: [],
            platformRole: principal.identity.platformAssignment.platformRole,
            mfaRequired: true,
          }
        : null;

    const availableWorkspaces: WorkspaceSummary[] = [
      ...(platformWorkspace ? [platformWorkspace] : []),
      ...principal.workspaces,
    ];

    let activeWorkspace: WorkspaceSummary | null = null;
    let effectivePermissions: string[] = [];
    let tenantScopedPermissions: string[] = [];

    if (targetTenantId) {
      const matched = principal.workspaces.find((ws) => ws.tenantId === targetTenantId);
      if (!matched) {
        throw new ForbiddenException({
          code: 'WORKSPACE_FORBIDDEN',
          message: 'You do not hold an active membership in the requested workspace.',
        });
      }
      activeWorkspace = matched;
    } else if (principal.workspaces.length === 1 && principal.workspaces[0]?.tenantId) {
      activeWorkspace = principal.workspaces[0];
    } else if (availableWorkspaces.length === 1 && platformWorkspace) {
      activeWorkspace = platformWorkspace;
    }

    if (activeWorkspace?.workspaceType === 'tenant' && activeWorkspace.tenantId) {
      effectivePermissions =
        principal.permissionsByTenant?.get(activeWorkspace.tenantId) ??
        (await this.identityResolution.evaluatePermissions({
          tenantId: activeWorkspace.tenantId,
          userProfileId: principal.identity.userProfileId,
        }));
      tenantScopedPermissions = await this.identityResolution.evaluatePermissions({
        tenantId: activeWorkspace.tenantId,
        userProfileId: principal.identity.userProfileId,
        strictTenantScope: true,
      });
      if (hasPrivilegedTenantAdminPermission(effectivePermissions)) {
        const normalizedWorkspace: WorkspaceSummary = {
          ...activeWorkspace,
          mfaRequired: true,
        };
        activeWorkspace = normalizedWorkspace;
        const idx = availableWorkspaces.findIndex(
          (ws) => ws.workspaceType === 'tenant' && ws.tenantId === normalizedWorkspace.tenantId,
        );
        if (idx >= 0) {
          availableWorkspaces[idx] = normalizedWorkspace;
        }
      }
    }

    if (principal.identity.accountStatus === 'active' && principal.identity.userProfileId) {
      await this.identityResolution
        .recordLogin(principal.identity.userProfileId)
        .catch(() => undefined);
    }

    const isActivePlatformSuperAdmin =
      principal.identity.accountStatus === 'active' &&
      principal.identity.platformAssignment?.status === 'active' &&
      principal.identity.platformAssignment.platformRole === 'platform_super_admin';

    await this.authAudit.recordSecurityEvent({
      tenantId: activeWorkspace?.tenantId ?? null,
      actorUserId: principal.identity.userProfileId || null,
      actorType: isActivePlatformSuperAdmin ? 'platform_admin' : 'user',
      eventType: 'auth.session.resolved',
      targetEntityType: 'user_profile',
      targetEntityId: principal.identity.userProfileId,
      outcome: 'success',
      correlationId: principal.correlationId,
      metadata: { mfa_assurance: principal.claims.aal },
    });

    const activePlatformAssignment =
      principal.identity.accountStatus === 'active' ? principal.identity.platformAssignment : null;
    const platformPermissions =
      activePlatformAssignment?.status === 'active'
        ? resolvePlatformPermissions(activePlatformAssignment.platformRole)
        : [];

    return {
      userProfileId: principal.identity.userProfileId,
      authUserId: principal.identity.authUserId,
      email: principal.claims.email,
      displayName: principal.identity.displayName,
      firstName: principal.identity.firstName,
      lastName: principal.identity.lastName,
      accountStatus: principal.identity.accountStatus,
      mfaAssuranceLevel: principal.claims.aal,
      mfaVerified: principal.claims.aal === 'aal2',
      mfaVerifiedAt:
        principal.claims.mfaVerifiedAt !== null
          ? new Date(principal.claims.mfaVerifiedAt * 1000).toISOString()
          : null,
      platformAssignment: activePlatformAssignment,
      platformPermissions,
      activeWorkspace,
      availableWorkspaces,
      effectivePermissions,
      tenantScopedPermissions,
      resolvedAt: new Date().toISOString(),
    };
  }

  @Get('workspaces')
  @AllowUnassigned()
  @ApiOperation({ summary: 'List authorised tenant workspaces and platform console eligibility' })
  getWorkspaces(@CurrentPrincipal() principal: AuthenticatedPrincipal): WorkspacesResponse {
    const platformEligible =
      principal.identity.accountStatus === 'active' &&
      principal.identity.platformAssignment?.platformRole === 'platform_super_admin';

    return {
      workspaces: principal.workspaces,
      platformConsoleEligible: platformEligible,
    };
  }

  @Get('permissions')
  @AllowUnassigned()
  @ApiOperation({
    summary: 'Evaluate effective RBAC permissions for a tenant and optional company/department',
  })
  @ApiQuery({ name: 'tenantId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'companyId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'departmentId', required: false, format: 'uuid' })
  @ApiOkResponse({ description: 'Effective permissions evaluated for the requested scope.' })
  @ApiUnauthorizedResponse({ description: 'Missing, invalid, or expired bearer JWT.' })
  @ApiForbiddenResponse({ description: 'Caller is not an active member of the requested tenant.' })
  async getPermissions(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Query('tenantId') tenantId?: string,
    @Query('companyId') companyId?: string,
    @Query('departmentId') departmentId?: string,
  ): Promise<PermissionsResponse> {
    const parsed = permissionQuerySchema.parse({ tenantId, companyId, departmentId });
    const targetTenantId = parsed.tenantId ?? principal.activeTenantId;

    if (!targetTenantId) {
      return {
        workspaceType: null,
        tenantId: null,
        permissions: [],
        scopeEvaluatedAt: new Date().toISOString(),
      };
    }

    const membership = principal.workspaces.find((ws) => ws.tenantId === targetTenantId);
    if (!membership) {
      await this.authAudit.recordSecurityEvent({
        tenantId: targetTenantId,
        actorUserId: principal.identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.permissions.cross_tenant_denied',
        targetEntityType: 'tenant',
        targetEntityId: targetTenantId,
        outcome: 'denied',
        correlationId: principal.correlationId,
      });
      throw new ForbiddenException({
        code: 'WORKSPACE_FORBIDDEN',
        message: 'You are not an active member of the requested workspace.',
      });
    }

    const permissions = await this.identityResolution.evaluatePermissions({
      tenantId: targetTenantId,
      userProfileId: principal.identity.userProfileId,
      companyId: parsed.companyId,
      departmentId: parsed.departmentId,
    });

    return {
      workspaceType: 'tenant',
      tenantId: targetTenantId,
      permissions,
      scopeEvaluatedAt: new Date().toISOString(),
    };
  }
}
