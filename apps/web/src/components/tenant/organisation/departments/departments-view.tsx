'use client';

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Input, Select } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { CreateDepartmentModal } from '@/components/tenant/organisation/departments/create-department-modal';
import { DepartmentsTable } from '@/components/tenant/organisation/departments/departments-table';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { OrganisationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useDepartments } from '@/hooks/tenant/use-departments';

export function DepartmentsView() {
  const vm = useDepartments();

  return (
    <div>
      <PageHeader
        refresh={[vm.query]}
        title="Departments"
        description="Manage group departments and departments within individual companies."
        actions={
          vm.canCreate ? (
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => {
                vm.setEditing(null);
                vm.setCreateOpen(true);
              }}
            >
              New department
            </Button>
          ) : null
        }
      />

      <OrganisationTabs />

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap gap-3">
          <Select
            allowClear
            placeholder="Filter by department owner"
            style={{ width: 240 }}
            value={vm.companyFilter}
            onChange={(v) => {
              vm.setCompanyFilter(v);
              vm.setPage(1);
            }}
            options={[
              { value: 'group', label: 'Group departments' },
              ...vm.companies.map((c) => ({ value: c.id, label: c.displayName })),
            ]}
          />
          <Input
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search departments..."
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
          <DepartmentsTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            onEdit={
              vm.canUpdate
                ? (row) => {
                    vm.setCreateOpen(false);
                    vm.setEditing(row);
                  }
                : undefined
            }
            canManageLifecycle={vm.canManageLifecycle}
            onPageChange={vm.setPage}
            onLifecycleAction={(department, action) =>
              vm.setLifecycleTarget({ department, action })
            }
          />
        )}
      </Card>

      <CreateDepartmentModal
        key={vm.editing?.id ?? 'new'}
        editing={vm.editing}
        open={vm.createOpen || !!vm.editing}
        companies={vm.companies}
        confirmLoading={vm.createMutation.isPending || vm.updateMutation.isPending}
        onCancel={() => {
          vm.setCreateOpen(false);
          vm.setEditing(null);
        }}
        onSubmit={(vals) =>
          vm.editing ? vm.updateMutation.mutate(vals) : vm.createMutation.mutate(vals)
        }
      />

      <LifecycleReasonModal
        open={Boolean(vm.lifecycleTarget)}
        title={vm.lifecycleTarget ? `Update ${vm.lifecycleTarget.department.name}` : ''}
        placeholder="Reason for status change..."
        danger={vm.lifecycleTarget?.action === 'archive'}
        confirmLoading={vm.lifecycleMutation.isPending}
        onCancel={() => vm.setLifecycleTarget(null)}
        onConfirm={(reason) => {
          if (!vm.lifecycleTarget) return;
          vm.lifecycleMutation.mutate({
            id: vm.lifecycleTarget.department.id,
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
