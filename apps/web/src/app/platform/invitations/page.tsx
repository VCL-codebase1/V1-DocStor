'use client';

import { useState } from 'react';
import { ReloadOutlined, SearchOutlined, StopOutlined } from '@ant-design/icons';
import { App, Button, Card, Input, Select, Table, Tag } from 'antd';
import {
  INVITATION_SCOPES,
  INVITATION_STATUSES,
  type PlatformInvitationItem,
} from '@v1-docstor/contracts';
import {
  DeliveryStatusTag,
  formatUtcTimestamp,
  InvitationAcceptanceTag,
  ReasonConfirmModal,
} from '@/components/platform/platform-badges';
import { usePlatformInvitations, usePlatformMutations } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';

export default function PlatformInvitationsPage() {
  const { message } = App.useApp();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'platform' | 'tenant' | undefined>(undefined);
  const [status, setStatus] = useState<(typeof INVITATION_STATUSES)[number] | undefined>(undefined);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const { data, isLoading } = usePlatformInvitations({
    page,
    pageSize,
    search: search.trim() || undefined,
    scope,
    status,
  });
  const { resendInvitation, revokeInvitation } = usePlatformMutations();

  const handleResend = async (invitationId: string) => {
    try {
      const res = await resendInvitation.mutateAsync(invitationId);
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Invitation resent via Docstor Security email.');
      } else {
        message.warning(`Delivery status: ${res.deliveryStatus}. ${res.deliveryError ?? ''}`);
      }
    } catch (err) {
      message.error(err instanceof ApiRequestError ? err.message : 'Unable to resend invitation.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F]">
          Onboarding Invitations
        </h1>
        <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
          Monitor single-use platform and tenant administrator invitations, separating email
          delivery from account acceptance.
        </p>
      </div>

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search by email or name"
            className="max-w-xs"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="Scope"
            className="w-40"
            value={scope}
            onChange={(v) => {
              setScope(v);
              setPage(1);
            }}
            options={INVITATION_SCOPES.map((s) => ({
              value: s,
              label: s === 'platform' ? 'Platform Admin' : 'Tenant Admin',
            }))}
          />
          <Select
            allowClear
            placeholder="Acceptance status"
            className="w-44"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={INVITATION_STATUSES.map((s) => ({ value: s, label: s }))}
          />
        </div>

        <Table<PlatformInvitationItem>
          rowKey="id"
          loading={isLoading}
          dataSource={data?.items ?? []}
          scroll={{ x: 1000 }}
          pagination={{
            current: page,
            pageSize,
            total: data?.total ?? 0,
            onChange: (nextPage, nextSize) => {
              setPage(nextPage);
              setPageSize(nextSize);
            },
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
                    {row.tenantName ?? 'Platform Operations Console'} ·{' '}
                    <code>{row.intendedRole}</code>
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
                      loading={resendInvitation.isPending}
                      onClick={() => void handleResend(row.id)}
                    >
                      Resend
                    </Button>
                    <Button
                      size="small"
                      danger
                      icon={<StopOutlined />}
                      onClick={() => setRevokeId(row.id)}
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
      </Card>

      <ReasonConfirmModal
        open={revokeId !== null}
        title="Revoke pending invitation"
        description="Revoking prevents future onboarding with this invitation. Provide an audit reason."
        confirmLabel="Revoke invitation"
        danger
        loading={revokeInvitation.isPending}
        onCancel={() => setRevokeId(null)}
        onConfirm={async (reason) => {
          if (!revokeId) return;
          try {
            await revokeInvitation.mutateAsync({ invitationId: revokeId, reason });
            setRevokeId(null);
            message.success('Invitation revoked.');
          } catch (err) {
            message.error(err instanceof ApiRequestError ? err.message : 'Unable to revoke.');
          }
        }}
      />
    </div>
  );
}
