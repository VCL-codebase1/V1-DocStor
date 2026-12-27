import { z } from 'zod';

export const ACCOUNT_STATUSES = [
  'pending_activation',
  'active',
  'suspended',
  'deactivated',
] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export const PLATFORM_ROLES = [
  'platform_super_admin',
  'platform_support_admin',
  'platform_security_auditor',
] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number];

export const ACTIVE_PLATFORM_ROLES = ['platform_super_admin'] as const;
export type ActivePlatformRole = (typeof ACTIVE_PLATFORM_ROLES)[number];

/**
 * Tenant-level administrative permissions that always mandate MFA (AAL2),
 * even when tenant-wide `mfa_required` is configured as optional.
 * Permission-based — never evaluated via role names.
 */
export const PRIVILEGED_TENANT_ADMIN_PERMISSIONS = [
  'tenant:configure',
  'organisation:manage',
  'company:create',
  'company:update',
  'company:manage_lifecycle',
  'department:create',
  'department:update',
  'department:manage_lifecycle',
  'branch:create',
  'branch:update',
  'branch:manage_lifecycle',
  'membership:invite',
  'membership:manage',
  'membership:suspend',
  'membership:assign_scope',
  'invitation:manage',
  'rbac:manage',
  'rbac:role_create',
  'rbac:role_update',
  'rbac:role_assign',
  'rbac:delegate',
  'record:manage',
  'audit:read',
  'library:create',
  'library:update',
  'library:archive',
  'folder:archive',
  'document_category:manage',
  'document_numbering:manage',
  'document:access_grant',
  'document:access_revoke',
  'document:classification_manage',
  'document:clearance_manage',
  'document:archive',
  'document:audit_read',
] as const;

export function hasPrivilegedTenantAdminPermission(permissions: readonly string[]): boolean {
  return PRIVILEGED_TENANT_ADMIN_PERMISSIONS.some((perm) => permissions.includes(perm));
}

