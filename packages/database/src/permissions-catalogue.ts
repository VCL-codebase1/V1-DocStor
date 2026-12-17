export interface SystemPermissionDefinition {
  code: string;
  module: string;
  description: string;
  isPrivileged: boolean;
}

export const SYSTEM_PERMISSIONS: readonly SystemPermissionDefinition[] = [
  {
    code: 'tenant:read',
    module: 'tenant',
    description: 'View workspace profile, settings and storage summary.',
    isPrivileged: false,
  },
  {
    code: 'tenant:configure',
    module: 'tenant',
    description: 'Modify workspace branding, retention defaults and security settings.',
    isPrivileged: true,
  },
  {
    code: 'organisation:read',
    module: 'organisation',
    description: 'View companies, departments and branch directories.',
    isPrivileged: false,
  },
  {
    code: 'organisation:manage',
    module: 'organisation',
    description: 'Create and maintain companies, departments and branches.',
    isPrivileged: true,
  },
  {
    code: 'membership:read',
    module: 'identity',
    description: 'View workspace members and organisational assignments.',
    isPrivileged: false,
  },
  {
    code: 'membership:invite',
    module: 'identity',
    description: 'Issue, resend and revoke workspace user invitations.',
    isPrivileged: true,
  },
  {
    code: 'membership:manage',
    module: 'identity',
    description: 'Suspend, reactivate or update member company/department assignments.',
    isPrivileged: true,
  },
  {
    code: 'rbac:read',
    module: 'rbac',
    description: 'View role definitions and user role assignments.',
    isPrivileged: false,
  },
  {
    code: 'rbac:manage',
    module: 'rbac',
    description: 'Create custom roles, assign permissions and grant scoped role assignments.',
    isPrivileged: true,
  },
  {
    code: 'document:read',
    module: 'documents',
    description: 'View permitted controlled document metadata and download authorised files.',
    isPrivileged: false,
  },
  {
    code: 'document:create',
    module: 'documents',
    description: 'Register new controlled documents and upload initial file revisions.',
    isPrivileged: false,
  },
  {
    code: 'document:update',
    module: 'documents',
    description: 'Update controlled document metadata and upload draft revisions.',
    isPrivileged: false,
  },
  {
    code: 'document:approve',
    module: 'documents',
    description: 'Approve controlled revisions and publish effective documents.',
    isPrivileged: true,
  },
  {
    code: 'document:archive',
    module: 'documents',
    description: 'Supersede or archive controlled documents.',
    isPrivileged: true,
  },
  {
    code: 'governance:review',
    module: 'governance',
    description: 'Manage periodic review schedules and expiry tracking.',
    isPrivileged: false,
  },
  {
    code: 'record:manage',
    module: 'governance',
    description: 'Configure retention policies and apply legal holds.',
    isPrivileged: true,
  },
  {
    code: 'task:read',
    module: 'workflow',
    description: 'View and act on assigned document tasks.',
    isPrivileged: false,
  },
  {
    code: 'audit:read',
    module: 'audit',
    description: 'Inspect governance and security audit event logs within permitted scope.',
    isPrivileged: true,
  },
  {
    code: 'report:read',
    module: 'reporting',
    description: 'View and export controlled document register and compliance reports.',
    isPrivileged: false,
  },
] as const;

export interface RoleTemplateDefinition {
  code: string;
  name: string;
  description: string;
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
    permissions: SYSTEM_PERMISSIONS.map((p) => p.code),
  },
  {
    code: 'document_controller',
    name: 'Document Controller',
    description: 'Controls registration, numbering, approvals, archival and compliance reviews.',
    permissions: [
      'tenant:read',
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
    permissions: [
      'tenant:read',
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
    permissions: [
      'tenant:read',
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
    permissions: ['tenant:read', 'organisation:read', 'document:read', 'audit:read', 'report:read'],
  },
] as const;
