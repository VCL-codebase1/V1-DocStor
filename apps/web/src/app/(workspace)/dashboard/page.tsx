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

export default function DashboardPage() {
  const { viewState, resetViewState, greeting, data } = useDashboardData();

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${data.userDisplayName}`}
        description={`Workspace overview for ${data.workspaceName} · ${data.companyScopeLabel}`}
        actions={
          <>
            <Tooltip title="Report export will be enabled once governance reporting services are connected.">
              <Button icon={<DownloadOutlined />} disabled={!data.capabilities.canExportReport}>
                Export report
              </Button>
            </Tooltip>
            <Tooltip title="Document creation will be enabled once storage & RBAC APIs are provisioned.">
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

      <DemoBanner context="Master Tenant Dashboard metrics, company counts and activity entries reflect synthetic demonstration fixtures." />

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
              Restore Demo Data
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
        </div>
      )}
    </div>
  );
}
