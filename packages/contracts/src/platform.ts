import { z } from 'zod';
import { ACTIVE_PLATFORM_ROLES, emailSchema, type PlatformRole } from './auth.js';

export const PLATFORM_PERMISSIONS = [
  'platform:overview_read',
  'platform:tenant_read',
  'platform:tenant_create',
  'platform:tenant_update',
  'platform:tenant_suspend',
  'platform:tenant_reactivate',
  'platform:tenant_archive',
  'platform:admin_read',
  'platform:admin_invite',
  'platform:admin_suspend',
  'platform:admin_reactivate',
  'platform:admin_revoke',
  'platform:invitation_read',
  'platform:invitation_resend',
  'platform:invitation_revoke',
  'platform:tenant_admin_invite',
  'platform:audit_read',
  'platform:settings_read',
  'platform:settings_update',
] as const;

export type PlatformPermissionCode = (typeof PLATFORM_PERMISSIONS)[number];

/**
 * Granular platform role -> permission mapping.
 * Only `platform_super_admin` is active; `platform_support_admin` and
 * `platform_security_auditor` remain reserved with zero active permissions.
 */
export const PLATFORM_ROLE_PERMISSIONS: Record<PlatformRole, readonly PlatformPermissionCode[]> = {
  platform_super_admin: PLATFORM_PERMISSIONS,
  platform_support_admin: [],
  platform_security_auditor: [],
};

export function resolvePlatformPermissions(role: PlatformRole | null | undefined): string[] {
  if (!role) return [];
  return [...PLATFORM_ROLE_PERMISSIONS[role]];
}

export const TENANT_LIFECYCLE_STATUSES = [
  'provisioning',
  'active',
  'suspended',
  'read_only',
  'archived',
] as const;
export type TenantLifecycleStatus = (typeof TENANT_LIFECYCLE_STATUSES)[number];

export const TENANT_TYPES = [
  'enterprise',
  'subsidiary_group',
  'single_entity',
  'trial',
  'internal_sandbox',
] as const;
export type TenantType = (typeof TENANT_TYPES)[number];

export const INVITATION_STATUSES = ['pending', 'accepted', 'expired', 'revoked'] as const;
export type InvitationStatus = (typeof INVITATION_STATUSES)[number];

export const EMAIL_DELIVERY_STATUSES = [
  'pending',
  'sent',
  'failed',
  'not_configured',
  'reconciled_existing_user',
] as const;
export type EmailDeliveryStatus = (typeof EMAIL_DELIVERY_STATUSES)[number];

export const INVITATION_SCOPES = ['platform', 'tenant'] as const;
export type InvitationScope = (typeof INVITATION_SCOPES)[number];

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

export const tenantListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(TENANT_LIFECYCLE_STATUSES).optional(),
});
export type TenantListQuery = z.infer<typeof tenantListQuerySchema>;

export const tenantSlugSchema = z
  .string()
  .trim()
  .min(3, 'Slug must be at least 3 characters')
  .max(64, 'Slug must not exceed 64 characters')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens only');

export const createTenantSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  legalName: z.string().trim().min(2).max(160),
  slug: tenantSlugSchema,
  tenantType: z.enum(TENANT_TYPES).default('enterprise'),
  countryCode: z
    .string()
    .trim()
    .length(2, 'Country code must be 2 letters (ISO 3166-1 alpha-2)')
    .transform((v) => v.toUpperCase()),
  timezone: z.string().trim().min(2).max(64).default('UTC'),
  locale: z.string().trim().min(2).max(20).default('en-GB'),
  storageQuotaGb: z.coerce.number().int().min(1).max(100_000).default(50),
  mfaRequired: z.boolean().default(true),
  sessionTimeoutMinutes: z.coerce.number().int().min(15).max(1440).default(480),
  defaultReviewCycleDays: z.coerce.number().int().min(1).max(3650).default(365),
  primaryBrandColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#764E01'),
  secondaryBrandColor: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .default('#CE962F'),
  initialAdmin: z
    .object({
      email: emailSchema,
      displayName: z.string().trim().min(2).max(120),
      message: z.string().trim().max(500).optional(),
    })
    .optional(),
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

export const updateTenantSchema = z.object({
  displayName: z.string().trim().min(2).max(120).optional(),
  legalName: z.string().trim().min(2).max(160).optional(),
  countryCode: z
    .string()
    .trim()
    .length(2)
    .transform((v) => v.toUpperCase())
    .optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
  locale: z.string().trim().min(2).max(20).optional(),
  storageQuotaGb: z.coerce.number().int().min(1).max(100_000).optional(),
  sessionTimeoutMinutes: z.coerce.number().int().min(15).max(1440).optional(),
  defaultReviewCycleDays: z.coerce.number().int().min(1).max(3650).optional(),
});
export type UpdateTenantInput = z.infer<typeof updateTenantSchema>;

export const lifecycleReasonSchema = z.object({
  reason: z.string().trim().min(3, 'Provide a concise audit reason (min 3 chars)').max(400),
});
export type LifecycleReasonInput = z.infer<typeof lifecycleReasonSchema>;

