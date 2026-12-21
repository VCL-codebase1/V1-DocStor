'use client';

import { SearchOutlined } from '@ant-design/icons';
import { Card, Input, Select } from 'antd';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { TenantAuditDetailModal } from '@/components/tenant/audit/tenant-audit-detail-modal';
import { TenantAuditTable } from '@/components/tenant/audit/tenant-audit-table';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useTenantAudit } from '@/hooks/tenant/use-tenant-audit';
import { UI_COLORS } from '@/theme/brand-theme';

export function TenantAuditView({ showAdminTabs = true }: { showAdminTabs?: boolean }) {
  const vm = useTenantAudit();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Log"
        description="Immutable security and administrative event trail scoped to your authorised tenant access."
      />

      {showAdminTabs ? <AdministrationTabs /> : null}

      <Card style={{ borderColor: UI_COLORS.border }}>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search audit events..."
            value={vm.search}
            onChange={(e) => {
              vm.setSearch(e.target.value);
              vm.setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Input
            allowClear
            placeholder="Filter by event type..."
            value={vm.eventType}
            onChange={(e) => {
              vm.setEventType(e.target.value);
              vm.setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            allowClear
            placeholder="Outcome"
            value={vm.outcome}
            onChange={(v) => {
              vm.setOutcome(v);
              vm.setPage(1);
            }}
            className="w-full sm:w-40"
            options={[
              { value: 'success', label: 'Success' },
              { value: 'denied', label: 'Denied' },
              { value: 'failure', label: 'Failure' },
            ]}
          />
        </div>

        {vm.query.isError ? (
          <ErrorState
            title="Unable to load audit events"
            description={
              vm.query.error instanceof Error ? vm.query.error.message : 'Unexpected error.'
            }
            onRetry={() => void vm.query.refetch()}
          />
        ) : (
          <TenantAuditTable
            items={vm.query.data?.items ?? []}
            loading={vm.query.isLoading}
            page={vm.page}
            total={vm.query.data?.total ?? 0}
            onPageChange={vm.setPage}
            onInspect={vm.setInspected}
          />
        )}
      </Card>

      <TenantAuditDetailModal event={vm.inspected} onClose={() => vm.setInspected(null)} />
    </div>
  );
}
