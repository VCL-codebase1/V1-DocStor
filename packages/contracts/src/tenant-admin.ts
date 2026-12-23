import { z } from 'zod';

// =============================================================================
// Common Validation Primitives
// =============================================================================

export const ORGANISATION_STATUSES = ['active', 'suspended', 'inactive', 'archived'] as const;
export type OrganisationStatus = (typeof ORGANISATION_STATUSES)[number];

export const COMPANY_TYPES = [
  'holding',
  'operating_company',
  'subsidiary',
  'division',
  'branch_entity',
] as const;
export type CompanyType = (typeof COMPANY_TYPES)[number];

export const BRANCH_TYPES = [
  'head_office',
  'regional_office',
  'site',
  'warehouse',
  'laboratory',
  'other',
] as const;
export type BranchType = (typeof BRANCH_TYPES)[number];

export const TENANT_MEMBERSHIP_TYPES = [
  'employee',
  'contractor',
  'external_auditor',
  'partner',
  'service',
] as const;
export type TenantMembershipType = (typeof TENANT_MEMBERSHIP_TYPES)[number];

export const TENANT_MEMBERSHIP_STATUSES = [
  'invited',
  'active',
  'suspended',
  'revoked',
  'expired',
] as const;
export type TenantMembershipStatus = (typeof TENANT_MEMBERSHIP_STATUSES)[number];

export const ROLE_SCOPE_TYPES = ['tenant', 'company', 'department'] as const;
export type RoleScopeType = (typeof ROLE_SCOPE_TYPES)[number];

export const ROLE_STATUSES = ['active', 'inactive', 'archived'] as const;
export type RoleStatus = (typeof ROLE_STATUSES)[number];

export const normalisedOrgCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => /^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(value),
    'Code must be 2–32 characters using uppercase letters, numbers, hyphens, or underscores.',
  );

export const normalisedRoleCodeSchema = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase().replace(/[^a-z0-9_-]+/g, '_'))
  .refine(
    (value) => /^[a-z0-9][a-z0-9_-]{1,63}$/.test(value),
    'Role code must be 2–64 lowercase letters, numbers, hyphens, or underscores.',
  );

export const tenantLifecycleReasonSchema = z
  .object({
    reason: z.string().trim().min(3, 'Provide a clear reason (at least 3 characters).').max(500),
  })
  .strict();

export const tenantPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
});

// =============================================================================
// Tenant Overview, Settings & Onboarding
// =============================================================================

export const updateTenantSettingsSchema = z
  .object({
    displayName: z.string().trim().min(2).max(120).optional(),
    legalName: z.string().trim().min(2).max(160).optional(),
    timezone: z.string().trim().min(2).max(64).optional(),
    locale: z.string().trim().min(2).max(20).optional(),
    mfaRequired: z.boolean().optional(),
    sessionTimeoutMinutes: z.coerce.number().int().min(15).max(1440).optional(),
    defaultReviewCycleDays: z.coerce.number().int().min(1).max(3650).optional(),
    invitationExpiryHours: z.coerce.number().int().min(1).max(336).optional(),
    allowCompanyBrandingOverride: z.boolean().optional(),
    allowCompanyReviewOverride: z.boolean().optional(),
  })
  .strict();
export type UpdateTenantSettingsInput = z.infer<typeof updateTenantSettingsSchema>;

export interface TenantSettingsItem {
  tenantId: string;
  slug: string;
  displayName: string;
  legalName: string;
  tenantType: string;
  status: string;
  countryCode: string;
  timezone: string;
  locale: string;
  mfaRequired: boolean;
  sessionTimeoutMinutes: number;
  defaultReviewCycleDays: number;
  invitationExpiryHours: number;
  allowCompanyBrandingOverride: boolean;
  allowCompanyReviewOverride: boolean;
  allocatedQuotaBytes: string;
  usedBytes: string;
  settingsReviewedAt: string | null;
  updatedAt: string;
}

export interface TenantOnboardingMilestone {
  key:
    | 'admin_activated'
    | 'settings_reviewed'
    | 'first_company_created'
    | 'first_department_created'
    | 'structure_configured'
    | 'roles_reviewed'
    | 'first_employee_invited'
    | 'employee_activated'
    | 'document_library_setup';
  title: string;
  description: string;
  status: 'completed' | 'pending' | 'upcoming';
  href: string | null;
}

export interface TenantOnboardingChecklist {
  completedAt?: string;
  dismissed?: boolean;
  version?: number;
  completedCount: number;
  totalActionableCount: number;
  percentComplete: number;
  milestones: TenantOnboardingMilestone[];
}

