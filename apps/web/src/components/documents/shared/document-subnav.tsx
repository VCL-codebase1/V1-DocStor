'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Tabs } from 'antd';

export function DocumentSubnav({ returnTo }: { returnTo?: string }) {
  const pathname = usePathname();
  const activeKey = pathname.startsWith('/documents/libraries')
    ? '/documents/libraries'
    : pathname.startsWith('/documents/new')
      ? '/documents/new'
      : '/documents';

  return (
    <Tabs
      activeKey={activeKey}
      className="mb-4"
      items={[
        { key: '/documents', label: <Link href="/documents">All Documents</Link> },
        {
          key: '/documents/libraries',
          label: (
            <Link href={{ pathname: '/documents/libraries', query: { returnTo } }}>Libraries</Link>
          ),
        },
        {
          key: '/documents/new',
          label: (
            <Link href={{ pathname: '/documents/new', query: { returnTo } }}>
              Register Document
            </Link>
          ),
        },
      ]}
    />
  );
}
