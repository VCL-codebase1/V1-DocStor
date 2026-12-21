import {
  BadRequestException,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import {
  type ActivePlatformRole,
  hasPrivilegedTenantAdminPermission,
  type PlatformPermissionCode,
  resolvePlatformPermissions,
} from '@v1-docstor/contracts';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { ApiEnv } from '../../config/env.schema.js';
import { AuthAuditService } from './auth-audit.service.js';
import {
  ALLOW_PENDING_ACTIVATION_KEY,
  ALLOW_UNASSIGNED_KEY,
  ALLOW_UNLINKED_IDENTITY_KEY,
  IS_PUBLIC_ROUTE_KEY,
  REQUIRE_MFA_KEY,
  REQUIRE_PERMISSIONS_KEY,
  REQUIRE_PLATFORM_ADMIN_KEY,
  REQUIRE_PLATFORM_PERMISSIONS_KEY,
  REQUIRE_STEP_UP_KEY,
} from './auth.decorators.js';
import type {
  AuthenticatedPrincipal,
  AuthenticatedRequest,
  RequiredPermissionMetadata,
} from './auth.types.js';
import { IdentityResolutionService } from './identity-resolution.service.js';
import { PrivilegedSessionService } from './privileged-session.service.js';
import { SupabaseJwtVerifierService } from './supabase-jwt-verifier.service.js';

const uuidSchema = z.string().uuid();

function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader) {
    return null;
  }
  const [scheme, token] = authorizationHeader.split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !token) {
    return null;
  }
  return token;
}

function readSingleHeader(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0]?.trim();
  }
  return value?.trim();
}

