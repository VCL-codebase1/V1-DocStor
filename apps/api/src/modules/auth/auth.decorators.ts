import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { ActivePlatformRole, PlatformPermissionCode } from '@v1-docstor/contracts';
import type {
  AuthenticatedPrincipal,
  AuthenticatedRequest,
  RequiredPermissionMetadata,
} from './auth.types.js';

export const IS_PUBLIC_ROUTE_KEY = 'v1_docstor:is_public';
export const REQUIRE_MFA_KEY = 'v1_docstor:require_mfa';
export const REQUIRE_STEP_UP_KEY = 'v1_docstor:require_step_up';
export const REQUIRE_PLATFORM_ADMIN_KEY = 'v1_docstor:require_platform_admin';
export const REQUIRE_PLATFORM_PERMISSIONS_KEY = 'v1_docstor:require_platform_permissions';
export const REQUIRE_PERMISSIONS_KEY = 'v1_docstor:require_permissions';
export const ALLOW_UNASSIGNED_KEY = 'v1_docstor:allow_unassigned';
export const ALLOW_PENDING_ACTIVATION_KEY = 'v1_docstor:allow_pending_activation';
export const ALLOW_UNLINKED_IDENTITY_KEY = 'v1_docstor:allow_unlinked_identity';

/** Marks an endpoint as intentionally public (for example liveness/readiness probes). */
export const Public = () => SetMetadata(IS_PUBLIC_ROUTE_KEY, true);

/** Enforces Supabase MFA assurance level `aal2` on the guarded route. */
export const RequireMfa = () => SetMetadata(REQUIRE_MFA_KEY, true);

/** Enforces fresh AAL2 step-up verification within STEP_UP_MAX_AGE_MINUTES. */
export const RequireStepUp = () => SetMetadata(REQUIRE_STEP_UP_KEY, true);

/**
 * Restricts a route exclusively to active Platform Administrators holding one of
 * the explicitly approved active platform roles (never tenant users).
 */
export const RequirePlatformAdmin = (...roles: ActivePlatformRole[]) =>
  SetMetadata(
    REQUIRE_PLATFORM_ADMIN_KEY,
    roles.length > 0 ? roles : (['platform_super_admin'] as ActivePlatformRole[]),
  );

/**
 * Enforces granular Platform Console permissions mapped to the operator's active
 * platform role (only `platform_super_admin` is active; reserved roles have zero permissions).
 */
export const RequirePlatformPermissions = (...permissions: PlatformPermissionCode[]) =>
  SetMetadata(REQUIRE_PLATFORM_PERMISSIONS_KEY, permissions);

/**
 * Enforces default-deny scoped RBAC permissions inside the caller's authorised
 * tenant membership context.
 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata<string, RequiredPermissionMetadata>(REQUIRE_PERMISSIONS_KEY, {
    permissions,
  });

/**
 * Allows an authenticated, active Docstor profile without requiring an active
 * tenant workspace selection (used for identity discovery and workspace listing).
 */
export const AllowUnassigned = () => SetMetadata(ALLOW_UNASSIGNED_KEY, true);

/** Allows verified Supabase users whose Docstor profile is pending initial activation. */
export const AllowPendingActivation = () => SetMetadata(ALLOW_PENDING_ACTIVATION_KEY, true);

/** Allows verified Supabase invitees before their Docstor profile record is created. */
export const AllowUnlinkedIdentity = () => SetMetadata(ALLOW_UNLINKED_IDENTITY_KEY, true);

/** Injects the verified, identity-resolved principal from request context. */
export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.authPrincipal) {
      throw new Error('Authenticated principal is unavailable outside JwtAuthGuard context');
    }
    return request.authPrincipal;
  },
);
