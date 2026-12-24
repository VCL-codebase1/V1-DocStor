'use client';

import Link from 'next/link';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { App, Button, Skeleton } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { AssignCompanyModal } from '@/components/tenant/users/assign-company-modal';
import { AssignDepartmentModal } from '@/components/tenant/users/assign-department-modal';
import { AssignRoleModal } from '@/components/tenant/users/assign-role-modal';
import { MembershipMetadataCard } from '@/components/tenant/users/membership-metadata-card';
import { MembershipOrgPlacementsCard } from '@/components/tenant/users/membership-org-placements-card';
import { MembershipRolesCard } from '@/components/tenant/users/membership-roles-card';
import { useMembershipDetail } from '@/hooks/tenant/use-memberships-detail';

export function UserMembershipDetailView({ membershipId }: { membershipId: string }) {
  const { message } = App.useApp();
  const vm = useMembershipDetail(membershipId);

  if (vm.detailQuery.isLoading) {
    return (
      <div>
        <AdministrationTabs />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (vm.detailQuery.isError || !vm.detailQuery.data) {
    return (
      <div>
        <AdministrationTabs />
        <ErrorState
          title="Unable to load member details"
          description={
            vm.detailQuery.error instanceof Error
              ? vm.detailQuery.error.message
              : 'Unexpected error.'
          }
          onRetry={() => void vm.detailQuery.refetch()}
        />
      </div>
    );
  }

  const member = vm.detailQuery.data;

  return (
    <div className="space-y-5">
      <PageHeader
        refresh={[vm.detailQuery]}
        title={member.displayName}
        description={member.email ?? 'Member account'}
        actions={
          <>
            <Link href="/administration/users">
              <Button icon={<ArrowLeftOutlined />}>Back to users</Button>
            </Link>
            <OrgStatusTag status={member.status} />
            {vm.canManageLifecycle && member.status === 'active' ? (
              <Button onClick={() => vm.setLifecycleAction('suspend')}>Suspend</Button>
            ) : null}
            {vm.canManageLifecycle && member.status === 'suspended' ? (
              <Button type="primary" onClick={() => vm.setLifecycleAction('reactivate')}>
                Reactivate
              </Button>
            ) : null}
            {vm.canManageLifecycle && member.status !== 'revoked' ? (
              <Button danger onClick={() => vm.setLifecycleAction('revoke')}>
                Revoke membership
              </Button>
            ) : null}
          </>
        }
      />

      <AdministrationTabs />

      <MembershipMetadataCard
        member={member}
        canUpdate={vm.canUpdate}
        saving={vm.updateMetaMutation.isPending}
        onSave={(vals) => vm.updateMetaMutation.mutate(vals)}
      />

      <MembershipOrgPlacementsCard
        groupDepartments={member.groupDepartments}
        companyMemberships={member.companyMemberships}
        canAssignScope={vm.canAssignScope}
        onAddCompany={() => vm.setCompanyModalOpen(true)}
        onAddDepartment={() => vm.setDeptModalOpen(true)}
        onRemoveCompany={(id) => vm.removeCompanyMutation.mutate(id)}
        onRemoveDepartment={(id) => vm.removeDeptMutation.mutate(id)}
      />

      <MembershipRolesCard
        roleAssignments={member.roleAssignments}
        canAssignRoles={vm.canAssignRoles}
        onAssignRole={() => vm.setRoleModalOpen(true)}
        onRevokeRole={(id) => vm.setRevokeRoleTarget(id)}
      />

      <LifecycleReasonModal
        open={vm.lifecycleAction !== null}
        title={`Confirm membership ${vm.lifecycleAction ?? ''}`}
        description="Provide a reason for the immutable audit log. The last active eligible Tenant Administrator cannot be suspended or revoked."
        placeholder="Reason for this status change..."
        danger={vm.lifecycleAction !== 'reactivate'}
        confirmLoading={vm.lifecycleMutation.isPending}
        onCancel={() => vm.setLifecycleAction(null)}
        onConfirm={(reason) => {
          if (!vm.lifecycleAction) return;
          vm.lifecycleMutation.mutate({ action: vm.lifecycleAction, reason });
        }}
      />

      <AssignCompanyModal
        open={vm.companyModalOpen}
        companies={vm.companies}
        loading={vm.addCompanyMutation.isPending}
        onCancel={() => vm.setCompanyModalOpen(false)}
        onSubmit={(v) => vm.addCompanyMutation.mutate(v)}
      />

      <AssignDepartmentModal
        open={vm.deptModalOpen}
        companies={vm.companies}
        departments={vm.departments}
        loading={vm.addDeptMutation.isPending}
        onCancel={() => vm.setDeptModalOpen(false)}
        onSubmit={(v) => vm.addDeptMutation.mutate(v)}
      />

      <AssignRoleModal
        open={vm.roleModalOpen}
        roles={vm.roles}
        companies={vm.companies}
        departments={vm.departments}
        loading={vm.addRoleMutation.isPending}
        onCancel={() => vm.setRoleModalOpen(false)}
        onSubmit={(v) => vm.addRoleMutation.mutate(v)}
      />

      <LifecycleReasonModal
        open={vm.revokeRoleTarget !== null}
        title="Revoke role assignment"
        placeholder="Reason for revoking this role assignment..."
        okText="Revoke role"
        danger
        confirmLoading={vm.revokeRoleMutation.isPending}
        onCancel={() => vm.setRevokeRoleTarget(null)}
        onConfirm={(reason) => {
          if (!vm.revokeRoleTarget) return;
          vm.revokeRoleMutation.mutate({ assignmentId: vm.revokeRoleTarget, reason });
        }}
      />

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
