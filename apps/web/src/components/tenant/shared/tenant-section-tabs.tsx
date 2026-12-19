'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tabs } from 'antd';

export function OrganisationTabs() {
  const pathname = usePathname();
  const activeKey = pathname.startsWith('/organisation/departments')
    ? '/organisation/departments'
    : pathname.startsWith('/organisation/branches')
      ? '/organisation/branches'
      : '/organisation/companies';

  return (
    <Tabs
      activeKey={activeKey}
      className="mb-4"
      items={[
        {
          key: '/organisation/companies',
          label: <Link href="/organisation/companies">Companies</Link>,
        },
        {
          key: '/organisation/departments',
          label: <Link href="/organisation/departments">Departments</Link>,
        },
        {
          key: '/organisation/branches',
          label: <Link href="/organisation/branches">Branches</Link>,
        },
      ]}
    />
  );
}

export function AdministrationTabs() {
  const pathname = usePathname();
  const activeKey = pathname.startsWith('/administration/roles')
    ? '/administration/roles'
    : pathname.startsWith('/administration/invitations')
      ? '/administration/invitations'
      : pathname.startsWith('/administration/audit')
        ? '/administration/audit'
        : pathname.startsWith('/administration/users')
          ? '/administration/users'
          : '/administration';

  return (
    <Tabs
      activeKey={activeKey}
      className="mb-4"
      items={[
        { key: '/administration', label: <Link href="/administration">Overview</Link> },
        { key: '/administration/users', label: <Link href="/administration/users">Users</Link> },
        { key: '/administration/roles', label: <Link href="/administration/roles">Roles</Link> },
        {
          key: '/administration/invitations',
          label: <Link href="/administration/invitations">Invitations</Link>,
        },
        {
          key: '/administration/audit',
          label: <Link href="/administration/audit">Audit Log</Link>,
        },
      ]}
    />
  );
}
