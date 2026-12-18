'use client';

import { ReloadOutlined, StopOutlined } from '@ant-design/icons';
import { Button, Table, Tag } from 'antd';
import type { PlatformInvitationItem } from '@v1-docstor/contracts';
import {
  DeliveryStatusTag,
  formatUtcTimestamp,
  InvitationAcceptanceTag,
} from '@/components/platform/platform-badges';

interface InvitationsTableProps {
  items: PlatformInvitationItem[];
  loading: boolean;
  page: number;
  pageSize: number;
  total: number;
  resending: boolean;
  onPageChange: (page: number, pageSize: number) => void;
  onResend: (invitationId: string) => void;
  onRequestRevoke: (invitationId: string) => void;
}

export function InvitationsTable({
  items,
  loading,
  page,
  pageSize,
  total,
  resending,
  onPageChange,
  onResend,
  onRequestRevoke,
}: InvitationsTableProps) {
  return (
    <Table<PlatformInvitationItem>
      rowKey="id"
      loading={loading}
      dataSource={items}
      scroll={{ x: 1000 }}
      pagination={{
        current: page,
        pageSize,
        total,
        onChange: onPageChange,
      }}
      columns={[
        {
          title: 'Recipient',
          render: (_, row) => (
            <div>
              <div className="font-semibold text-[#29251F]">
                {row.invitedDisplayName ?? row.emailNormalized}
              </div>
              <div className="text-[12px] text-[#5F5F5F]">{row.emailNormalized}</div>
            </div>
          ),
        },
        {
          title: 'Scope & Target',
          render: (_, row) => (
            <div>
              <Tag color={row.scope === 'platform' ? 'purple' : 'blue'}>
                {row.scope === 'platform' ? 'Platform' : 'Tenant'}
              </Tag>
              <div className="mt-1 text-[12px] text-[#5F5F5F]">
                {row.tenantName ?? 'Platform Operations Console'} · <code>{row.intendedRole}</code>
              </div>
            </div>
          ),
        },
        {
          title: 'Acceptance',
          dataIndex: 'status',
          render: (s: string) => <InvitationAcceptanceTag status={s} />,
        },
        {
          title: 'Email Delivery',
          render: (_, row) => (
            <div>
              <DeliveryStatusTag status={row.deliveryStatus} />
              <div className="mt-1 text-[11px] text-[#5F5F5F]">
                Attempts: {row.deliveryAttempts}
              </div>
              {row.deliveryError ? (
                <div className="text-[11px] text-[#B91C1C]">{row.deliveryError}</div>
              ) : null}
            </div>
          ),
        },
        {
          title: 'Issued / Expires',
          render: (_, row) => (
            <div className="text-[12px] text-[#5F5F5F]">
              <div>By: {row.invitedByDisplayName}</div>
              <div>Exp: {formatUtcTimestamp(row.expiresAt)}</div>
            </div>
          ),
        },
        {
          title: 'Actions',
          render: (_, row) =>
            row.status === 'pending' ? (
              <div className="flex gap-2">
                <Button
                  size="small"
                  icon={<ReloadOutlined />}
                  loading={resending}
                  onClick={() => onResend(row.id)}
                >
                  Resend
                </Button>
                <Button
                  size="small"
                  danger
                  icon={<StopOutlined />}
                  onClick={() => onRequestRevoke(row.id)}
                >
                  Revoke
                </Button>
              </div>
            ) : (
              <span className="text-[12px] text-[#5F5F5F]">No action available</span>
            ),
        },
      ]}
    />
  );
}
