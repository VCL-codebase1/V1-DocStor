import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Inject,
  NotFoundException,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  acceptInvitationRequestSchema,
  hasPrivilegedTenantAdminPermission,
  workspaceSelectionSchema,
} from '@v1-docstor/contracts';
import { AuthAuditService } from './auth-audit.service.js';
import {
  AllowPendingActivation,
  AllowUnassigned,
  AllowUnlinkedIdentity,
  CurrentPrincipal,
} from './auth.decorators.js';
import type { AuthenticatedPrincipal } from './auth.types.js';
import { IdentityResolutionService } from './identity-resolution.service.js';
import { PrivilegedSessionService } from './privileged-session.service.js';

@ApiTags('Authentication Lifecycle')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(IdentityResolutionService)
    private readonly identityResolution: IdentityResolutionService,
    @Inject(PrivilegedSessionService)
    private readonly privilegedSessions: PrivilegedSessionService,
    @Inject(AuthAuditService)
    private readonly authAudit: AuthAuditService,
  ) {}

  @Post('activate')
  @AllowPendingActivation()
  @AllowUnassigned()
  @ApiOperation({
    summary: 'Activate an invited/pending Docstor user profile after email verification',
  })
  @ApiOkResponse({ description: 'Account activated successfully.' })
  async activateAccount(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = acceptInvitationRequestSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Invalid activation payload.',
      });
    }

    const activated = await this.identityResolution.activateProfile({
      authUserId: principal.claims.sub,
      displayName: parsed.data.displayName,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
    });

    const isActivePlatformSuperAdmin =
      principal.identity.platformAssignment?.status === 'active' &&
      principal.identity.platformAssignment.platformRole === 'platform_super_admin';

    await this.authAudit.recordSecurityEvent({
      actorUserId: activated.id,
      actorType: isActivePlatformSuperAdmin ? 'platform_admin' : 'user',
      eventType: 'auth.profile.activated',
      targetEntityType: 'user_profile',
      targetEntityId: activated.id,
      outcome: 'success',
      correlationId: principal.correlationId,
    });

    return activated;
  }

  @Post('accept-invitation')
  @AllowUnlinkedIdentity()
  @AllowPendingActivation()
  @AllowUnassigned()
  @ApiOperation({
    summary: 'Accept a pending tenant or platform invitation linked to the verified session email',
  })
  async acceptInvitation(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = acceptInvitationRequestSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Invalid invitation acceptance payload.',
      });
    }

    const basePayload = {
      authUserId: principal.claims.sub,
      emailNormalized: principal.claims.email,
      displayName: parsed.data.displayName,
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      invitationId: parsed.data.invitationId,
    };

    const requestedScope = parsed.data.scope ?? 'auto';
    if (requestedScope === 'platform') {
      return this.identityResolution.acceptPlatformInvitation(basePayload);
    }
    if (requestedScope === 'tenant') {
      const tenantResult = await this.identityResolution.acceptInvitation(basePayload);
      return { scope: 'tenant' as const, ...tenantResult };
    }

    try {
      const tenantResult = await this.identityResolution.acceptInvitation(basePayload);
      return { scope: 'tenant' as const, ...tenantResult };
    } catch (error) {
      if (error instanceof NotFoundException) {
        return this.identityResolution.acceptPlatformInvitation(basePayload);
      }
      throw error;
    }
  }

  @Post('workspace')
  @AllowUnassigned()
  @ApiOperation({
    summary: 'Validate and audit switching active workspace or platform console context',
  })
  async selectWorkspace(
    @CurrentPrincipal() principal: AuthenticatedPrincipal,
    @Body() rawBody: unknown,
  ) {
    const parsed = workspaceSelectionSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid workspace selection.',
      });
    }

    if (parsed.data.workspaceType === 'platform') {
      const assignment = principal.identity.platformAssignment;
      if (
        !assignment ||
        assignment.status !== 'active' ||
        assignment.platformRole !== 'platform_super_admin'
      ) {
        await this.authAudit.recordSecurityEvent({
          actorUserId: principal.identity.userProfileId,
          actorType: 'user',
          eventType: 'auth.workspace.platform_denied',
          targetEntityType: 'platform_console',
          targetEntityId: 'platform',
          outcome: 'denied',
          correlationId: principal.correlationId,
        });
        throw new ForbiddenException({
          code: 'WORKSPACE_FORBIDDEN',
          message: 'Active platform administrator authority is required.',
        });
      }

      if (principal.claims.aal !== 'aal2') {
        throw new ForbiddenException({
          code: 'MFA_VERIFICATION_REQUIRED',
          message: 'MFA verification is required before entering the Platform Console.',
        });
      }

      await this.authAudit.recordSecurityEvent({
        actorUserId: principal.identity.userProfileId,
        actorType: 'platform_admin',
        eventType: 'auth.workspace.selected',
        targetEntityType: 'platform_console',
        targetEntityId: 'platform',
        outcome: 'success',
        correlationId: principal.correlationId,
      });

      return { workspaceType: 'platform' as const, tenantId: null };
    }

    const match = principal.workspaces.find((ws) => ws.tenantId === parsed.data.tenantId);
    if (!match) {
      await this.authAudit.recordSecurityEvent({
        tenantId: parsed.data.tenantId ?? null,
        actorUserId: principal.identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.workspace.tenant_denied',
        targetEntityType: 'tenant',
        targetEntityId: parsed.data.tenantId ?? null,
        outcome: 'denied',
        correlationId: principal.correlationId,
      });
      throw new ForbiddenException({
        code: 'WORKSPACE_FORBIDDEN',
        message: 'You are not authorised to switch into the requested tenant workspace.',
      });
    }

    let effectiveMfaRequired = match.mfaRequired;
    if (!effectiveMfaRequired && match.tenantId) {
      const tenantPerms = await this.identityResolution.evaluatePermissions({
        tenantId: match.tenantId,
        userProfileId: principal.identity.userProfileId,
      });
      if (hasPrivilegedTenantAdminPermission(tenantPerms)) {
        effectiveMfaRequired = true;
      }
    }

    if (effectiveMfaRequired && principal.claims.aal !== 'aal2') {
      await this.authAudit.recordSecurityEvent({
        tenantId: match.tenantId,
        actorUserId: principal.identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.workspace.mfa_required_denied',
        targetEntityType: 'tenant',
        targetEntityId: match.tenantId,
        outcome: 'denied',
        correlationId: principal.correlationId,
      });
      throw new ForbiddenException({
        code: 'MFA_VERIFICATION_REQUIRED',
        message: 'Multi-factor authentication verification is required for this tenant workspace.',
      });
    }

    await this.authAudit.recordSecurityEvent({
      tenantId: match.tenantId,
      actorUserId: principal.identity.userProfileId,
      actorType: 'user',
      eventType: 'auth.workspace.selected',
      targetEntityType: 'tenant',
      targetEntityId: match.tenantId,
      outcome: 'success',
      correlationId: principal.correlationId,
    });

    return {
      workspaceType: 'tenant' as const,
      tenantId: match.tenantId,
      tenantName: match.tenantName,
    };
  }

  @Post('logout-audit')
  @AllowPendingActivation()
  @AllowUnassigned()
  @ApiOperation({
    summary: 'Record an explicit sign-out security audit event before session termination',
  })
  async recordLogout(@CurrentPrincipal() principal: AuthenticatedPrincipal) {
    const isActivePlatformSuperAdmin =
      principal.identity.accountStatus === 'active' &&
      principal.identity.platformAssignment?.status === 'active' &&
      principal.identity.platformAssignment.platformRole === 'platform_super_admin';

    if (isActivePlatformSuperAdmin) {
      const authSessionId = principal.claims.sessionId ?? principal.claims.sub;
      const sessionKey = `${principal.identity.userProfileId}:${authSessionId}`;
      await this.privilegedSessions
        .revokeSession({
          actorUserId: principal.identity.userProfileId,
          sessionKey,
          authSessionId,
        })
        .catch(() => undefined);
    }

    await this.authAudit.recordSecurityEvent({
      tenantId: principal.activeTenantId,
      actorUserId: principal.identity.userProfileId || null,
      actorType: isActivePlatformSuperAdmin ? 'platform_admin' : 'user',
      eventType: 'auth.logout.completed',
      targetEntityType: 'session',
      targetEntityId: principal.claims.sessionId ?? principal.identity.userProfileId,
      outcome: 'success',
      correlationId: principal.correlationId,
    });
    return { status: 'recorded' as const };
  }
}