export const MEMBERSHIP_STATUSES = ['invited', 'active', 'suspended', 'revoked'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const WORKSPACE_SCOPES = ['platform', 'tenant'] as const;
export type WorkspaceScopeType = (typeof WORKSPACE_SCOPES)[number];

export const MFA_ASSURANCE_LEVELS = ['aal1', 'aal2'] as const;
export type MfaAssuranceLevel = (typeof MFA_ASSURANCE_LEVELS)[number];

export const AUTH_ERROR_CODES = [
  'INVALID_CREDENTIALS',
  'EMAIL_NOT_VERIFIED',
  'MFA_ENROLMENT_REQUIRED',
  'MFA_VERIFICATION_REQUIRED',
  'MFA_CHALLENGE_FAILED',
  'STEP_UP_MFA_REQUIRED',
  'SESSION_IDLE_EXPIRED',
  'ACCOUNT_SUSPENDED',
  'ACCOUNT_DEACTIVATED',
  'TENANT_SUSPENDED',
  'LAST_PLATFORM_ADMIN_PROTECTED',
  'LAST_TENANT_ADMIN_PROTECTED',
  'DELEGATION_CEILING_EXCEEDED',
  'SELF_ELEVATION_DENIED',
  'SYSTEM_ROLE_PROTECTED',
  'HIERARCHY_CYCLE_DETECTED',
  'SCOPE_FORBIDDEN',
  'IDENTITY_UNLINKED',
  'NO_ACTIVE_ASSIGNMENT',
  'INVITATION_EXPIRED',
  'INVITATION_REVOKED',
  'INVITATION_INVALID',
  'WORKSPACE_FORBIDDEN',
  'INSUFFICIENT_PERMISSION',
  'SESSION_EXPIRED',
  'RATE_LIMITED',
  'STORAGE_QUOTA_EXCEEDED',
  'CLEARANCE_INSUFFICIENT',
  'FILE_QUARANTINED',
  'FILE_NOT_AVAILABLE',
  'UPLOAD_SESSION_EXPIRED',
  'UPLOAD_SESSION_INVALID',
  'INVALID_FILE_TYPE',
  'FILE_TOO_LARGE',
  'OBJECT_KEY_MISMATCH',
  'INVALID_LIFECYCLE_TRANSITION',
  'SCANNER_UNAVAILABLE',
] as const;
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[number];

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export const passwordPolicySchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`)
  .max(PASSWORD_MAX_LENGTH, `Password must not exceed ${PASSWORD_MAX_LENGTH} characters`)
  .refine((val) => /[A-Z]/.test(val), 'Password must include at least one uppercase letter')
  .refine((val) => /[a-z]/.test(val), 'Password must include at least one lowercase letter')
  .refine((val) => /[0-9]/.test(val), 'Password must include at least one digit')
  .refine(
    (val) => /[^A-Za-z0-9]/.test(val),
    'Password must include at least one special character',
  );

export interface PasswordRuleCheck {
  id: 'length' | 'uppercase' | 'lowercase' | 'digit' | 'special';
  label: string;
  passed: boolean;
}

export function evaluatePasswordRules(password: string): PasswordRuleCheck[] {
  return [
    {
      id: 'length',
      label: `At least ${PASSWORD_MIN_LENGTH} characters`,
      passed: password.length >= PASSWORD_MIN_LENGTH && password.length <= PASSWORD_MAX_LENGTH,
    },
    {
      id: 'uppercase',
      label: 'One uppercase letter (A-Z)',
      passed: /[A-Z]/.test(password),
    },
    {
      id: 'lowercase',
      label: 'One lowercase letter (a-z)',
      passed: /[a-z]/.test(password),
    },
    {
      id: 'digit',
      label: 'One number (0-9)',
      passed: /[0-9]/.test(password),
    },
    {
      id: 'special',
      label: 'One special character (!@#$%^&*...)',
      passed: /[^A-Za-z0-9]/.test(password),
    },
  ];
}

function hasUnsafeControlOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code < 32 || code === 127 || code === 92) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and normalises relative redirect targets to block open redirects,
 * protocol-relative paths, CRLF/control character injection, and backslash tricks.
 */
export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!rawPath) {
    return fallback;
  }

  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 512) {
    return fallback;
  }

  // Reject ASCII control characters or backslashes before or after decoding.
  if (hasUnsafeControlOrBackslash(trimmed)) {
    return fallback;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return fallback;
  }

  if (hasUnsafeControlOrBackslash(decoded)) {
    return fallback;
  }

  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    !decoded.startsWith('/') ||
    decoded.startsWith('//')
  ) {
    return fallback;
  }

  // Reject scheme-like segments such as /https:evil.com
  const pathWithoutQuery = (trimmed.split(/[?#]/)[0] ?? '').toLowerCase();
  if (pathWithoutQuery.includes(':') || /^\/+[a-z0-9+.-]+:/i.test(decoded)) {
    return fallback;
  }

  return trimmed;
}

export const emailSchema = z
  .string()
  .trim()
  .min(3)
  .max(254)
  .email('Enter a valid work email address')
  .transform((value) => value.toLowerCase());

export const invitationEmailLookupSchema = z.object({ email: emailSchema }).strict();

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(PASSWORD_MAX_LENGTH),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    password: passwordPolicySchema,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const acceptInvitationRequestSchema = z.object({
  invitationId: z.string().uuid().optional(),
  scope: z.enum(['auto', 'tenant', 'platform']).default('auto').optional(),
  displayName: z.string().trim().min(2).max(120).optional(),
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
});

export const workspaceSelectionSchema = z
  .object({
    workspaceType: z.enum(WORKSPACE_SCOPES),
    tenantId: z.string().uuid().optional(),
  })
  .refine(
    (value) => (value.workspaceType === 'tenant' ? Boolean(value.tenantId) : !value.tenantId),
    {
      message: 'Tenant workspace selection requires tenantId; platform scope must omit tenantId',
    },
  );

export const roleAssignmentSummarySchema = z.object({
  assignmentId: z.string().uuid(),
  scopeLevel: z.enum(['tenant', 'company', 'department']),
  companyId: z.string().uuid().nullable(),
  companyName: z.string().nullable(),
  departmentId: z.string().uuid().nullable(),
  departmentName: z.string().nullable(),
  roleCode: z.string(),
  roleName: z.string(),
});
export type RoleAssignmentSummary = z.infer<typeof roleAssignmentSummarySchema>;

export const workspaceSummarySchema = z.object({
  workspaceType: z.enum(WORKSPACE_SCOPES),
  tenantId: z.string().uuid().nullable(),
  tenantName: z.string(),
  tenantSlug: z.string().nullable(),
  lifecycleStatus: z.string(),
  membershipId: z.string().uuid().nullable(),
  roles: z.array(roleAssignmentSummarySchema),
  platformRole: z.enum(PLATFORM_ROLES).nullable(),
  mfaRequired: z.boolean(),
  storageSummary: z
    .object({
      allocatedQuotaBytes: z.string(),
      usedBytes: z.string(),
    })
    .nullable()
    .optional(),
  authorisedCompanies: z
    .array(
      z.object({
        id: z.string().uuid(),
        displayName: z.string(),
        companyCode: z.string(),
        status: z.string(),
      }),
    )
    .optional(),
});
export type WorkspaceSummary = z.infer<typeof workspaceSummarySchema>;

export const platformAssignmentSummarySchema = z.object({
  id: z.string().uuid(),
  platformRole: z.enum(PLATFORM_ROLES),
  status: z.string(),
});
export type PlatformAssignmentSummary = z.infer<typeof platformAssignmentSummarySchema>;

export const authenticatedUserContextSchema = z.object({
  userProfileId: z.string().uuid(),
  authUserId: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  firstName: z.string().nullable(),
  lastName: z.string().nullable(),
  accountStatus: z.enum(ACCOUNT_STATUSES),
  mfaAssuranceLevel: z.enum(MFA_ASSURANCE_LEVELS),
  mfaVerified: z.boolean(),
  mfaVerifiedAt: z.string().datetime().nullable().optional(),
  platformAssignment: platformAssignmentSummarySchema.nullable(),
  platformPermissions: z.array(z.string()).default([]),
  activeWorkspace: workspaceSummarySchema.nullable(),
  availableWorkspaces: z.array(workspaceSummarySchema),
  effectivePermissions: z.array(z.string()),
  tenantScopedPermissions: z.array(z.string()).optional(),
  resolvedAt: z.string().datetime(),
});
export type AuthenticatedUserContext = z.infer<typeof authenticatedUserContextSchema>;

export const workspacesResponseSchema = z.object({
  workspaces: z.array(workspaceSummarySchema),
  platformConsoleEligible: z.boolean(),
});
export type WorkspacesResponse = z.infer<typeof workspacesResponseSchema>;

export const permissionsResponseSchema = z.object({
  workspaceType: z.enum(WORKSPACE_SCOPES).nullable(),
  tenantId: z.string().uuid().nullable(),
  permissions: z.array(z.string()),
  scopeEvaluatedAt: z.string().datetime(),
});
export type PermissionsResponse = z.infer<typeof permissionsResponseSchema>;

export const platformOverviewResponseSchema = z.object({
  status: z.literal('authenticated_platform_console'),
  activePlatformRole: z.enum(ACTIVE_PLATFORM_ROLES),
  inactiveReservedRoles: z.array(z.enum(['platform_support_admin', 'platform_security_auditor'])),
  boundaryStatement: z.string(),
  bootstrapCompleted: z.boolean(),
  tenantCount: z.number().int().nonnegative(),
});
export type PlatformOverviewResponse = z.infer<typeof platformOverviewResponseSchema>;
