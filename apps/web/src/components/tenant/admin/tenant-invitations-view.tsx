'use client';

import { useState } from 'react';
import { EyeOutlined, PlusOutlined, RedoOutlined, SearchOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  type TableColumnsType,
} from 'antd';
import type { TenantInvitationItem } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { EmployeeInvitationWizard } from '@/components/tenant/admin/employee-invitation-wizard';
import {
  DeliveryStatusTag,
  formatDateShort,
  OrgStatusTag,
} from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  fetchTenantInvitations,
  resendTenantInvitation,
  revokeTenantInvitation,
} from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

export function TenantInvitationsView() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const {
    tenantId,
    userProfileId,
    hasPermission,
    getAccessToken,
    handleApiError,
    stepUpOpen,
    setStepUpOpen,
  } = useTenantApi();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'pending' | 'accepted' | 'expired' | 'revoked' | undefined>(
    undefined,
  );
  const [page, setPage] = useState(1);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inspected, setInspected] = useState<TenantInvitationItem | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<TenantInvitationItem | null>(null);
  const [reason, setReason] = useState('');

  const canCreate = hasPermission('membership:invite', 'invitation:manage');
  const canRevoke = hasPermission('invitation:manage', 'membership:invite');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'invitations', { page, search, status }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchTenantInvitations(token, tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        status,
      });
    },
  });

  const resendMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      const token = await getAccessToken();
      return resendTenantInvitation(token, tenantId!, invitationId);
    },
    onSuccess: (res) => {
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Invitation resent.');
      } else {
        message.warning(res.deliveryError ?? `Resend recorded with status: ${res.deliveryStatus}`);
      }
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to resend invitation.'),
  });

  const revokeMutation = useMutation({
    mutationFn: async (params: { invitationId: string; reason: string }) => {
      const token = await getAccessToken();
      return revokeTenantInvitation(token, tenantId!, params.invitationId, params.reason);
    },
    onSuccess: () => {
      message.success('Invitation revoked.');
      setRevokeTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to revoke invitation.'),
  });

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
          <Button size="small" icon={<EyeOutlined />} onClick={() => setInspected(inv)}>
            View
          </Button>
          {canCreate && inv.status === 'pending' ? (
            <Button
              size="small"
              icon={<RedoOutlined />}
              loading={resendMutation.isPending}
              onClick={() => resendMutation.mutate(inv.id)}
            >
              Resend
            </Button>
          ) : null}
          {canRevoke && inv.status === 'pending' ? (
            <Button
              size="small"
              danger
              onClick={() => {
                setRevokeTarget(inv);
                setReason('');
              }}
            >
              Revoke
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Invitations"
        description="Track employee onboarding invitations, email delivery outcomes, resends, and revocations."
        actions={
          canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setInviteOpen(true)}>
              Invite employee
            </Button>
          ) : null
        }
      />

      <AdministrationTabs />

      <Card style={{ borderColor: UI_COLORS.border }}>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search by recipient name or email..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            allowClear
            placeholder="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            className="w-full sm:w-40"
            options={[
              { value: 'pending', label: 'Pending' },
              { value: 'accepted', label: 'Accepted' },
              { value: 'expired', label: 'Expired' },
              { value: 'revoked', label: 'Revoked' },
            ]}
          />
        </div>

        {query.isError ? (
          <ErrorState
            title="Unable to load invitations"
            description={query.error instanceof Error ? query.error.message : 'Unexpected error.'}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <Table<TenantInvitationItem>
            rowKey="id"
            loading={query.isLoading}
            columns={columns}
            dataSource={query.data?.items ?? []}
            scroll={{ x: 880 }}
            size="middle"
            pagination={{
              current: page,
              pageSize: 20,
              total: query.data?.total ?? 0,
              onChange: setPage,
            }}
          />
        )}
      </Card>

      <Modal
        open={inspected !== null}
        onCancel={() => setInspected(null)}
        footer={null}
        maskClosable={false}
        keyboard={false}
        width={620}
        title="Invitation details"
      >
        {inspected ? (
          <div className="space-y-4">
            {inspected.deliveryError ? (
              <Alert type="warning" showIcon title={inspected.deliveryError} />
            ) : null}
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Recipient">
                {inspected.invitedDisplayName ?? '—'} ({inspected.email})
              </Descriptions.Item>
              <Descriptions.Item label="Membership type">
                {inspected.membershipType.replace(/_/g, ' ')}
              </Descriptions.Item>
              <Descriptions.Item label="Status">
                <OrgStatusTag status={inspected.status} />
              </Descriptions.Item>
              <Descriptions.Item label="Email delivery">
                <DeliveryStatusTag status={inspected.deliveryStatus} /> (
                {inspected.deliveryAttempts} attempt{inspected.deliveryAttempts === 1 ? '' : 's'})
              </Descriptions.Item>
              <Descriptions.Item label="Invited by">
                {inspected.invitedByDisplayName}
              </Descriptions.Item>
              <Descriptions.Item label="Expires">
                {formatDateShort(inspected.expiresAt)}
              </Descriptions.Item>
            </Descriptions>

            <div>
              <div className="mb-1.5 text-[12px] font-semibold">Assigned roles</div>
              <Space wrap>
                {inspected.roleAssignments.map((ra) => (
                  <Tag key={`${ra.roleId}-${ra.scopeType}-${ra.companyId ?? 'all'}`} color="gold">
                    {ra.roleName} ({ra.scopeType}
                    {ra.companyName ? `: ${ra.companyName}` : ''}
                    {ra.departmentName ? ` / ${ra.departmentName}` : ''})
                  </Tag>
                ))}
              </Space>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={revokeTarget !== null}
        onCancel={() => setRevokeTarget(null)}
        title={revokeTarget ? `Revoke invitation for ${revokeTarget.email}` : 'Revoke invitation'}
        maskClosable={false}
        keyboard={false}
        okText="Revoke invitation"
        okButtonProps={{ danger: true, disabled: reason.trim().length < 3 }}
        confirmLoading={revokeMutation.isPending}
        onOk={() => {
          if (!revokeTarget) return;
          revokeMutation.mutate({ invitationId: revokeTarget.id, reason: reason.trim() });
        }}
      >
        <Input.TextArea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for revoking this invitation..."
        />
      </Modal>

      <EmployeeInvitationWizard open={inviteOpen} onClose={() => setInviteOpen(false)} />

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Identity verified. Please retry your action.');
        }}
      />
    </div>
  );
}
