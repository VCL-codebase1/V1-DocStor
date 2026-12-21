'use client';

import Link from 'next/link';
import { CopyOutlined } from '@ant-design/icons';
import { Button, Space, Table, Tag, type TableColumnsType } from 'antd';
import type { RoleSummaryItem } from '@v1-docstor/contracts';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface RolesTableProps {
  items: RoleSummaryItem[];
  loading: boolean;
  page: number;
  total: number;
  canCreate: boolean;
  canArchive: boolean;
  onPageChange: (page: number) => void;
  onDuplicate: (role: RoleSummaryItem) => void;
  onArchive: (role: RoleSummaryItem) => void;
}

export function RolesTable({
  items,
  loading,
  page,
  total,
  canCreate,
  canArchive,
  onPageChange,
  onDuplicate,
  onArchive,
}: RolesTableProps) {
  const columns: TableColumnsType<RoleSummaryItem> = [
    {
      title: 'Role',
      key: 'name',
      render: (_, r) => (
        <div>
          <Link href={`/administration/roles/${r.id}`} className="font-semibold">
            {r.name}
          </Link>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            <code>{r.code}</code>
          </div>
        </div>
      ),
    },
    {
      title: 'Type',
      dataIndex: 'isSystemTemplate',
      width: 140,
      render: (isSystem: boolean) =>
        isSystem ? <Tag color="gold">System template</Tag> : <Tag color="blue">Custom</Tag>,
    },
    {
      title: 'Allowed scopes',
      dataIndex: 'allowedScopes',
      render: (scopes: string[]) => (
        <Space size={4} wrap>
          {scopes.map((s) => (
            <Tag key={s}>{s}</Tag>
          ))}
        </Space>
      ),
    },
    { title: 'Permissions', dataIndex: 'permissionCount', width: 110, align: 'right' },
    { title: 'Assignments', dataIndex: 'activeAssignmentCount', width: 110, align: 'right' },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (s: string) => <OrgStatusTag status={s} />,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 240,
      render: (_, r) => (
        <Space size="small" wrap>
          <Link href={`/administration/roles/${r.id}`}>
            <Button size="small">{r.isSystemTemplate ? 'Inspect' : 'Edit'}</Button>
          </Link>
          {canCreate ? (
            <Button size="small" icon={<CopyOutlined />} onClick={() => onDuplicate(r)}>
              Duplicate
            </Button>
          ) : null}
          {canArchive && !r.isSystemTemplate && r.status === 'active' ? (
            <Button size="small" danger onClick={() => onArchive(r)}>
              Archive
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Table<RoleSummaryItem>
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
