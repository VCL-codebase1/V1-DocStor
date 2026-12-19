'use client';

import type { ReactNode } from 'react';
import {
  CalendarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  DownloadOutlined,
  FileTextOutlined,
  PlusOutlined,
} from '@ant-design/icons';
import { Button, Col, Row, Tooltip } from 'antd';
import { CompanyDistributionWidget } from '@/components/dashboard/company-distribution-widget';
import { DocumentLifecycleWidget } from '@/components/dashboard/document-lifecycle-widget';
import { NeedsAttentionWidget } from '@/components/dashboard/needs-attention-widget';
import { RecentActivityWidget } from '@/components/dashboard/recent-activity-widget';
import { TenantOnboardingChecklist } from '@/components/dashboard/tenant-onboarding-checklist';
import { DemoBanner } from '@/components/shared/demo-banner';
import { MetricCard } from '@/components/shared/metric-card';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useDashboardData } from '@/hooks/use-dashboard-data';

const METRIC_ICONS: Record<string, ReactNode> = {
  total: <FileTextOutlined />,
  pending: <CheckSquareOutlined />,
  expiring: <CalendarOutlined />,
  overdue: <ClockCircleOutlined />,
};

export function DashboardView() {
  const { viewState, resetViewState, greeting, data, isDemoTenant } = useDashboardData();

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${data.userDisplayName}`}
        description={`Workspace overview for ${data.workspaceName} · ${data.companyScopeLabel}`}
        actions={
          <>
            <Tooltip
              title={
                isDemoTenant
                  ? 'Report export is not yet enabled in preview mode.'
                  : 'Report export will be enabled in the next release.'
              }
            >
              <Button icon={<DownloadOutlined />} disabled={!data.capabilities.canExportReport}>
                Export report
              </Button>
            </Tooltip>
            <Tooltip
              title={
                isDemoTenant
                  ? 'Document creation is not yet enabled in preview mode.'
                  : 'Document creation will be enabled in the next release.'
              }
            >
              <Button
                type="primary"
                icon={<PlusOutlined />}
                disabled={!data.capabilities.canCreateDocument}
              >
                New document
              </Button>
            </Tooltip>
          </>
        }
      />

      {isDemoTenant ? (
        <DemoBanner context="Showing demonstration data. Workspace metrics, company counts and recent activity reflect sample records." />
      ) : null}

      {viewState === 'loading' ? (
        <LoadingState rows={6} />
      ) : viewState === 'error' ? (
        <ErrorState onRetry={resetViewState} />
      ) : viewState === 'empty' ? (
        <EmptyState
          title="No dashboard activity yet"
          description="Controlled document statistics will appear here once records are registered in this workspace."
          action={
            <Button type="primary" onClick={resetViewState}>
              {isDemoTenant ? 'Restore Demo Data' : 'Reload Overview'}
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <Row gutter={[16, 16]}>
            {data.metrics.map((metric) => (
              <Col key={metric.key} xs={24} sm={12} xl={6}>
                <MetricCard
                  metric={metric}
                  icon={METRIC_ICONS[metric.key] ?? <FileTextOutlined />}
                />
              </Col>
            ))}
          </Row>

          {!isDemoTenant && data.lifecycleTotal === 0 ? (
            <TenantOnboardingChecklist />
          ) : (
            <>
              <Row gutter={[16, 16]}>
                <Col xs={24} lg={14}>
                  <CompanyDistributionWidget
                    items={data.companyDistribution}
                    scopeLabel={data.companyScopeLabel}
                  />
                </Col>
                <Col xs={24} lg={10}>
                  <DocumentLifecycleWidget
                    totalCount={data.lifecycleTotal}
                    headlineCount={data.lifecycleHeadlineCount}
                    headlinePercent={data.lifecycleHeadlinePercent}
                    segments={data.lifecycleSegments}
                  />
                </Col>
              </Row>

              <Row gutter={[16, 16]}>
                <Col xs={24} lg={12}>
                  <NeedsAttentionWidget items={data.needsAttention} />
                </Col>
                <Col xs={24} lg={12}>
                  <RecentActivityWidget items={data.recentActivity} />
                </Col>
              </Row>
            </>
          )}
        </div>
      )}
    </div>
  );
}