export interface TenantAdminOverview {
  tenantId: string;
  tenantName: string;
  tenantSlug: string;
  tenantStatus: string;
  scopeType: 'tenant' | 'company' | 'department';
  totalCompanies: number;
  activeCompanies: number;
  totalDepartments: number;
  totalBranches: number;
  activeMembers: number | null;
  canViewOrganisation: boolean;
  pendingInvitations: number | null;
  configuredRoles: number | null;
  allocatedQuotaBytes: string | null;
  usedBytes: string | null;
  onboarding: TenantOnboardingChecklist | null;
  recentActivity: TenantAuditEventItem[];
}

export interface TenantDashboardOverview {
  generatedAt: string;
  canViewOrganisation: boolean;
  canViewMembers: boolean;
  canViewInvitations: boolean;
  canViewDocuments: boolean;
  canReadAudit: boolean;
  metrics: {
    drafts: number;
    archived: number;
    available: number;
    owned: number;
    favourites: number;
    recent: number;
    lifecycle: Record<string, number>;
    trend: Record<string, number>;
  };
  tenantId: string;
  tenantName: string;
  tenantStatus: string;
  scopeType: 'tenant' | 'company' | 'department';
  companiesCount: number;
  activeCompaniesCount: number;
  departmentsCount: number;
  branchesCount: number;
  activeMembersCount: number;
  pendingInvitationsCount: number;
  configuredRolesCount: number | null;
  allocatedQuotaBytes: string | null;
  usedBytes: string | null;
  reservedBytes: string | null;
  documentsStatus: 'live';
  totalDocuments: number;
  totalLibraries: number;
  filesAwaitingProcessing: number;
  quarantinedOrFailedFiles: number;
  recentDocuments: Array<{ id: string; reference: string; title: string }>;
  documentsByCompany: Array<{
    companyId: string | null;
    companyName: string;
    count: number;
  }>;
  documentsByCategory: Array<{
    categoryId: string;
    categoryCode: string;
    categoryName: string;
    count: number;
  }>;
  recentDocumentActivity: TenantAuditEventItem[];
  onboarding: TenantOnboardingChecklist | null;
  recentActivity: TenantAuditEventItem[];
}

// =============================================================================
// Companies
// =============================================================================

export const companyListQuerySchema = tenantPaginationSchema.extend({
  status: z.enum(ORGANISATION_STATUSES).optional(),
  parentCompanyId: z.string().uuid().optional(),
});
export type CompanyListQuery = z.infer<typeof companyListQuerySchema>;

export const createCompanySchema = z
  .object({
    displayName: z.string().trim().min(2).max(160),
    legalName: z.string().trim().min(2).max(200),
    companyCode: normalisedOrgCodeSchema,
    description: z.string().trim().max(500).optional(),
    registrationReference: z.string().trim().max(100).optional(),
    companyType: z.enum(COMPANY_TYPES).default('operating_company'),
    parentCompanyId: z.string().uuid().nullable().optional(),
    countryCode: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => /^[A-Z]{2}$/.test(v), 'Country code must be a 2-letter ISO code.'),
    timezone: z.string().trim().min(2).max(64).default('UTC'),
  })
  .strict();
export type CreateCompanyInput = z.infer<typeof createCompanySchema>;

export const updateCompanySchema = z
  .object({
    displayName: z.string().trim().min(2).max(160).optional(),
    legalName: z.string().trim().min(2).max(200).optional(),
    companyCode: normalisedOrgCodeSchema.optional(),
    description: z.string().trim().max(500).nullable().optional(),
    registrationReference: z.string().trim().max(100).nullable().optional(),
    companyType: z.enum(COMPANY_TYPES).optional(),
    parentCompanyId: z.string().uuid().nullable().optional(),
    countryCode: z
      .string()
      .trim()
      .transform((v) => v.toUpperCase())
      .refine((v) => /^[A-Z]{2}$/.test(v), 'Country code must be a 2-letter ISO code.')
      .optional(),
    timezone: z.string().trim().min(2).max(64).optional(),
  })
  .strict();
