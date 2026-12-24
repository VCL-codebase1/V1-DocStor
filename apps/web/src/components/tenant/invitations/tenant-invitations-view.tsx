'use client';

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { App, Button, Card, Input, Select } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { EmployeeInvitationWizard } from '@/components/tenant/invitations/employee-invitation-wizard';
import { InvitationDetailModal } from '@/components/tenant/invitations/invitation-detail-modal';
import { InvitationsTable } from '@/components/tenant/invitations/invitations-table';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useTenantInvitations } from '@/hooks/tenant/use-tenant-invitations';
import { UI_COLORS } from '@/theme/brand-theme';

export function TenantInvitationsView() {
  const { message } = App.useApp();
  const vm = useTenantInvitations();

  return (
    <div className="space-y-4">
      <PageHeader
        refresh={[vm.query]}
        title="Invitations"
        description="Track employee onboarding invitations, email delivery outcomes, resends, and revocations."
        actions={
          vm.canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => vm.setInviteOpen(true)}>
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
            value={vm.search}
            onChange={(e) => {
              vm.setSearch(e.target.value);
              vm.setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            allowClear
            placeholder="Status"
            value={vm.status}
            onChange={(v) => {
              vm.setStatus(v);
              vm.setPage(1);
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

        {vm.query.isError ? (
          <ErrorState
            title="Unable to load invitations"
            description={
              vm.query.error instanceof Error ? vm.query.error.message : 'Unexpected error.'
            }
            onRetry={() => void vm.query.refetch()}
          />
        ) : (
          <InvitationsTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            canCreate={vm.canCreate}
            canRevoke={vm.canRevoke}
            resending={vm.resendMutation.isPending}
            onPageChange={vm.setPage}
            onInspect={vm.setInspected}
            onResend={(id) => vm.resendMutation.mutate(id)}
            onRevoke={vm.setRevokeTarget}
          />
        )}
      </Card>

      <InvitationDetailModal invitation={vm.inspected} onClose={() => vm.setInspected(null)} />

      <LifecycleReasonModal
        open={vm.revokeTarget !== null}
        title={
          vm.revokeTarget ? `Revoke invitation for ${vm.revokeTarget.email}` : 'Revoke invitation'
        }
        placeholder="Reason for revoking this invitation..."
        okText="Revoke invitation"
        danger
        confirmLoading={vm.revokeMutation.isPending}
        onCancel={() => vm.setRevokeTarget(null)}
        onConfirm={(reason) => {
          if (!vm.revokeTarget) return;
          vm.revokeMutation.mutate({ invitationId: vm.revokeTarget.id, reason });
        }}
      />

      <EmployeeInvitationWizard open={vm.inviteOpen} onClose={() => vm.setInviteOpen(false)} />

      <StepUpMfaModal
        open={vm.stepUpOpen}
        onCancel={() => vm.setStepUpOpen(false)}
        onVerified={() => {
          vm.setStepUpOpen(false);
          message.success('Identity verified. Please retry your action.');
        }}
      />
    </div>
  );
}
