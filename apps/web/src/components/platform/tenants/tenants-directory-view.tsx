'use client';

import { PlusOutlined } from '@ant-design/icons';
import { Button, Card, Select } from 'antd';
import { TENANT_LIFECYCLE_STATUSES } from '@v1-docstor/contracts';
import { PlatformFilterBar } from '@/components/platform/platform-filter-bar';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { CreateTenantWizard } from '@/components/platform/tenants/create-tenant-wizard';
import { TenantsTable } from '@/components/platform/tenants/tenants-table';
import { useCreateTenantWizard } from '@/hooks/platform/use-create-tenant-wizard';
import { useTenantsDirectory } from '@/hooks/platform/use-tenants-directory';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function TenantsDirectoryView() {
  const {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    statusFilter,
    handleStatusChange,
    items,
    total,
    query,
  } = useTenantsDirectory();

  const wizard = useCreateTenantWizard();

  return (
    <div className="space-y-5">
      <PlatformPageHeader
        refresh={[query]}
        title="Tenant Directory & Provisioning"
        subtitle="Create isolated customer workspaces, configure storage quotas, and govern tenant lifecycles."
        actions={
          <Button
            type="primary"
            icon={<PlusOutlined />}
            size="large"
            onClick={wizard.openWizard}
            style={{
              backgroundColor: BRAND_COLORS.brownPrimary,
              borderColor: BRAND_COLORS.brownPrimary,
            }}
          >
            Create Tenant
          </Button>
        }
      />

      <Card className="border-[#E8E4DD]">
        <PlatformFilterBar
          searchValue={search}
          searchPlaceholder="Search by display name, legal name, or slug"
          onSearchChange={handleSearchChange}
        >
          <Select
            allowClear
            placeholder="Lifecycle status"
            className="w-44"
            value={statusFilter}
            onChange={handleStatusChange}
            options={TENANT_LIFECYCLE_STATUSES.map((s) => ({
              value: s,
              label: s.replace('_', ' '),
            }))}
          />
        </PlatformFilterBar>

        <TenantsTable
          items={items}
          loading={query.isLoading}
          page={page}
          pageSize={pageSize}
          total={total}
          onPageChange={(nextPage, nextSize) => {
            setPage(nextPage);
            setPageSize(nextSize);
          }}
        />
      </Card>

      <CreateTenantWizard wizard={wizard} />
    </div>
  );
}
