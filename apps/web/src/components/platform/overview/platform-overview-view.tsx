'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  DatabaseOutlined,
  LockOutlined,
  MailOutlined,
  PlusOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { Alert, Button, Card, Col, Row, Skeleton } from 'antd';
import { RecentActivityPanels } from '@/components/platform/overview/recent-activity-panels';
import { ServiceReadinessCard } from '@/components/platform/overview/service-readiness-card';
import { TenantLifecycleChart } from '@/components/platform/overview/tenant-lifecycle-chart';
import { formatStorageBytes } from '@/components/platform/platform-badges';
import { PlatformKpiCard } from '@/components/platform/platform-kpi-card';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { useLivePlatformOverview } from '@/hooks/platform/use-platform-api';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function PlatformOverviewView() {
  const query = useLivePlatformOverview(true);
  const { data: overview, isLoading, error } = query;

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton active paragraph={{ rows: 2 }} />
        <Row gutter={[16, 16]}>
          {[1, 2, 3, 4].map((key) => (
            <Col key={key} xs={24} sm={12} xl={6}>
              <Card className="border-[#E8E4DD]">
                <Skeleton active paragraph={{ rows: 2 }} />
              </Card>
            </Col>
          ))}
        </Row>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <Alert
        type="error"
        showIcon
        title="Unable to load Platform Console telemetry"
        description={
          error instanceof Error ? error.message : 'Check API connectivity and try again.'
        }
      />
    );
  }

  const kpis = [
    {
      key: 'tenants',
      label: 'Total Provisioned Tenants',
      value: overview.tenantCount,
      hint: `${overview.activeTenants} active · ${overview.suspendedTenants} suspended`,
      icon: <ApartmentOutlined />,
    },
    {
      key: 'admins',
      label: 'Active Platform Admins',
      value: overview.activePlatformAdmins,
      hint: 'Mandatory AAL2 verified operators',
      icon: <TeamOutlined />,
    },
    {
      key: 'invitations',
      label: 'Pending Onboarding Invites',
      value: overview.pendingInvitations,
      hint: 'Platform & tenant admin invites',
      icon: <MailOutlined />,
    },
    {
      key: 'storage',
      label: 'Allocated Storage Quota',
      value: formatStorageBytes(overview.totalAllocatedStorageBytes),
      hint: `${formatStorageBytes(overview.totalUsedStorageBytes)} used across tenants`,
      icon: <DatabaseOutlined />,
    },
  ];

  return (
    <div className="space-y-6">
      <PlatformPageHeader
        refresh={[query]}
        title="Platform Operations Overview"
        subtitle="Multi-tenant provisioning, administrator lifecycle, invitation delivery, and governance telemetry."
        actions={
          <>
            <Link href="/platform/administrators?invite=1">
              <Button icon={<UserAddOutlined />} size="middle">
                Invite Platform Admin
              </Button>
            </Link>
            <Link href="/platform/tenants?create=1">
              <Button
                type="primary"
                icon={<PlusOutlined />}
                size="middle"
                style={{
                  backgroundColor: BRAND_COLORS.brownPrimary,
                  borderColor: BRAND_COLORS.brownPrimary,
                }}
              >
                Create Tenant
              </Button>
            </Link>
          </>
        }
      />

      <Alert
        type="info"
        showIcon
        icon={<LockOutlined />}
        title="Platform-Tenant Isolation Boundary"
        description={overview.boundaryStatement}
      />

      <Row gutter={[16, 16]}>
        {kpis.map((item) => (
          <Col key={item.key} xs={24} sm={12} xl={6}>
            <PlatformKpiCard
              label={item.label}
              value={item.value}
              hint={item.hint}
              icon={item.icon}
            />
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <TenantLifecycleChart data={overview.lifecycleBreakdown} />
        </Col>
        <Col xs={24} lg={10}>
          <ServiceReadinessCard serviceHealth={overview.serviceHealth} />
        </Col>
      </Row>

      <RecentActivityPanels
        recentTenants={overview.recentTenants}
        recentActivity={overview.recentActivity}
      />
    </div>
  );
}
