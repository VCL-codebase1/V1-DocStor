import type {
  AccountStatus,
  MfaAssuranceLevel,
  PlatformAssignmentSummary,
  PlatformRole,
  WorkspaceSummary,
} from '@v1-docstor/contracts';
import type { Request } from 'express';

export interface VerifiedJwtClaims {
  sub: string;
  email: string;
  issuer: string;
  audience: string | string[];
  sessionId: string | null;
  aal: MfaAssuranceLevel;
  sessionStartedAt: number | null;
  issuedAt: number | null;
  mfaVerifiedAt: number | null;
  expiresAt: number;
}

export interface ResolvedIdentityRecord {
  userProfileId: string;
  authUserId: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  accountStatus: AccountStatus;
  lastLoginAt: Date | null;
  platformAssignment: PlatformAssignmentSummary | null;
}

export interface AuthenticatedPrincipal {
  claims: VerifiedJwtClaims;
  identity: ResolvedIdentityRecord;
  workspaces: WorkspaceSummary[];
  /** Request-local grants for the unfiltered /me response only. */
  permissionsByTenant?: ReadonlyMap<string, string[]>;
  activeTenantId: string | null;
  activePlatformRole: PlatformRole | null;
  effectivePermissions: string[];
  correlationId: string;
}

export interface AuthenticatedRequest extends Request {
  authPrincipal?: AuthenticatedPrincipal;
}

export interface RequiredPermissionMetadata {
  permissions: string[];
  companyScoped?: boolean;
  departmentScoped?: boolean;
}
