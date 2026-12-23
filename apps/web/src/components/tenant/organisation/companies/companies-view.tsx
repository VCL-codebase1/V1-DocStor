'use client';

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Input, Select } from 'antd';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { CompaniesTable } from '@/components/tenant/organisation/companies/companies-table';
import { CreateCompanyModal } from '@/components/tenant/organisation/companies/create-company-modal';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { OrganisationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useCompanies } from '@/hooks/tenant/use-companies';

export function CompaniesView() {
  const vm = useCompanies();

  return (
    <div>
      <PageHeader
        refresh={[vm.query]}
        title="Organisation"
        description="Manage companies, subsidiary hierarchies, departments and operational branches."
        actions={
          vm.canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => vm.setCreateOpen(true)}>
              New company
            </Button>
          ) : null
        }
      />

      <OrganisationTabs />

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search companies by name or code..."
            value={vm.search}
            onChange={(e) => {
              vm.setSearch(e.target.value);
              vm.setPage(1);
            }}
            style={{ width: 280 }}
            allowClear
          />
          <Select
            placeholder="Status"
            allowClear
            style={{ width: 160 }}
            value={vm.status}
            onChange={(v) => {
              vm.setStatus(v);
              vm.setPage(1);
            }}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>

        {vm.query.isError ? (
          <ErrorState onRetry={() => void vm.query.refetch()} />
        ) : (
          <CompaniesTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            canManageLifecycle={vm.canManageLifecycle}
            onPageChange={vm.setPage}
            onLifecycleAction={(company, action) => vm.setLifecycleTarget({ company, action })}
          />
        )}
      </Card>

      <CreateCompanyModal
        open={vm.createOpen}
        allCompanies={vm.allCompanies}
        confirmLoading={vm.createMutation.isPending}
        onCancel={() => vm.setCreateOpen(false)}
        onSubmit={(vals) => vm.createMutation.mutate(vals)}
      />

      <LifecycleReasonModal
        open={Boolean(vm.lifecycleTarget)}
        title={
          vm.lifecycleTarget
            ? `${vm.lifecycleTarget.action.charAt(0).toUpperCase() + vm.lifecycleTarget.action.slice(1)} ${vm.lifecycleTarget.company.displayName}`
            : ''
        }
        description="Historical memberships, roles, and audit records are always preserved."
        placeholder="Enter reason for this status change..."
        danger={vm.lifecycleTarget?.action === 'archive'}
        confirmLoading={vm.lifecycleMutation.isPending}
        onCancel={() => vm.setLifecycleTarget(null)}
        onConfirm={(reason) => {
          if (!vm.lifecycleTarget) return;
          vm.lifecycleMutation.mutate({
            companyId: vm.lifecycleTarget.company.id,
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