export const inviteTenantAdminSchema = z.object({
  email: emailSchema,
  displayName: z.string().trim().min(2).max(120),
  message: z.string().trim().max(500).optional(),
});
export type InviteTenantAdminInput = z.infer<typeof inviteTenantAdminSchema>;

export const adminListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['active', 'suspended', 'revoked', 'expired']).optional(),
});
export type AdminListQuery = z.infer<typeof adminListQuerySchema>;

export const invitePlatformAdminSchema = z.object({
  email: emailSchema,
  firstName: z.string().trim().min(1).max(80).optional(),
  lastName: z.string().trim().min(1).max(80).optional(),
  displayName: z.string().trim().min(2).max(120),
  platformRole: z.enum(ACTIVE_PLATFORM_ROLES).default('platform_super_admin'),
  message: z.string().trim().max(500).optional(),
});
export type InvitePlatformAdminInput = z.infer<typeof invitePlatformAdminSchema>;

export const invitationListQuerySchema = paginationQuerySchema.extend({
  scope: z.enum(INVITATION_SCOPES).optional(),
  status: z.enum(INVITATION_STATUSES).optional(),
  tenantId: z.string().uuid().optional(),
});
export type InvitationListQuery = z.infer<typeof invitationListQuerySchema>;

export const platformAuditQuerySchema = paginationQuerySchema.extend({
  eventType: z.string().trim().max(120).optional(),
  outcome: z.enum(['success', 'denied', 'failure']).optional(),
  tenantId: z.string().uuid().optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
});
export type PlatformAuditQuery = z.infer<typeof platformAuditQuerySchema>;

export const updatePlatformSettingsSchema = z.object({
  defaultTenantQuotaGb: z.coerce.number().int().min(1).max(100_000).optional(),
  invitationExpiryHours: z.coerce.number().int().min(1).max(336).optional(),
  privilegedIdleTimeoutMinutes: z.coerce.number().int().min(5).max(1440).optional(),
  privilegedMaxSessionHours: z.coerce.number().int().min(1).max(72).optional(),
  stepUpMaxAgeMinutes: z.coerce.number().int().min(1).max(60).optional(),
});
export type UpdatePlatformSettingsInput = z.infer<typeof updatePlatformSettingsSchema>;

export interface TenantSummaryItem {
  id: string;
  displayName: string;
  legalName: string;
  slug: string;
  tenantType: TenantType;
  status: TenantLifecycleStatus;
  countryCode: string;
  timezone: string;
  locale: string;
  allocatedQuotaBytes: string;
  usedBytes: string;
  activeMemberCount: number;
  pendingAdminInvitations: number;
  onboardingStatus: 'active_admin' | 'invitation_pending' | 'unassigned';
  isDemoFixture: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantDetailItem extends TenantSummaryItem {
  sessionTimeoutMinutes: number;
  mfaRequired: boolean;
  defaultReviewCycleDays: number;
  brandingConfig: Record<string, unknown>;
}

export interface PlatformAdminItem {
  assignmentId: string;
  userProfileId: string;
  authUserId: string;
  displayName: string;
  email: string | null;
  accountStatus: string;
  platformRole: PlatformRole;
  assignmentStatus: string;
  mfaEnrolled: boolean | null;
  grantedAt: string;
  lastLoginAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface PlatformInvitationItem {
  id: string;
  scope: InvitationScope;
  tenantId: string | null;
  tenantName: string | null;
  emailNormalized: string;
  invitedDisplayName: string | null;
  intendedRole: string;
  status: InvitationStatus;
  deliveryStatus: EmailDeliveryStatus;
  deliveryError: string | null;
  deliveryAttempts: number;
  invitedByDisplayName: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface PlatformAuditEventItem {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  actorUserId: string | null;
  actorDisplayName: string | null;
  actorType: 'user' | 'platform_admin' | 'system';
  eventType: string;
  targetEntityType: string;
  targetEntityId: string | null;
  outcome: 'success' | 'denied' | 'failure';
  correlationId: string | null;
  metadata: Record<string, unknown>;
  occurredAt: string;
}

export interface PlatformSettingsState {
  defaultTenantQuotaGb: number;
  invitationExpiryHours: number;
  privilegedIdleTimeoutMinutes: number;
  privilegedMaxSessionHours: number;
  stepUpMaxAgeMinutes: number;
  emailProviderConfigured: boolean;
  emailFromAddress: string;
  emailFromName: string;
  emailNotificationsFrom: string;
  updatedAt: string;
}

export interface LivePlatformOverview {
  status: 'authenticated_platform_console';
  activePlatformRole: 'platform_super_admin';
  inactiveReservedRoles: ['platform_support_admin', 'platform_security_auditor'];
  boundaryStatement: string;
  bootstrapCompleted: boolean;
  tenantCount: number;
  activeTenants: number;
  suspendedTenants: number;
  activePlatformAdmins: number;
  pendingInvitations: number;
  totalAllocatedStorageBytes: string;
  totalUsedStorageBytes: string;
  serviceHealth: {
    api: 'ok';
    database: 'connected' | 'error' | 'not_configured';
    emailProvider: 'configured' | 'not_configured';
  };
  lifecycleBreakdown: Array<{ status: string; count: number }>;
  recentTenants: TenantSummaryItem[];
  recentActivity: PlatformAuditEventItem[];
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
