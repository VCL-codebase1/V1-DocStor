import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  NotFoundException,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  acceptInvitationRequestSchema,
  forgotPasswordSchema,
  hasPrivilegedTenantAdminPermission,
  workspaceSelectionSchema,
} from '@v1-docstor/contracts';
import { randomUUID } from 'node:crypto';
import type { ApiEnv } from '../../config/env.schema.js';
import { renderPasswordRecoveryEmail } from '../email/email-templates.js';
import { EmailService } from '../email/email.service.js';
import { SupabaseAdminService } from '../platform/supabase-admin.service.js';
import { AuthAuditService } from './auth-audit.service.js';
import {
  AllowPendingActivation,
  AllowUnassigned,
  AllowUnlinkedIdentity,
  CurrentPrincipal,
  Public,
} from './auth.decorators.js';
import type { AuthenticatedPrincipal } from './auth.types.js';
import { IdentityResolutionService } from './identity-resolution.service.js';
import { PrivilegedSessionService } from './privileged-session.service.js';

@ApiTags('Authentication Lifecycle')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService<ApiEnv, true>,
    @Inject(IdentityResolutionService)
    private readonly identityResolution: IdentityResolutionService,
    @Inject(PrivilegedSessionService)
    private readonly privilegedSessions: PrivilegedSessionService,
    @Inject(SupabaseAdminService)
    private readonly supabaseAdmin: SupabaseAdminService,
    @Inject(EmailService)
    private readonly emailService: EmailService,
    @Inject(AuthAuditService)
    private readonly authAudit: AuthAuditService,
  ) {}

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Request a branded password recovery email (non-enumerating, rate-limited, Resend-delivered)',
  })
  @ApiOkResponse({
    description:
      'Request accepted. If an active confirmed account matches, a branded recovery link was sent.',
  })
  @ApiBadRequestResponse({ description: 'Invalid email address format.' })
  @ApiTooManyRequestsResponse({ description: 'Too many recovery requests from this client.' })
  @ApiServiceUnavailableResponse({ description: 'Recovery or email delivery service unavailable.' })
  async forgotPassword(
    @Body() rawBody: unknown,
    @Headers('x-correlation-id') rawCorrelationId?: string,
  ): Promise<{ status: 'accepted' }> {
    const parsed = forgotPasswordSchema.safeParse(rawBody ?? {});
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Enter a valid work email address.',
      });
    }

    if (!this.supabaseAdmin.isConfigured() || !this.emailService.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'RECOVERY_UNAVAILABLE',
        message:
          'Password recovery email service is currently unavailable. Contact your administrator.',
      });
    }

    const correlationId = rawCorrelationId?.trim() || randomUUID();
    const email = parsed.data.email;

    const authUser = await this.supabaseAdmin.findUserByEmail(email);
    if (!authUser || !authUser.isConfirmed) {
      await this.authAudit
        .recordSecurityEvent({
          actorUserId: null,
          actorType: 'system',
          eventType: 'auth.password_recovery.ignored',
          targetEntityType: 'password_recovery',
          targetEntityId: null,
          outcome: 'denied',
          correlationId,
          metadata: { reason: authUser ? 'unconfirmed_account' : 'unknown_email' },
        })
        .catch(() => undefined);
      return { status: 'accepted' };
    }

    const identity = await this.identityResolution.findIdentityByAuthUserId(authUser.id);
    if (!identity || identity.accountStatus !== 'active') {
      await this.authAudit
        .recordSecurityEvent({
          actorUserId: identity?.userProfileId ?? null,
          actorType: 'system',
          eventType: 'auth.password_recovery.ignored',
          targetEntityType: 'user_profile',
          targetEntityId: identity?.userProfileId ?? authUser.id,
          outcome: 'denied',
          correlationId,
          metadata: { reason: identity ? identity.accountStatus : 'identity_unlinked' },
        })
        .catch(() => undefined);
      return { status: 'accepted' };
    }

    const appBaseUrl = this.configService.get('APP_BASE_URL', { infer: true }).replace(/\/$/, '');
    const redirectTo = `${appBaseUrl}/reset-password`;
    const linkResult = await this.supabaseAdmin.generateRecoveryLink({
      email,
      redirectTo,
    });

    const actionUrl = linkResult.hashedToken
      ? `${appBaseUrl}/reset-password?token_hash=${encodeURIComponent(linkResult.hashedToken)}&type=recovery`
      : linkResult.actionLink;

    if (!actionUrl) {
      await this.authAudit
        .recordSecurityEvent({
          actorUserId: identity.userProfileId,
          actorType: 'system',
          eventType: 'auth.password_recovery.link_failed',
          targetEntityType: 'user_profile',
          targetEntityId: identity.userProfileId,
          outcome: 'failure',
          correlationId,
        })
        .catch(() => undefined);
      throw new ServiceUnavailableException({
        code: 'RECOVERY_UNAVAILABLE',
        message: 'Unable to prepare password recovery link right now. Please try again shortly.',
      });
    }

    const template = renderPasswordRecoveryEmail({
      actionUrl,
      expiresMinutes: 60,
    });
    const sendResult = await this.emailService.sendEmail({
      to: email,
      channel: 'security',
      template,
    });

    if (sendResult.status !== 'sent') {
      await this.authAudit
        .recordSecurityEvent({
          actorUserId: identity.userProfileId,
          actorType: 'system',
          eventType: 'auth.password_recovery.delivery_failed',
          targetEntityType: 'user_profile',
          targetEntityId: identity.userProfileId,
          outcome: 'failure',
          correlationId,
          metadata: {
            delivery_status: sendResult.status,
            error: sendResult.error,
          },
        })
        .catch(() => undefined);
      throw new ServiceUnavailableException({
        code: 'EMAIL_DELIVERY_FAILED',
        message: 'Unable to send recovery email right now. Please try again shortly.',
      });
    }

    await this.authAudit
      .recordSecurityEvent({
        actorUserId: identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.password_recovery.sent',
        targetEntityType: 'user_profile',
        targetEntityId: identity.userProfileId,
        outcome: 'success',
        correlationId,
        metadata: {
          provider_message_id: sendResult.providerRef,
        },
      })
      .catch(() => undefined);

    return { status: 'accepted' };
  }

  @Post('activate')
  @AllowPendingActivation()
  @AllowUnassigned()
  @ApiOperation({
    summary: 'Activate an invited/pending Docstor user profile after email verification',
  })
  @ApiCreatedResponse({ description: 'Account activated successfully.' })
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

    if (principal.identity.accountStatus === 'active' && principal.identity.userProfileId) {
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
