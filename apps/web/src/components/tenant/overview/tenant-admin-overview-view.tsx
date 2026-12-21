'use client';

import Link from 'next/link';
import { SettingOutlined } from '@ant-design/icons';
import { Alert, Button, Col, Row, Skeleton } from 'antd';
import { TenantOnboardingChecklist } from '@/components/dashboard/tenant-onboarding-checklist';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { TenantKpiGrid } from '@/components/tenant/overview/tenant-kpi-grid';
import { TenantRecentActivityCard } from '@/components/tenant/overview/tenant-recent-activity-card';
import { TenantStorageActionsCard } from '@/components/tenant/overview/tenant-storage-actions-card';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { useTenantOverview } from '@/hooks/tenant/use-tenant-overview';

export function TenantAdminOverviewView() {
  const vm = useTenantOverview();

  if (!vm.tenantId) {
    return (
      <div>
        <PageHeader
          title="Tenant Administration"
          description="Select an active tenant workspace to manage organisation settings, users, roles, and invitations."
        />
        <Alert
          type="info"
          showIcon
          title="No active tenant workspace selected"
          description="Switch to an authorised tenant workspace to access tenant administration."
        />
      </div>
    );
  }

  if (vm.query.isLoading) {
    return (
      <div>
        <PageHeader
          title="Tenant Administration"
          description="Manage your organisation structure, users, dynamic roles, invitations, and audit trail."
        />
        <AdministrationTabs />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (vm.query.isError || !vm.query.data) {
    return (
      <div>
        <PageHeader
          title="Tenant Administration"
          description="Manage your organisation structure, users, dynamic roles, invitations, and audit trail."
        />
        <AdministrationTabs />
        <ErrorState
          title="Unable to load tenant administration overview"
          description={
            vm.query.error instanceof Error ? vm.query.error.message : 'Unexpected error.'
          }
          onRetry={() => void vm.query.refetch()}
        />
      </div>
    );
  }

  const data = vm.query.data;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tenant Administration"
        description={`${data.tenantName} — live administrative overview and governance controls.`}
        actions={
          <>
            <OrgStatusTag status={data.tenantStatus} />
            {vm.canManageSettings ? (
              <Link href="/settings">
                <Button icon={<SettingOutlined />}>Settings</Button>
              </Link>
            ) : null}
          </>
        }
      />

      <AdministrationTabs />

      <TenantKpiGrid data={data} />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <TenantOnboardingChecklist checklist={data.onboarding} />
        </Col>
        <Col xs={24} lg={10}>
          <TenantStorageActionsCard
            usedBytes={data.usedBytes}
            allocatedQuotaBytes={data.allocatedQuotaBytes}
            canManageOrg={vm.canManageOrg}
            canManageUsers={vm.canManageUsers}
            canManageRoles={vm.canManageRoles}
            canManageInvitations={vm.canManageInvitations}
            canReadAudit={vm.canReadAudit}
          />
        </Col>
      </Row>

      <TenantRecentActivityCard events={data.recentActivity} canReadAudit={vm.canReadAudit} />
    </div>
  );
}
