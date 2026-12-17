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
    plannedPhase: 'Scheduled for Prototype Document Control Phase.',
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
    plannedPhase: 'Scheduled for Workflow Integration Phase.',
  },
  {
    key: '/favourites',
    label: 'Favourites',
    href: '/favourites',
    group: 'workspace',
    implemented: false,
    icon: <StarOutlined />,
    description: 'Pinned controlled documents for quick reference.',
    plannedPhase: 'Scheduled for Post-Prototype Enhancements.',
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
    plannedPhase: 'Scheduled for Governance Automation Phase.',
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
    plannedPhase: 'Scheduled for Governance Automation Phase.',
  },
  {
    key: '/governance/audit',
    label: 'Audit & Compliance',
    href: '/governance/audit',
    group: 'governance',
    implemented: false,
    requiredPermission: 'audit:read',
    icon: <AuditOutlined />,
    description: 'Immutable audit log across tenant, company and document events.',
    plannedPhase: 'Scheduled for Prototype Audit Foundation.',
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
    plannedPhase: 'Scheduled for Governance Reporting Phase.',
  },
  {
    key: '/organisation',
    label: 'Organisation',
    href: '/organisation',
    group: 'administration',
    implemented: false,
    requiredPermission: 'organisation:manage',
    icon: <ApartmentOutlined />,
    description: 'Operating companies and department structures.',
    plannedPhase: 'Scheduled for PROMPT-003 Multi-Tenancy Foundation.',
  },
  {
    key: '/administration',
    label: 'Users & Roles',
    href: '/administration',
    group: 'administration',
    implemented: false,
    requiredPermission: 'rbac:manage',
    icon: <TeamOutlined />,
    description: 'Workspace memberships and permission-based role assignments.',
    plannedPhase: 'Scheduled for PROMPT-003 Auth & RBAC Foundation.',
  },
  {
    key: '/settings',
    label: 'Settings',
    href: '/settings',
    group: 'administration',
    implemented: false,
    requiredPermission: 'tenant:configure',
    icon: <SettingOutlined />,
    description: 'Workspace configuration, numbering rules and security policies.',
    plannedPhase: 'Scheduled for Tenant Configuration Phase.',
  },
];

export function findNavItemByPath(pathname: string): NavItemWithMeta | undefined {
  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  return NAV_ITEMS.find((item) => pathname.startsWith(`${item.href}/`));
}
