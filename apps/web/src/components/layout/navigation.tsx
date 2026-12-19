'use client';

import type { ReactNode } from 'react';
import {
  ApartmentOutlined,
  AuditOutlined,
  BarChartOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  DashboardOutlined,
  FileAddOutlined,
  FolderOpenOutlined,
  HddOutlined,
  SettingOutlined,
  StarOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { NavGroupId, NavItemConfig } from '@/types/navigation';

export interface NavItemWithMeta extends NavItemConfig {
  icon: ReactNode;
  requiredPermission?: string;
  requiredAnyPermissions?: string[];
}

export const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  workspace: 'Workspace',
  governance: 'Governance',
  administration: 'Administration',
};

export const NAV_ITEMS: NavItemWithMeta[] = [
  {
    key: '/dashboard',
    label: 'Overview',
    href: '/dashboard',
    group: 'workspace',
    implemented: true,
    icon: <DashboardOutlined />,
    description: 'Master tenant overview of controlled documents and activity.',
  },
  {
    key: '/documents',
    label: 'Document Library',
    href: '/documents',
    group: 'workspace',
    implemented: true,
    icon: <FolderOpenOutlined />,
    description: 'Browse, filter and inspect controlled organisational documents.',
  },
  {
    key: '/documents/register',
    label: 'Register Document',
    href: '/documents/register',
    group: 'workspace',
    implemented: false,
    requiredPermission: 'document:create',
    icon: <FileAddOutlined />,
    description: 'Controlled document registration and formal numbering.',
    plannedPhase: 'Controlled numbering and registration are coming soon.',
  },
  {
    key: '/tasks',
    label: 'My Tasks',
    href: '/tasks',
    group: 'workspace',
    implemented: false,
    requiredPermission: 'task:read',
    icon: <CheckSquareOutlined />,
    description: 'Assigned document reviews, approvals and acknowledgements.',
    plannedPhase: 'Task approvals and review queues are coming soon.',
  },
  {
    key: '/favourites',
    label: 'Favourites',
    href: '/favourites',
    group: 'workspace',
    implemented: false,
    icon: <StarOutlined />,
    description: 'Pinned controlled documents for quick reference.',
    plannedPhase: 'Personal document pinning is coming soon.',
  },
  {
    key: '/governance/review-expiry',
    label: 'Review & Expiry',
    href: '/governance/review-expiry',
    group: 'governance',
    implemented: false,
    requiredPermission: 'governance:review',
    icon: <ClockCircleOutlined />,
    description: 'Periodic document review schedules and expiry tracking.',
    plannedPhase: 'Automated review and expiry schedules are coming soon.',
  },
  {
    key: '/governance/records',
    label: 'Records & Archives',
    href: '/governance/records',
    group: 'governance',
    implemented: false,
    requiredPermission: 'record:manage',
    icon: <HddOutlined />,
    description: 'Retention policies, archival records and legal holds.',
    plannedPhase: 'Retention policies and legal hold workflows are coming soon.',
  },
  {
    key: '/governance/audit',
    label: 'Audit & Compliance',
    href: '/governance/audit',
    group: 'governance',
    implemented: true,
    requiredAnyPermissions: ['audit:read'],
    icon: <AuditOutlined />,
    description: 'Immutable audit log across tenant, company and administrative events.',
  },
  {
    key: '/governance/reports',
    label: 'Reports',
    href: '/governance/reports',
    group: 'governance',
    implemented: false,
    requiredPermission: 'report:read',
    icon: <BarChartOutlined />,
    description: 'Controlled document register and compliance reports.',
    plannedPhase: 'Governance compliance reports are coming soon.',
  },
  {
    key: '/organisation',
    label: 'Organisation',
    href: '/organisation',
    group: 'administration',
    implemented: true,
    requiredAnyPermissions: [
      'organisation:read',
      'organisation:manage',
      'company:create',
      'company:update',
      'company:manage_lifecycle',
      'department:create',
      'department:update',
      'branch:create',
      'branch:update',
    ],
    icon: <ApartmentOutlined />,
    description: 'Operating companies, hierarchical departments and operational branches.',
  },
  {
    key: '/administration',
    label: 'Users & Roles',
    href: '/administration',
    group: 'administration',
    implemented: true,
    requiredAnyPermissions: [
      'membership:read',
      'membership:invite',
      'membership:manage',
      'membership:suspend',
      'invitation:read',
      'invitation:manage',
      'rbac:read',
      'rbac:manage',
      'rbac:role_create',
      'rbac:role_assign',
    ],
    icon: <TeamOutlined />,
    description: 'Workspace memberships, invitations, dynamic roles and scoped RBAC.',
  },
  {
    key: '/settings',
    label: 'Settings',
    href: '/settings',
    group: 'administration',
    implemented: true,
    requiredAnyPermissions: ['tenant:configure', 'tenant:read'],
    icon: <SettingOutlined />,
    description: 'Workspace configuration, governance defaults and security policies.',
  },
];

export function findNavItemByPath(pathname: string): NavItemWithMeta | undefined {
  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  return NAV_ITEMS.find((item) => pathname.startsWith(`${item.href}/`));
}
