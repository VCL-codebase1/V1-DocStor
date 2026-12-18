'use client';

import type { ReactNode } from 'react';
import {
  ApartmentOutlined,
  AuditOutlined,
  BarChartOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  DashboardOutlined,
  FileSearchOutlined,
  FolderOpenOutlined,
  HddOutlined,
  SettingOutlined,
  StarOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import type { NavGroupId, NavItemConfig } from '@/types/navigation';

export interface NavItemWithIcon extends NavItemConfig {
  icon: ReactNode;
}

export const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  workspace: 'Workspace',
  governance: 'Governance',
  administration: 'Administration',
};

export const NAV_ITEMS: NavItemWithIcon[] = [
  {
    key: '/dashboard',
    label: 'Overview',
    href: '/dashboard',
    group: 'workspace',
    implemented: true,
    icon: <DashboardOutlined />,
    description: 'Executive summary of controlled documents and activity.',
  },
  {
    key: '/documents',
    label: 'Document Library',
    href: '/documents',
    group: 'workspace',
    implemented: true,
    icon: <FolderOpenOutlined />,
    description: 'Searchable controlled document repository and status register.',
  },
  {
    key: '/documents/register',
    label: 'Document Register',
    href: '/documents/register',
    group: 'workspace',
    implemented: false,
    icon: <FileSearchOutlined />,
    description: 'Controlled document numbering and master register workflows.',
    plannedPhase: 'Planned for Prototype Phase 2',
  },
  {
    key: '/tasks',
    label: 'My Tasks',
    href: '/tasks',
    group: 'workspace',
    implemented: false,
    icon: <CheckSquareOutlined />,
    description: 'Assigned document reviews, acknowledgements and approvals.',
    plannedPhase: 'Planned for Post-Prototype Workflows',
  },
  {
    key: '/favourites',
    label: 'Favourites',
    href: '/favourites',
    group: 'workspace',
    implemented: false,
    icon: <StarOutlined />,
    description: 'Pinned controlled documents for rapid reference.',
    plannedPhase: 'Planned for Post-Prototype Workflows',
  },
  {
    key: '/governance/review-expiry',
    label: 'Review & Expiry',
    href: '/governance/review-expiry',
    group: 'governance',
    implemented: false,
    icon: <ClockCircleOutlined />,
    description: 'Scheduled periodic review cycles and document expiry tracking.',
    plannedPhase: 'Planned for Post-Prototype Governance',
  },
  {
    key: '/governance/records',
    label: 'Records & Archives',
    href: '/governance/records',
    group: 'governance',
    implemented: false,
    icon: <HddOutlined />,
    description: 'Retention schedules, archival disposition and legal holds.',
    plannedPhase: 'Planned for Post-Prototype Governance',
  },
  {
    key: '/governance/audit',
    label: 'Audit & Compliance',
    href: '/governance/audit',
    group: 'governance',
    implemented: false,
    icon: <AuditOutlined />,
    description: 'Immutable audit trail across tenant, company and document actions.',
    plannedPhase: 'Planned for Prototype Audit Module',
  },
  {
    key: '/governance/reports',
    label: 'Reports',
    href: '/governance/reports',
    group: 'governance',
    implemented: false,
    icon: <BarChartOutlined />,
    description: 'Compliance and governance reporting exports.',
    plannedPhase: 'Planned for Post-Prototype Governance',
  },
  {
    key: '/organisation',
    label: 'Organisation',
    href: '/organisation',
    group: 'administration',
    implemented: false,
    icon: <ApartmentOutlined />,
    description: 'Tenant subsidiaries, operating companies and departments.',
    plannedPhase: 'Planned for Prototype Multi-Tenancy Module',
  },
  {
    key: '/administration',
    label: 'Users & Roles',
    href: '/administration',
    group: 'administration',
    implemented: false,
    icon: <TeamOutlined />,
    description: 'Tenant membership and role-based access control (RBAC).',
    plannedPhase: 'Planned for Prototype Auth & RBAC Module',
  },
  {
    key: '/settings',
    label: 'Settings',
    href: '/settings',
    group: 'administration',
    implemented: false,
    icon: <SettingOutlined />,
    description: 'Tenant workspace preferences and security policies.',
    plannedPhase: 'Planned for Prototype Configuration Module',
  },
];

export function findNavItemByPath(pathname: string): NavItemWithIcon | undefined {
  const exact = NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) return exact;
  return NAV_ITEMS.find((item) => pathname.startsWith(`${item.href}/`));
}
