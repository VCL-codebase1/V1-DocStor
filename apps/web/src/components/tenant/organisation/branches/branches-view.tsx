'use client';

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Input, Select } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { BranchesTable } from '@/components/tenant/organisation/branches/branches-table';
import { CreateBranchModal } from '@/components/tenant/organisation/branches/create-branch-modal';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { OrganisationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useBranches } from '@/hooks/tenant/use-branches';

export function BranchesView() {
  const vm = useBranches();

  return (
    <div>
      <PageHeader
        refresh={[vm.query]}
        title="Branches"
        description="Operational offices, laboratories, warehouses and site locations."
        actions={
          vm.canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => vm.setCreateOpen(true)}>
              New branch
            </Button>
          ) : null
        }
      />

      <OrganisationTabs />

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap gap-3">
          <Select
            allowClear
            placeholder="Filter by company"
            style={{ width: 240 }}
            value={vm.companyFilter}
            onChange={(v) => {
              vm.setCompanyFilter(v);
              vm.setPage(1);
            }}
            options={vm.companies.map((c) => ({ value: c.id, label: c.displayName }))}
          />
          <Input
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search branches..."
            value={vm.search}
            onChange={(e) => {
              vm.setSearch(e.target.value);
              vm.setPage(1);
            }}
            style={{ width: 260 }}
            allowClear
          />
        </div>

        {vm.query.isError ? (
          <ErrorState onRetry={() => void vm.query.refetch()} />
        ) : (
          <BranchesTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            canManageLifecycle={vm.canManageLifecycle}
            onPageChange={vm.setPage}
            onLifecycleAction={(branch, action) => vm.setLifecycleTarget({ branch, action })}
          />
        )}
      </Card>

      <CreateBranchModal
        open={vm.createOpen}
        companies={vm.companies}
        confirmLoading={vm.createMutation.isPending}
        onCancel={() => vm.setCreateOpen(false)}
        onSubmit={(vals) => vm.createMutation.mutate(vals)}
      />

      <LifecycleReasonModal
        open={Boolean(vm.lifecycleTarget)}
        title={vm.lifecycleTarget ? `Update ${vm.lifecycleTarget.branch.name}` : ''}
        placeholder="Reason for status change..."
        danger={vm.lifecycleTarget?.action === 'archive'}
        confirmLoading={vm.lifecycleMutation.isPending}
        onCancel={() => vm.setLifecycleTarget(null)}
        onConfirm={(reason) => {
          if (!vm.lifecycleTarget) return;
          vm.lifecycleMutation.mutate({
            id: vm.lifecycleTarget.branch.id,
            action: vm.lifecycleTarget.action,
            reason,
          });
        }}
      />

      <StepUpMfaModal
        open={vm.stepUpOpen}
        onCancel={() => vm.setStepUpOpen(false)}
        onVerified={() => vm.setStepUpOpen(false)}
      />
    </div>
  );
}
