'use client';

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { App, Button, Card, Input, Select } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { CreateRoleModal, DuplicateRoleModal } from '@/components/tenant/roles/role-form-modals';
import { RolesTable } from '@/components/tenant/roles/roles-table';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useRolesDirectory } from '@/hooks/tenant/use-roles';
import { UI_COLORS } from '@/theme/brand-theme';

export function RolesDirectoryView() {
  const { message } = App.useApp();
  const vm = useRolesDirectory();

  return (
    <div className="space-y-4">
      <PageHeader
        refresh={[vm.query]}
        title="Roles & Permissions"
        description="System role templates are protected from direct edits; duplicate any template to create a custom tenant role."
        actions={
          vm.canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => vm.setCreateOpen(true)}>
              New custom role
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
            placeholder="Search roles by name or code..."
            value={vm.search}
            onChange={(e) => {
              vm.setSearch(e.target.value);
              vm.setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            value={vm.typeFilter}
            onChange={(v) => {
              vm.setTypeFilter(v);
              vm.setPage(1);
            }}
            className="w-full sm:w-44"
            options={[
              { value: 'all', label: 'All role types' },
              { value: 'system', label: 'System templates' },
              { value: 'custom', label: 'Custom roles' },
            ]}
          />
        </div>

        {vm.query.isError ? (
          <ErrorState
            title="Unable to load roles"
            description={
              vm.query.error instanceof Error ? vm.query.error.message : 'Unexpected error.'
            }
            onRetry={() => void vm.query.refetch()}
          />
        ) : (
          <RolesTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            canCreate={vm.canCreate}
            canArchive={vm.canArchive}
            onPageChange={vm.setPage}
            onDuplicate={vm.setDuplicateTarget}
            onArchive={vm.setArchiveTarget}
          />
        )}
      </Card>

      <CreateRoleModal
        open={vm.createOpen}
        loading={vm.createMutation.isPending}
        onCancel={() => vm.setCreateOpen(false)}
        onSubmit={(values) => vm.createMutation.mutate(values)}
      />

      <DuplicateRoleModal
        target={vm.duplicateTarget}
        loading={vm.duplicateMutation.isPending}
        onCancel={() => vm.setDuplicateTarget(null)}
        onSubmit={(roleId, values) => vm.duplicateMutation.mutate({ roleId, values })}
      />

      <LifecycleReasonModal
        open={vm.archiveTarget !== null}
        title={vm.archiveTarget ? `Archive "${vm.archiveTarget.name}"` : 'Archive role'}
        description="Archiving prevents new assignments of this role. Provide a reason for the audit record."
        placeholder="Reason for archiving this custom role..."
        okText="Archive role"
        danger
        confirmLoading={vm.archiveMutation.isPending}
        onCancel={() => vm.setArchiveTarget(null)}
        onConfirm={(reason) => {
          if (!vm.archiveTarget) return;
          vm.archiveMutation.mutate({ roleId: vm.archiveTarget.id, reason });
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
