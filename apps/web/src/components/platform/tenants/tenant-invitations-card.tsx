'use client';

import { Button, Card, Table } from 'antd';
import type { PlatformInvitationItem } from '@v1-docstor/contracts';
import {
  DeliveryStatusTag,
  formatUtcTimestamp,
  InvitationAcceptanceTag,
} from '@/components/platform/platform-badges';

interface TenantInvitationsCardProps {
  invitations: PlatformInvitationItem[];
  resending: boolean;
  onResend: (invitationId: string) => void;
  onRequestRevoke: (invitationId: string) => void;
}

export function TenantInvitationsCard({
  invitations,
  resending,
  onResend,
  onRequestRevoke,
}: TenantInvitationsCardProps) {
  return (
    <Card title="Tenant Onboarding Invitations" className="border-[#E8E4DD]">
      <Table<PlatformInvitationItem>
        rowKey="id"
        pagination={false}
        dataSource={invitations}
        scroll={{ x: 820 }}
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
          { title: 'Role', dataIndex: 'intendedRole' },
          {
            title: 'Acceptance',
            dataIndex: 'status',
            render: (status: string) => <InvitationAcceptanceTag status={status} />,
          },
          {
            title: 'Email Delivery',
            render: (_, row) => (
              <div>
                <DeliveryStatusTag status={row.deliveryStatus} />
                {row.deliveryError ? (
                  <div className="mt-1 text-[11px] text-[#B91C1C]">{row.deliveryError}</div>
                ) : null}
              </div>
            ),
          },
          {
            title: 'Expires',
            dataIndex: 'expiresAt',
            render: (iso: string) => formatUtcTimestamp(iso),
          },
          {
            title: 'Actions',
            render: (_, row) =>
              row.status === 'pending' ? (
                <div className="flex gap-2">
                  <Button size="small" loading={resending} onClick={() => onResend(row.id)}>
                    Resend
                  </Button>
                  <Button size="small" danger onClick={() => onRequestRevoke(row.id)}>
                    Revoke
                  </Button>
                </div>
              ) : (
                <span className="text-[12px] text-[#5F5F5F]">Closed</span>
              ),
          },
        ]}
      />
    </Card>
  );
}
