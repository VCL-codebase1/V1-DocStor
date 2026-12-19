export type PermissionScopeLevel = 'tenant' | 'company' | 'department';
export type PermissionActionGroup = 'read' | 'create' | 'update' | 'lifecycle' | 'assign' | 'other';

export interface SystemPermissionDefinition {
  code: string;
  module: string;
  actionGroup: PermissionActionGroup;
  description: string;
  isPrivileged: boolean;
  isDelegable: boolean;
  moduleAvailable: boolean;
  supportedScopes: readonly PermissionScopeLevel[];
}

const ALL_SCOPES: readonly PermissionScopeLevel[] = ['tenant', 'company', 'department'];
const TENANT_COMPANY_SCOPES: readonly PermissionScopeLevel[] = ['tenant', 'company'];
const TENANT_ONLY_SCOPES: readonly PermissionScopeLevel[] = ['tenant'];

/**
 * Authoritative V1-DocStor system permission catalogue (37 codes).
 *
 * Preserves all 19 original codes from ADR-006 and adds 18 granular tenant
 * administration, organisation, membership, invitation, and delegation codes.
 * Unimplemented module permissions are flagged `moduleAvailable: false`.
 */
export const SYSTEM_PERMISSIONS: readonly SystemPermissionDefinition[] = [
  // Tenant & Dashboard
  {
    code: 'tenant:read',
    module: 'tenant',
    actionGroup: 'read',
    description: 'View workspace profile, settings and storage summary.',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'tenant:configure',
    module: 'tenant',
    actionGroup: 'update',
    description: 'Modify tenant-controlled branding, retention defaults and security settings.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'dashboard:read',
    module: 'tenant',
    actionGroup: 'read',
    description: 'View the Master Tenant Dashboard filtered to authorised organisational scope.',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: ALL_SCOPES,
  },

  // Organisation (Companies, Departments, Branches)
  {
    code: 'organisation:read',
    module: 'organisation',
    actionGroup: 'read',
    description: 'View authorised companies, departments and branch directories.',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'organisation:manage',
    module: 'organisation',
    actionGroup: 'lifecycle',
    description:
      'Legacy broad organisation management permission (retained for backward compatibility).',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'company:create',
    module: 'organisation',
    actionGroup: 'create',
    description: 'Create new operating companies or subsidiaries within the tenant.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'company:update',
    module: 'organisation',
    actionGroup: 'update',
    description: 'Update company profile metadata and parent-company relationships.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'company:manage_lifecycle',
    module: 'organisation',
    actionGroup: 'lifecycle',
    description: 'Suspend, reactivate or archive companies.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'department:create',
    module: 'organisation',
    actionGroup: 'create',
    description: 'Create departments inside authorised companies.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'department:update',
    module: 'organisation',
    actionGroup: 'update',
    description: 'Update department metadata and parent department hierarchy.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'department:manage_lifecycle',
    module: 'organisation',
    actionGroup: 'lifecycle',
    description: 'Suspend, reactivate or archive departments.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'branch:create',
    module: 'organisation',
    actionGroup: 'create',
    description: 'Create operational branches within authorised companies.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'branch:update',
    module: 'organisation',
    actionGroup: 'update',
    description: 'Update branch profile and address metadata.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'branch:manage_lifecycle',
    module: 'organisation',
    actionGroup: 'lifecycle',
    description: 'Suspend, reactivate or archive branches.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },

  // Identity, Memberships & Invitations
  {
    code: 'membership:read',
    module: 'identity',
    actionGroup: 'read',
    description: 'View workspace members and authorised organisational assignments.',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'membership:invite',
    module: 'identity',
    actionGroup: 'create',
    description: 'Issue new employee and member invitations within authorised scope.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'membership:manage',
    module: 'identity',
    actionGroup: 'update',
    description:
      'Update member profile assignments, job titles and membership types within authorised scope.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'membership:suspend',
    module: 'identity',
    actionGroup: 'lifecycle',
    description: 'Suspend, reactivate or revoke tenant memberships.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'membership:assign_scope',
    module: 'identity',
    actionGroup: 'assign',
    description: 'Assign or revoke company and department memberships for existing members.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'invitation:read',
    module: 'identity',
    actionGroup: 'read',
    description: 'View tenant invitations and delivery status within authorised scope.',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'invitation:manage',
    module: 'identity',
    actionGroup: 'lifecycle',
    description: 'Resend or revoke pending tenant invitations.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },

  // Dynamic RBAC & Delegation
  {
    code: 'rbac:read',
    module: 'rbac',
    actionGroup: 'read',
    description: 'View role definitions, permission matrix and user role assignments.',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'rbac:manage',
    module: 'rbac',
    actionGroup: 'lifecycle',
    description: 'Legacy broad RBAC management permission (retained for backward compatibility).',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'rbac:role_create',
    module: 'rbac',
    actionGroup: 'create',
    description: 'Create and duplicate custom business roles within the delegation ceiling.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'rbac:role_update',
    module: 'rbac',
    actionGroup: 'update',
    description: 'Update or archive custom business roles and their permissions.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_ONLY_SCOPES,
  },
  {
    code: 'rbac:role_assign',
    module: 'rbac',
    actionGroup: 'assign',
    description: 'Assign or revoke scoped roles for tenant members within authorised scope.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'rbac:delegate',
    module: 'rbac',
    actionGroup: 'assign',
    description: 'Delegate held delegable permissions to custom roles or other members.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },

  // Audit (Available)
  {
    code: 'audit:read',
    module: 'audit',
    actionGroup: 'read',
    description: 'Inspect immutable administrative and security audit logs within permitted scope.',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: true,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },

  // Documents, Governance, Workflow & Reporting (Reserved / Upcoming — PROMPT-007+)
  {
    code: 'document:read',
    module: 'documents',
    actionGroup: 'read',
    description:
      'View permitted controlled document metadata and download authorised files (upcoming).',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'document:create',
    module: 'documents',
    actionGroup: 'create',
    description: 'Register new controlled documents and upload initial file revisions (upcoming).',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'document:update',
    module: 'documents',
    actionGroup: 'update',
    description: 'Update controlled document metadata and upload draft revisions (upcoming).',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'document:approve',
    module: 'documents',
    actionGroup: 'lifecycle',
    description: 'Approve controlled revisions and publish effective documents (upcoming).',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'document:archive',
    module: 'documents',
    actionGroup: 'lifecycle',
    description: 'Supersede or archive controlled documents (upcoming).',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'governance:review',
    module: 'governance',
    actionGroup: 'update',
    description: 'Manage periodic review schedules and expiry tracking (upcoming).',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'record:manage',
    module: 'governance',
    actionGroup: 'lifecycle',
    description: 'Configure retention policies and apply legal holds (upcoming).',
    isPrivileged: true,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: TENANT_COMPANY_SCOPES,
  },
  {
    code: 'task:read',
    module: 'workflow',
    actionGroup: 'read',
    description: 'View and act on assigned document tasks (upcoming).',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
  {
    code: 'report:read',
    module: 'reporting',
    actionGroup: 'read',
    description: 'View and export controlled document register and compliance reports (upcoming).',
    isPrivileged: false,
    isDelegable: true,
    moduleAvailable: false,
    supportedScopes: ALL_SCOPES,
  },
] as const;

export interface RoleTemplateDefinition {
  code: string;
  name: string;
  description: string;
  allowedScopes: readonly PermissionScopeLevel[];
  permissions: readonly string[];
}

/**
 * Reusable system-provided role templates provisioned per tenant on onboarding.
 * Role codes/names are descriptive only; authorisation always evaluates granted permissions.
 */
export const DEFAULT_ROLE_TEMPLATES: readonly RoleTemplateDefinition[] = [
  {
    code: 'tenant_admin',
    name: 'Workspace Administrator',
    description: 'Full tenant administration across organisation, RBAC, governance and documents.',
    allowedScopes: ['tenant'],
    permissions: SYSTEM_PERMISSIONS.map((p) => p.code),
  },
  {
    code: 'company_admin',
    name: 'Company Administrator',
    description:
      'Administers departments, branches, members and delegated roles within an assigned company.',
    allowedScopes: ['company'],
    permissions: [
      'tenant:read',
      'dashboard:read',
      'organisation:read',
      'company:update',
      'department:create',
      'department:update',
      'department:manage_lifecycle',
      'branch:create',
      'branch:update',
      'branch:manage_lifecycle',
      'membership:read',
      'membership:invite',
      'membership:manage',
      'membership:assign_scope',
      'invitation:read',
      'invitation:manage',
      'rbac:read',
      'rbac:role_assign',
      'audit:read',
    ],
  },
  {
    code: 'document_controller',
    name: 'Document Controller',
    description: 'Controls registration, numbering, approvals, archival and compliance reviews.',
    allowedScopes: ['tenant', 'company', 'department'],
    permissions: [
      'tenant:read',
      'dashboard:read',
      'organisation:read',
      'document:read',
      'document:create',
      'document:update',
      'document:approve',
      'document:archive',
      'governance:review',
      'task:read',
      'report:read',
    ],
  },
  {
    code: 'company_manager',
    name: 'Company Manager',
    description: 'Reviews and oversees controlled documents within assigned company scope.',
    allowedScopes: ['company'],
    permissions: [
      'tenant:read',
      'dashboard:read',
      'organisation:read',
      'membership:read',
      'document:read',
      'document:create',
      'document:update',
      'document:approve',
      'governance:review',
      'task:read',
      'report:read',
    ],
  },
  {
    code: 'standard_contributor',
    name: 'Document Contributor',
    description: 'Creates draft controlled documents and submits assigned reviews.',
    allowedScopes: ['tenant', 'company', 'department'],
    permissions: [
      'tenant:read',
      'dashboard:read',
      'organisation:read',
      'document:read',
      'document:create',
      'document:update',
      'task:read',
    ],
  },
  {
    code: 'read_only_auditor',
    name: 'Read-Only Compliance Viewer',
    description: 'Read-only access to permitted documents, compliance logs and reports.',
    allowedScopes: ['tenant', 'company'],
    permissions: [
      'tenant:read',
      'dashboard:read',
      'organisation:read',
      'document:read',
      'audit:read',
      'report:read',
    ],
  },
] as const;
