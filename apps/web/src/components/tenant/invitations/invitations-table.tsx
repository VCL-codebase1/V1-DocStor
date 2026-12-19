'use client';

import { EyeOutlined, RedoOutlined } from '@ant-design/icons';
import { Button, Space, Table, Tag, type TableColumnsType } from 'antd';
import type { TenantInvitationItem } from '@v1-docstor/contracts';
import {
  DeliveryStatusTag,
  formatDateShort,
  OrgStatusTag,
} from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface InvitationsTableProps {
  items: TenantInvitationItem[];
  loading: boolean;
  page: number;
  total: number;
  canCreate: boolean;
  canRevoke: boolean;
  resending: boolean;
  onPageChange: (page: number) => void;
  onInspect: (item: TenantInvitationItem) => void;
  onResend: (invitationId: string) => void;
  onRevoke: (item: TenantInvitationItem) => void;
}

export function InvitationsTable({
  items,
  loading,
  page,
  total,
  canCreate,
  canRevoke,
  resending,
  onPageChange,
  onInspect,
  onResend,
  onRevoke,
}: InvitationsTableProps) {
  const columns: TableColumnsType<TenantInvitationItem> = [
    {
      title: 'Recipient',
      key: 'recipient',
      render: (_, inv) => (
        <div>
          <span className="font-semibold">{inv.invitedDisplayName ?? inv.email}</span>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            {inv.email}
          </div>
        </div>
      ),
    },
    {
      title: 'Roles',
      key: 'roles',
      render: (_, inv) => (
        <Space size={4} wrap>
          {inv.roleAssignments.slice(0, 2).map((ra) => (
            <Tag key={`${ra.roleId}-${ra.scopeType}`} color="gold">
              {ra.roleName}
            </Tag>
          ))}
          {inv.roleAssignments.length > 2 ? <Tag>+{inv.roleAssignments.length - 2}</Tag> : null}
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
      title: 'Email delivery',
      dataIndex: 'deliveryStatus',
      width: 160,
      render: (s: string) => <DeliveryStatusTag status={s} />,
    },
    {
      title: 'Expires',
      dataIndex: 'expiresAt',
      width: 120,
      render: (v: string) => formatDateShort(v),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 240,
      render: (_, inv) => (
        <Space size="small" wrap>
          <Button size="small" icon={<EyeOutlined />} onClick={() => onInspect(inv)}>
            View
          </Button>
          {canCreate && inv.status === 'pending' ? (
            <Button
              size="small"
              icon={<RedoOutlined />}
              loading={resending}
              onClick={() => onResend(inv.id)}
            >
              Resend
            </Button>
          ) : null}
          {canRevoke && inv.status === 'pending' ? (
            <Button size="small" danger onClick={() => onRevoke(inv)}>
              Revoke
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Table<TenantInvitationItem>
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={items}
      scroll={{ x: 880 }}
      size="middle"
      pagination={{ current: page, pageSize: 20, total, onChange: onPageChange }}
    />
  );
}
