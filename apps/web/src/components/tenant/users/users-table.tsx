'use client';

import Link from 'next/link';
import { Button, Space, Table, Tag, type TableColumnsType } from 'antd';
import type { TenantMembershipSummaryItem } from '@v1-docstor/contracts';
import { formatDateShort, OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface UsersTableProps {
  items: TenantMembershipSummaryItem[];
  loading: boolean;
  page: number;
  total: number;
  onPageChange: (page: number) => void;
}

export function UsersTable({ items, loading, page, total, onPageChange }: UsersTableProps) {
  const columns: TableColumnsType<TenantMembershipSummaryItem> = [
    {
      title: 'Member',
      key: 'member',
      render: (_, m) => (
        <div>
          <Link href={`/administration/users/${m.id}`} className="font-semibold">
            {m.displayName}
          </Link>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            {m.email ?? '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Companies',
      key: 'companies',
      render: (_, m) =>
        m.companies.length === 0 ? (
          <span style={{ color: UI_COLORS.textSecondary }}>No company assigned</span>
        ) : (
          <Space size={4} wrap>
            {m.companies.slice(0, 2).map((c) => (
              <Tag key={c.id}>{c.name}</Tag>
            ))}
            {m.companies.length > 2 ? <Tag>+{m.companies.length - 2}</Tag> : null}
          </Space>
        ),
    },
    {
      title: 'Departments',
      key: 'departments',
      render: (_, m) => (
        <Space size={4} wrap>
          {m.departments.map((d) => (
            <Tag key={d.id}>
              {d.companyId ? '' : 'Group / '}
              {d.name}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: 'Roles',
      key: 'roles',
      render: (_, m) =>
        m.roles.length === 0 ? (
          <span style={{ color: UI_COLORS.textSecondary }}>None</span>
        ) : (
          <Space size={4} wrap>
            {m.roles.slice(0, 2).map((r) => (
              <Tag key={`${r.id}-${r.scopeType}`} color="gold">
                {r.name}
              </Tag>
            ))}
            {m.roles.length > 2 ? <Tag>+{m.roles.length - 2}</Tag> : null}
          </Space>
        ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (s: string) => <OrgStatusTag status={s} />,
    },
    {
      title: 'Last login',
      dataIndex: 'lastLoginAt',
      width: 120,
      render: (val: string | null) => formatDateShort(val),
    },
    {
      title: 'Manage',
      key: 'manage',
      width: 90,
      render: (_, m) => (
        <Link href={`/administration/users/${m.id}`}>
          <Button size="small">Open</Button>
        </Link>
      ),
    },
  ];

  return (
    <Table<TenantMembershipSummaryItem>
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={items}
      scroll={{ x: 860 }}
      size="middle"
      pagination={{ current: page, pageSize: 20, total, onChange: onPageChange }}
    />
  );
}