function readOptionalUuid(raw: unknown, fieldName: string): string | undefined {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return undefined;
  }
  const parsed = uuidSchema.safeParse(raw.trim());
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'INVALID_SCOPE_IDENTIFIER',
      message: `Invalid UUID format supplied for ${fieldName}.`,
    });
  }
  return parsed.data;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    @Inject(Reflector)
    private readonly reflector: Reflector,
    @Inject(SupabaseJwtVerifierService)
    private readonly jwtVerifier: SupabaseJwtVerifierService,
    @Inject(IdentityResolutionService)
    private readonly identityResolution: IdentityResolutionService,
    @Inject(PrivilegedSessionService)
    private readonly privilegedSessions: PrivilegedSessionService,
    @Inject(AuthAuditService)
    private readonly authAudit: AuthAuditService,
    @Optional()
    @Inject(ConfigService)
    private readonly configService?: ConfigService<ApiEnv, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_ROUTE_KEY, targets);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const correlationId = readSingleHeader(request.headers['x-correlation-id']) ?? randomUUID();

    const token = extractBearerToken(readSingleHeader(request.headers.authorization));
    if (!token) {
      throw new UnauthorizedException({
        code: 'SESSION_EXPIRED',
        message: 'Authentication is required to access this resource.',
      });
    }

    const claims = await this.jwtVerifier.verifyAccessToken(token);

    const allowUnlinked = Boolean(
      this.reflector.getAllAndOverride<boolean>(ALLOW_UNLINKED_IDENTITY_KEY, targets),
    );
    const allowPendingActivation = Boolean(
      this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_ACTIVATION_KEY, targets),
    );
    const allowUnassigned = Boolean(
      this.reflector.getAllAndOverride<boolean>(ALLOW_UNASSIGNED_KEY, targets),
    );
    const requireMfa = Boolean(this.reflector.getAllAndOverride<boolean>(REQUIRE_MFA_KEY, targets));
    const requireStepUp = Boolean(
      this.reflector.getAllAndOverride<boolean>(REQUIRE_STEP_UP_KEY, targets),
    );
    const requiredPlatformRoles = this.reflector.getAllAndOverride<
      ActivePlatformRole[] | undefined
    >(REQUIRE_PLATFORM_ADMIN_KEY, targets);
    const requiredPlatformPermissions =
      this.reflector.getAllAndOverride<PlatformPermissionCode[] | undefined>(
        REQUIRE_PLATFORM_PERMISSIONS_KEY,
        targets,
      ) ?? [];
    const requiredPermissionsMeta = this.reflector.getAllAndOverride<
      RequiredPermissionMetadata | undefined
    >(REQUIRE_PERMISSIONS_KEY, targets);

    // Only workspace selection and identity endpoints need the full sidebar payload.
    const needsSummaries = allowUnassigned || allowPendingActivation || allowUnlinked;
    const { identity, workspaceIds } =
      needsSummaries || requiredPlatformRoles?.length || requiredPlatformPermissions.length
        ? {
            identity: await this.identityResolution.findIdentityByAuthUserId(claims.sub),
            workspaceIds: undefined,
          }
        : await this.identityResolution.lookupRequest(claims.sub);

    if (!identity) {
      if (allowUnlinked) {
        const unlinkedPrincipal: AuthenticatedPrincipal = {
          claims,
          identity: {
            userProfileId: '',
            authUserId: claims.sub,
            displayName: claims.email.split('@')[0] ?? 'User',
            firstName: null,
            lastName: null,
            accountStatus: 'pending_activation',
            lastLoginAt: null,
            platformAssignment: null,
          },
          workspaces: [],
          activeTenantId: null,
          activePlatformRole: null,
          effectivePermissions: [],
          correlationId,
        };
        request.authPrincipal = unlinkedPrincipal;
        return true;
      }

      await this.authAudit.recordSecurityEvent({
        actorUserId: null,
        actorType: 'system',
        eventType: 'auth.identity.unlinked',
        targetEntityType: 'auth_user',
        targetEntityId: claims.sub,
        outcome: 'denied',
        correlationId,
        metadata: { path: request.path },
      });
      throw new ForbiddenException({
        code: 'IDENTITY_UNLINKED',
        message: 'Your account is not linked to an authorised Docstor identity.',
      });
    }

    if (identity.accountStatus === 'suspended') {
      await this.authAudit.recordSecurityEvent({
        actorUserId: identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.account.suspended_blocked',
        targetEntityType: 'user_profile',
        targetEntityId: identity.userProfileId,
        outcome: 'denied',
        correlationId,
      });
      throw new ForbiddenException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Your account has been suspended. Contact your administrator.',
      });
    }

    if (identity.accountStatus === 'deactivated') {
      await this.authAudit.recordSecurityEvent({
        actorUserId: identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.account.deactivated_blocked',
        targetEntityType: 'user_profile',
        targetEntityId: identity.userProfileId,
        outcome: 'denied',
        correlationId,
      });
      throw new ForbiddenException({
        code: 'ACCOUNT_DEACTIVATED',
        message: 'Your account has been deactivated.',
      });
    }

    if (
      identity.accountStatus === 'pending_activation' &&
      !allowPendingActivation &&
      !allowUnlinked
    ) {
      throw new ForbiddenException({
        code: 'ACCOUNT_PENDING_ACTIVATION',
        message: 'Complete account activation before accessing workspaces.',
      });
    }

    if ((requireMfa || requireStepUp) && claims.aal !== 'aal2') {
      const isActiveSuperAdmin =
        identity.accountStatus === 'active' &&
        identity.platformAssignment?.status === 'active' &&
        identity.platformAssignment.platformRole === 'platform_super_admin';

      await this.authAudit.recordSecurityEvent({
        actorUserId: identity.userProfileId,
        actorType: isActiveSuperAdmin ? 'platform_admin' : 'user',
        eventType: 'auth.mfa.required_denied',
        targetEntityType: 'route',
        targetEntityId: request.path,
        outcome: 'denied',
        correlationId,
        metadata: { aal: claims.aal },
      });
      throw new ForbiddenException({
        code: 'MFA_VERIFICATION_REQUIRED',
        message: 'Multi-factor authentication verification is required for this resource.',
      });
    }

    const effectivePlatformRoles =
      requiredPlatformRoles && requiredPlatformRoles.length > 0
        ? requiredPlatformRoles
        : requiredPlatformPermissions.length > 0
          ? (['platform_super_admin'] as ActivePlatformRole[])
          : undefined;

    if (effectivePlatformRoles && effectivePlatformRoles.length > 0) {
      if (identity.accountStatus !== 'active') {
        throw new ForbiddenException({
          code: 'ACCOUNT_PENDING_ACTIVATION',
          message: 'Platform operator account must be activated first.',
        });
      }

      const assignment = identity.platformAssignment;
      const isApprovedActivePlatformRole =
        assignment !== null &&
        assignment.status === 'active' &&
        (effectivePlatformRoles as string[]).includes(assignment.platformRole);

      if (!isApprovedActivePlatformRole) {
        await this.authAudit.recordSecurityEvent({
          actorUserId: identity.userProfileId,
          actorType: 'user',
          eventType: 'platform.console.access_denied',
          targetEntityType: 'platform_console',
          targetEntityId: request.path,
          outcome: 'denied',
          correlationId,
          metadata: { assigned_role: assignment?.platformRole ?? null },
        });
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSION',
          message: 'Platform administration privileges are required to access this console.',
        });
      }

      const nowMs = Date.now();
      const nowSec = Math.floor(nowMs / 1000);
      const maxSessionHours =
        this.configService?.get('PRIVILEGED_SESSION_MAX_HOURS', { infer: true }) ?? 12;
      const idleMinutes =
        this.configService?.get('PRIVILEGED_SESSION_IDLE_MINUTES', { infer: true }) ?? 30;
      const stepUpMaxAgeMinutes =
        this.configService?.get('STEP_UP_MAX_AGE_MINUTES', { infer: true }) ?? 15;

      const authSessionId = claims.sessionId ?? claims.sub;
      const sessionKey = `${identity.userProfileId}:${authSessionId}`;
      const preCheckTimestamps = [claims.sessionStartedAt, claims.issuedAt].filter(
        (ts): ts is number => ts !== null,
      );
      const preCheckOriginSec =
        preCheckTimestamps.length > 0 ? Math.min(...preCheckTimestamps) : null;
      const claimOriginAt = preCheckOriginSec !== null ? new Date(preCheckOriginSec * 1000) : null;

      const sessionDecision = await this.privilegedSessions.touchSession({
        actorUserId: identity.userProfileId,
        sessionKey,
        authSessionId,
        idleMinutes,
        maxSessionHours,
        claimOriginAt,
      });

      if (!sessionDecision.allowed) {
        if (sessionDecision.denialReason === 'idle_expired') {
          await this.authAudit.recordSecurityEvent({
            actorUserId: identity.userProfileId,
            actorType: 'platform_admin',
            eventType: 'platform.session.idle_expired',
            targetEntityType: 'session',
            targetEntityId: authSessionId,
            outcome: 'denied',
            correlationId,
            metadata: { idle_minutes: idleMinutes },
          });
          throw new UnauthorizedException({
            code: 'SESSION_IDLE_EXPIRED',
            message: 'Your privileged session expired due to inactivity. Please sign in again.',
          });
        }

        await this.authAudit.recordSecurityEvent({
          actorUserId: identity.userProfileId,
          actorType: 'platform_admin',
          eventType:
            sessionDecision.denialReason === 'revoked'
              ? 'platform.session.revoked_denied'
              : 'platform.session.max_age_expired',
          targetEntityType: 'session',
          targetEntityId: authSessionId,
          outcome: 'denied',
          correlationId,
          metadata:
            sessionDecision.denialReason === 'revoked'
              ? { reason: 'revoked' }
              : { max_hours: maxSessionHours },
        });
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message:
            sessionDecision.denialReason === 'revoked'
              ? 'This privileged session has been ended. Please sign in again.'
              : 'Privileged session maximum lifetime exceeded. Please sign in again.',
        });
      }

      const grantedPlatformPermissions = resolvePlatformPermissions(assignment.platformRole);
      if (requiredPlatformPermissions.length > 0) {
        const missing = requiredPlatformPermissions.filter(
          (perm) => !grantedPlatformPermissions.includes(perm),
        );
        if (missing.length > 0) {
          await this.authAudit.recordSecurityEvent({
            actorUserId: identity.userProfileId,
            actorType: 'platform_admin',
            eventType: 'platform.permission.denied',
            targetEntityType: 'platform_console',
            targetEntityId: request.path,
            outcome: 'denied',
            correlationId,
            metadata: {
              missing_permissions: missing,
              assigned_role: assignment.platformRole,
            },
          });
          throw new ForbiddenException({
            code: 'INSUFFICIENT_PERMISSION',
            message: 'You do not hold the required platform permission for this operation.',
          });
        }
      }

      if (requireStepUp) {
        const mfaVerifiedAt = claims.mfaVerifiedAt;
        if (mfaVerifiedAt === null || nowSec - mfaVerifiedAt > stepUpMaxAgeMinutes * 60) {
          await this.authAudit.recordSecurityEvent({
            actorUserId: identity.userProfileId,
            actorType: 'platform_admin',
            eventType: 'platform.step_up.required_denied',
            targetEntityType: 'route',
            targetEntityId: request.path,
            outcome: 'denied',
            correlationId,
            metadata: {
              mfa_verified_at: mfaVerifiedAt,
              max_age_minutes: stepUpMaxAgeMinutes,
            },
          });
          throw new ForbiddenException({
            code: 'STEP_UP_MFA_REQUIRED',
            message:
              'Fresh multi-factor authentication is required within the verification window for this sensitive action.',
          });
        }
      }

      request.authPrincipal = {
        claims,
        identity,
        workspaces: [],
        activeTenantId: null,
        activePlatformRole: assignment.platformRole,
        effectivePermissions: grantedPlatformPermissions,
        correlationId,
      };
      return true;
    }

    const permissionsByTenant = new Map<string, string[]>();
    const workspaces =
      identity.accountStatus === 'active' && workspaceIds === undefined
        ? await this.identityResolution.listWorkspacesForUser(
            identity.userProfileId,
            permissionsByTenant,
          )
        : [];

    if (needsSummaries) {
      request.authPrincipal = {
        claims,
        identity,
        workspaces,
        permissionsByTenant,
        activeTenantId: workspaces.length === 1 ? (workspaces[0]?.tenantId ?? null) : null,
        activePlatformRole: null,
        effectivePermissions: [],
        correlationId,
      };
      return true;
    }

    // Reject calls explicitly trying to use Platform Admin scope on tenant routes.
    const workspaceScopeHeader = readSingleHeader(request.headers['x-workspace-scope']);
    if (workspaceScopeHeader === 'platform') {
      await this.authAudit.recordSecurityEvent({
        actorUserId: identity.userProfileId,
        actorType: 'platform_admin',
        eventType: 'platform.tenant_boundary_violation_blocked',
        targetEntityType: 'route',
        targetEntityId: request.path,
        outcome: 'denied',
        correlationId,
      });
      throw new ForbiddenException({
        code: 'WORKSPACE_FORBIDDEN',
        message: 'Platform Console authority cannot access tenant workspace endpoints directly.',
      });
    }

    const requestedTenantId =
      readOptionalUuid(readSingleHeader(request.headers['x-tenant-id']), 'x-tenant-id') ??
      readOptionalUuid(request.query?.tenantId, 'tenantId');

    const allowedIds = workspaceIds ?? workspaces.map((ws) => ws.tenantId);
    const tenantId = requestedTenantId
      ? allowedIds.includes(requestedTenantId)
        ? requestedTenantId
        : undefined
      : allowedIds.length === 1
        ? allowedIds[0]
        : undefined;
    if (!tenantId) {
      await this.authAudit.recordSecurityEvent({
        tenantId: requestedTenantId ?? null,
        actorUserId: identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.tenant_scope.denied',
        targetEntityType: 'tenant',
        targetEntityId: requestedTenantId ?? 'none',
        outcome: 'denied',
        correlationId,
      });
      throw new ForbiddenException({
        code: allowedIds.length === 0 ? 'NO_ACTIVE_ASSIGNMENT' : 'WORKSPACE_FORBIDDEN',
        message:
          allowedIds.length === 0
            ? 'No active tenant workspace assignment exists for your account.'
            : 'Select an authorised workspace tenant to access this resource.',
      });
    }

    const companyId =
      readOptionalUuid(readSingleHeader(request.headers['x-company-id']), 'x-company-id') ??
      readOptionalUuid(request.query?.companyId, 'companyId');
    const departmentId =
      readOptionalUuid(readSingleHeader(request.headers['x-department-id']), 'x-department-id') ??
      readOptionalUuid(request.query?.departmentId, 'departmentId');

    const { mfaRequired, effectivePermissions } =
      await this.identityResolution.resolveTenantRequest(
        { tenantId, userProfileId: identity.userProfileId, companyId, departmentId },
        workspaces,
      );
    if (mfaRequired && claims.aal !== 'aal2') {
      await this.authAudit.recordSecurityEvent({
        tenantId,
        actorUserId: identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.tenant_mfa.required_denied',
        targetEntityType: 'tenant',
        targetEntityId: tenantId,
        outcome: 'denied',
        correlationId,
        metadata: { aal: claims.aal, path: request.path },
      });
      throw new ForbiddenException({
        code: 'MFA_VERIFICATION_REQUIRED',
        message: 'Multi-factor authentication is required to access this workspace.',
      });
    }

    if (hasPrivilegedTenantAdminPermission(effectivePermissions) && claims.aal !== 'aal2') {
      await this.authAudit.recordSecurityEvent({
        tenantId,
        actorUserId: identity.userProfileId,
        actorType: 'user',
        eventType: 'auth.tenant_admin_mfa.required_denied',
        targetEntityType: 'tenant',
        targetEntityId: tenantId,
        outcome: 'denied',
        correlationId,
        metadata: {
          aal: claims.aal,
          path: request.path,
          reason: 'privileged_tenant_admin_permission',
        },
      });
      throw new ForbiddenException({
        code: 'MFA_VERIFICATION_REQUIRED',
        message: 'Multi-factor authentication is required for privileged workspace administrators.',
      });
    }

    if (hasPrivilegedTenantAdminPermission(effectivePermissions)) {
      const nowSec = Math.floor(Date.now() / 1000);
      const maxSessionHours =
        this.configService?.get('PRIVILEGED_SESSION_MAX_HOURS', { infer: true }) ?? 12;
      const idleMinutes =
        this.configService?.get('PRIVILEGED_SESSION_IDLE_MINUTES', { infer: true }) ?? 30;
      const stepUpMaxAgeMinutes =
        this.configService?.get('STEP_UP_MAX_AGE_MINUTES', { infer: true }) ?? 15;

      const authSessionId = claims.sessionId ?? claims.sub;
      const sessionKey = `${identity.userProfileId}:${authSessionId}`;
      const originCandidates = [claims.sessionStartedAt, claims.issuedAt].filter(
        (ts): ts is number => ts !== null,
      );
      const claimOriginAt =
        originCandidates.length > 0 ? new Date(Math.min(...originCandidates) * 1000) : null;

      const sessionDecision = await this.privilegedSessions.touchSession({
        actorUserId: identity.userProfileId,
        sessionKey,
        authSessionId,
        idleMinutes,
        maxSessionHours,
        claimOriginAt,
      });

      if (!sessionDecision.allowed) {
        if (sessionDecision.denialReason === 'idle_expired') {
          await this.authAudit.recordSecurityEvent({
            tenantId,
            actorUserId: identity.userProfileId,
            actorType: 'user',
            eventType: 'tenant.session.idle_expired',
            targetEntityType: 'session',
            targetEntityId: authSessionId,
            outcome: 'denied',
            correlationId,
            metadata: { idle_minutes: idleMinutes },
          });
          throw new UnauthorizedException({
            code: 'SESSION_IDLE_EXPIRED',
            message: 'Your privileged session expired due to inactivity. Please sign in again.',
          });
        }

        await this.authAudit.recordSecurityEvent({
          tenantId,
          actorUserId: identity.userProfileId,
          actorType: 'user',
          eventType:
            sessionDecision.denialReason === 'revoked'
              ? 'tenant.session.revoked_denied'
              : 'tenant.session.max_age_expired',
          targetEntityType: 'session',
          targetEntityId: authSessionId,
          outcome: 'denied',
          correlationId,
          metadata:
            sessionDecision.denialReason === 'revoked'
              ? { reason: 'revoked' }
              : { max_hours: maxSessionHours },
        });
        throw new UnauthorizedException({
          code: 'SESSION_EXPIRED',
          message:
            sessionDecision.denialReason === 'revoked'
              ? 'This privileged session has been ended. Please sign in again.'
              : 'Privileged session maximum lifetime exceeded. Please sign in again.',
        });
      }

      if (requireStepUp) {
        const mfaVerifiedAt = claims.mfaVerifiedAt;
        if (mfaVerifiedAt === null || nowSec - mfaVerifiedAt > stepUpMaxAgeMinutes * 60) {
          await this.authAudit.recordSecurityEvent({
            tenantId,
            actorUserId: identity.userProfileId,
            actorType: 'user',
            eventType: 'tenant.step_up.required_denied',
            targetEntityType: 'route',
            targetEntityId: request.path,
            outcome: 'denied',
            correlationId,
            metadata: {
              mfa_verified_at: mfaVerifiedAt,
              max_age_minutes: stepUpMaxAgeMinutes,
            },
          });
          throw new ForbiddenException({
            code: 'STEP_UP_MFA_REQUIRED',
            message:
              'Fresh multi-factor authentication is required within the verification window for this sensitive action.',
          });
        }
      }
    } else if (requireStepUp) {
      const nowSec = Math.floor(Date.now() / 1000);
      const stepUpMaxAgeMinutes =
        this.configService?.get('STEP_UP_MAX_AGE_MINUTES', { infer: true }) ?? 15;
      if (
        claims.aal !== 'aal2' ||
        claims.mfaVerifiedAt === null ||
        nowSec - claims.mfaVerifiedAt > stepUpMaxAgeMinutes * 60
      ) {
        throw new ForbiddenException({
          code: 'STEP_UP_MFA_REQUIRED',
          message:
            'Fresh multi-factor authentication is required within the verification window for this sensitive action.',
        });
      }
    }

    const requiredPermissions = requiredPermissionsMeta?.permissions ?? [];
    if (requiredPermissions.length > 0) {
      const missing = requiredPermissions.filter((perm) => !effectivePermissions.includes(perm));
      if (missing.length > 0) {
        await this.authAudit.recordSecurityEvent({
          tenantId,
          actorUserId: identity.userProfileId,
          actorType: 'user',
          eventType: 'auth.permission.denied',
          targetEntityType: 'route',
          targetEntityId: request.path,
          outcome: 'denied',
          correlationId,
          metadata: {
            missing_permissions: missing,
            company_id: companyId ?? null,
            department_id: departmentId ?? null,
          },
        });
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSION',
          message: 'You do not hold the required permissions in this organisational scope.',
        });
      }
    }

    request.authPrincipal = {
      claims,
      identity,
      workspaces,
      activeTenantId: tenantId,
      activePlatformRole: null,
      effectivePermissions,
      correlationId,
    };

    return true;
  }
}