export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export interface CompanySummaryItem {
  id: string;
  tenantId: string;
  parentCompanyId: string | null;
  parentCompanyName: string | null;
  displayName: string;
  legalName: string;
  companyCode: string;
  description: string | null;
  registrationReference: string | null;
  companyType: CompanyType;
  status: OrganisationStatus;
  countryCode: string;
  timezone: string;
  departmentCount: number;
  branchCount: number;
  activeMemberCount: number;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// Departments
// =============================================================================

export const departmentListQuerySchema = tenantPaginationSchema.extend({
  scope: z.enum(['company', 'group']).optional(),
  companyId: z.string().uuid().optional(),
  status: z.enum(ORGANISATION_STATUSES).optional(),
});
export type DepartmentListQuery = z.infer<typeof departmentListQuerySchema>;

const coveredCompanies = z
  .array(z.string().uuid().toLowerCase())
  .refine((ids) => new Set(ids).size === ids.length, 'Select each company once.');
const coverageFields = {
  coverage: z.enum(['all', 'selected']).optional(),
  coveredCompanyIds: coveredCompanies.optional(),
};
function validCoverage(input: { coverage?: 'all' | 'selected'; coveredCompanyIds?: string[] }) {
  return input.coverage === 'selected'
    ? Boolean(input.coveredCompanyIds?.length)
    : !input.coveredCompanyIds?.length;
}
export const createDepartmentSchema = z
  .object({
    scope: z.enum(['company', 'group']).optional(),
    companyId: z.string().uuid().nullable().optional(),
    ...coverageFields,
    parentDepartmentId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(160),
    code: normalisedOrgCodeSchema,
    description: z.string().trim().max(500).optional(),
  })
  .strict()
  .refine(
    (v) =>
      v.scope === 'group'
        ? !v.companyId && !!v.coverage && validCoverage(v)
        : !!v.companyId && !v.coverage && !v.coveredCompanyIds,
    'Choose one company or a group department with all or selected companies.',
  );
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z
  .object({
    ...coverageFields,
    parentDepartmentId: z.string().uuid().nullable().optional(),
    name: z.string().trim().min(2).max(160).optional(),
    code: normalisedOrgCodeSchema.optional(),
    description: z.string().trim().max(500).nullable().optional(),
  })
  .strict()
  .refine(
    (v) => (!v.coveredCompanyIds || !!v.coverage) && validCoverage(v),
    'Choose all companies or select at least one company.',
  );
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

export interface DepartmentSummaryItem {
  id: string;
  tenantId: string;
  scope: 'company' | 'group';
  coverage: 'all' | 'selected' | null;
  coveredCompanies: Array<{ id: string; name: string }>;
  companyId: string | null;
  companyName: string | null;
  parentDepartmentId: string | null;
  parentDepartmentName: string | null;
  name: string;
  code: string;
  description: string | null;
  status: OrganisationStatus;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// Branches
// =============================================================================

export const branchListQuerySchema = tenantPaginationSchema.extend({
  companyId: z.string().uuid().optional(),
  status: z.enum(ORGANISATION_STATUSES).optional(),
});
export type BranchListQuery = z.infer<typeof branchListQuerySchema>;

export const createBranchSchema = z
  .object({
    companyId: z.string().uuid(),
    name: z.string().trim().min(2).max(160),
    code: normalisedOrgCodeSchema,
    branchType: z.enum(BRANCH_TYPES).default('regional_office'),
    timezone: z.string().trim().min(2).max(64).default('UTC'),
    addressMetadata: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type CreateBranchInput = z.infer<typeof createBranchSchema>;

export const updateBranchSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    code: normalisedOrgCodeSchema.optional(),
    branchType: z.enum(BRANCH_TYPES).optional(),
    timezone: z.string().trim().min(2).max(64).optional(),
    addressMetadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

export interface BranchSummaryItem {
  id: string;
  tenantId: string;
  companyId: string;
  companyName: string;
  name: string;
  code: string;
  branchType: BranchType;
  timezone: string;
  addressMetadata: Record<string, unknown>;
  status: OrganisationStatus;
  createdAt: string;
  updatedAt: string;
}

// =============================================================================
// Memberships
// =============================================================================

export const membershipListQuerySchema = tenantPaginationSchema.extend({
  status: z.enum(TENANT_MEMBERSHIP_STATUSES).optional(),
  companyId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});
export type MembershipListQuery = z.infer<typeof membershipListQuerySchema>;

export const updateMembershipSchema = z
  .object({
    membershipType: z.enum(TENANT_MEMBERSHIP_TYPES).optional(),
    employeeReference: z.string().trim().max(80).nullable().optional(),
    jobTitle: z.string().trim().max(120).nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();
export type UpdateMembershipInput = z.infer<typeof updateMembershipSchema>;

export const assignCompanyMembershipSchema = z
  .object({
    companyId: z.string().uuid(),
    jobTitle: z.string().trim().max(120).optional(),
    isPrimary: z.boolean().default(false),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict();
export type AssignCompanyMembershipInput = z.infer<typeof assignCompanyMembershipSchema>;

export const assignDepartmentMembershipSchema = z
  .object({
    companyId: z.string().uuid().nullable(),
    departmentId: z.string().uuid(),
  })
  .strict();
export type AssignDepartmentMembershipInput = z.infer<typeof assignDepartmentMembershipSchema>;

export interface CompanyMembershipView {
  id: string;
  companyId: string;
  companyName: string;
  companyCode: string;
  jobTitle: string | null;
  isPrimary: boolean;
  status: string;
  assignedAt: string;
  departments: Array<{
    id: string;
    departmentId: string;
    departmentName: string;
    departmentCode: string;
    status: string;
  }>;
}

export interface RoleAssignmentItem {
  id: string;
  roleId: string;
  roleCode: string;
  roleName: string;
  scopeType: RoleScopeType;
  companyId: string | null;
  companyName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  status: string;
  grantedAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface TenantMembershipSummaryItem {
  id: string;
  userProfileId: string;
  displayName: string;
  email: string | null;
  accountStatus: string;
  membershipType: TenantMembershipType;
  status: TenantMembershipStatus;
  employeeReference: string | null;
  jobTitle: string | null;
  joinedAt: string | null;
  lastLoginAt: string | null;
  expiresAt: string | null;
  companies: Array<{ id: string; name: string; isPrimary: boolean }>;
  departments: Array<{ id: string; name: string; companyId: string | null }>;
  roles: Array<{ id: string; name: string; code: string; scopeType: RoleScopeType }>;
  createdAt: string;
}

export interface TenantMembershipDetailItem extends TenantMembershipSummaryItem {
  groupDepartments: CompanyMembershipView['departments'];
  companyMemberships: CompanyMembershipView[];
  roleAssignments: RoleAssignmentItem[];
}

// =============================================================================
// Permissions & Dynamic Roles
// =============================================================================

export const permissionCatalogueQuerySchema = z
  .object({
    companyId: z.string().uuid().optional(),
    departmentId: z.string().uuid().optional(),
  })
  .strict()
  .refine((query) => !(query.companyId && query.departmentId), {
    message: 'Select a company or a department, or omit both for the workspace.',
  });
export type PermissionCatalogueQuery = z.infer<typeof permissionCatalogueQuerySchema>;

export interface PermissionCatalogueItem {
  code: string;
  module: string;
  actionGroup: string;
  description: string;
  isPrivileged: boolean;
  isDelegable: boolean;
  moduleAvailable: boolean;
  supportedScopes: RoleScopeType[];
  status: string;
  heldInScope: boolean;
  heldAtTenant: boolean;
  canDelegate: boolean;
}

export const roleListQuerySchema = tenantPaginationSchema.extend({
  type: z.enum(['all', 'system', 'custom']).default('all'),
  status: z.enum(ROLE_STATUSES).optional(),
});
export type RoleListQuery = z.infer<typeof roleListQuerySchema>;

export const createRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: normalisedRoleCodeSchema,
    description: z.string().trim().max(500).optional(),
    allowedScopes: z.array(z.enum(ROLE_SCOPE_TYPES)).min(1).default(['tenant', 'company']),
    permissionCodes: z.array(z.string().trim().min(3)).default([]),
  })
  .strict();
export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(500).nullable().optional(),
    allowedScopes: z.array(z.enum(ROLE_SCOPE_TYPES)).min(1).optional(),
    permissionCodes: z.array(z.string().trim().min(3)).optional(),
  })
  .strict();
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

export const duplicateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: normalisedRoleCodeSchema,
    description: z.string().trim().max(500).optional(),
  })
  .strict();
export type DuplicateRoleInput = z.infer<typeof duplicateRoleSchema>;

export const assignRoleSchema = z
  .object({
    roleId: z.string().uuid(),
    scopeType: z.enum(ROLE_SCOPE_TYPES),
    companyId: z.string().uuid().nullable().optional(),
    departmentId: z.string().uuid().nullable().optional(),
    expiresAt: z.string().datetime().nullable().optional(),
  })
  .strict()
  .refine(
    (v) =>
      (v.scopeType === 'tenant' && !v.companyId && !v.departmentId) ||
      (v.scopeType === 'company' && Boolean(v.companyId) && !v.departmentId) ||
      (v.scopeType === 'department' && v.companyId !== undefined && Boolean(v.departmentId)),
    {
      message:
        'Scope identifiers must match scopeType (tenant: none, company: companyId, department: departmentId and companyId, null for group).',
    },
  );
export type AssignRoleInput = z.infer<typeof assignRoleSchema>;

export interface RoleSummaryItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isSystemTemplate: boolean;
  status: RoleStatus;
  allowedScopes: RoleScopeType[];
  permissionCount: number;
  activeAssignmentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoleDetailItem extends RoleSummaryItem {
  permissionCodes: string[];
}

// =============================================================================
// Tenant Invitations
// =============================================================================

export const tenantInvitationListQuerySchema = tenantPaginationSchema.extend({
  status: z.enum(['pending', 'accepted', 'expired', 'revoked']).optional(),
});
export type TenantInvitationListQuery = z.infer<typeof tenantInvitationListQuerySchema>;

export const createTenantInvitationSchema = z
  .object({
    email: z
      .string()
      .trim()
      .min(3)
      .max(254)
      .email('Enter a valid work email address')
      .transform((value) => value.toLowerCase()),
    displayName: z.string().trim().min(2).max(120),
    membershipType: z.enum(TENANT_MEMBERSHIP_TYPES).default('employee'),
    message: z.string().trim().max(500).optional(),
    groupDepartmentIds: coveredCompanies.optional(),
    companyAssignments: z
      .array(
        z
          .object({
            companyId: z.string().uuid(),
            departmentId: z.string().uuid().nullable().optional(),
            jobTitle: z.string().trim().max(120).optional(),
            isPrimary: z.boolean().default(false),
          })
          .strict(),
      )
      .default([]),
    roleAssignments: z
      .array(
        z
          .object({
            roleId: z.string().uuid(),
            scopeType: z.enum(ROLE_SCOPE_TYPES),
            companyId: z.string().uuid().nullable().optional(),
            departmentId: z.string().uuid().nullable().optional(),
            expiresAt: z.string().datetime().nullable().optional(),
          })
          .strict()
          .refine(
            (v) =>
              (v.scopeType === 'tenant' && !v.companyId && !v.departmentId) ||
              (v.scopeType === 'company' && Boolean(v.companyId) && !v.departmentId) ||
              (v.scopeType === 'department' &&
                v.companyId !== undefined &&
                Boolean(v.departmentId)),
            {
              message: 'Role assignment scope identifiers must match scopeType.',
            },
          ),
      )
      .min(1, 'Assign at least one role to the invited user.'),
  })
  .strict();
export type CreateTenantInvitationInput = z.infer<typeof createTenantInvitationSchema>;

export interface TenantInvitationItem {
  id: string;
  email: string;
  invitedDisplayName: string | null;
  membershipType: TenantMembershipType;
  status: 'pending' | 'accepted' | 'expired' | 'revoked';
  deliveryStatus: 'pending' | 'sent' | 'failed' | 'not_configured' | 'reconciled_existing_user';
  deliveryError: string | null;
  deliveryAttempts: number;
  invitedByDisplayName: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  groupDepartments: Array<{ id: string; name: string }>;
  companyAssignments: Array<{
    companyId: string;
    companyName: string;
    departmentId: string | null;
    departmentName: string | null;
    jobTitle: string | null;
    isPrimary: boolean;
  }>;
  roleAssignments: Array<{
    roleId: string;
    roleName: string;
    roleCode: string;
    scopeType: RoleScopeType;
    companyId: string | null;
    companyName: string | null;
    departmentId: string | null;
    departmentName: string | null;
    expiresAt: string | null;
  }>;
  createdAt: string;
}

// =============================================================================
// Tenant Audit Events
// =============================================================================

export const tenantAuditQuerySchema = tenantPaginationSchema.extend({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  actor: z.string().trim().max(100).optional(),
  resource: z.string().trim().max(80).optional(),
  category: z.string().trim().max(80).optional(),
  companyId: z.string().uuid().optional(),
  eventType: z.string().trim().max(120).optional(),
  outcome: z.enum(['success', 'denied', 'failure']).optional(),
  fromDate: z.string().datetime().optional(),
  toDate: z.string().datetime().optional(),
});
export type TenantAuditQuery = z.infer<typeof tenantAuditQuerySchema>;

export interface TenantAuditEventItem {
  id: string;
  tenantId: string | null;
  actorUserId: string | null;
  actorDisplayName: string | null;
  actorType: 'user' | 'platform_admin' | 'system';
  eventType: string;
  targetEntityType: string;
  targetEntityId: string | null;
  outcome: 'success' | 'denied' | 'failure';
  correlationId: string | null;
  metadata: Record<string, unknown>;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  occurredAt: string;
}
