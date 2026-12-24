'use client';

import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Input, Select } from 'antd';
import { TENANT_MEMBERSHIP_STATUSES, type TenantMembershipStatus } from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { EmployeeInvitationWizard } from '@/components/tenant/invitations/employee-invitation-wizard';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { UsersTable } from '@/components/tenant/users/users-table';
import { useMemberships } from '@/hooks/tenant/use-memberships';
import { UI_COLORS } from '@/theme/brand-theme';

export function UsersDirectoryView() {
  const vm = useMemberships();

  return (
    <div className="space-y-4">
      <PageHeader
        refresh={[vm.query]}
        title="Users & Memberships"
        description="Manage tenant members, organisational placements, lifecycle status, and scoped role assignments."
        actions={
          vm.canInvite ? (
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
            placeholder="Search by name, email, or reference..."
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
            onChange={(v: TenantMembershipStatus | undefined) => {
              vm.setStatus(v);
              vm.setPage(1);
            }}
            className="w-full sm:w-40"
            options={TENANT_MEMBERSHIP_STATUSES.map((s) => ({
              value: s,
              label: s.replace(/_/g, ' '),
            }))}
          />
          <Select
            allowClear
            placeholder="Company"
            value={vm.companyId}
            onChange={(v) => {
              vm.setCompanyId(v);
              vm.setPage(1);
            }}
            className="w-full sm:w-52"
            options={vm.companies.map((c) => ({ value: c.id, label: c.displayName }))}
          />
        </div>

        {vm.query.isError ? (
          <ErrorState
            title="Unable to load members"
            description={
              vm.query.error instanceof Error ? vm.query.error.message : 'Unexpected error.'
            }
            onRetry={() => void vm.query.refetch()}
          />
        ) : (
          <UsersTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            onPageChange={vm.setPage}
          />
        )}
      </Card>

      <EmployeeInvitationWizard open={vm.inviteOpen} onClose={() => vm.setInviteOpen(false)} />
    </div>
  );
}
