'use client';

import Link from 'next/link';
import {
  CalendarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import { Button, Col, Row } from 'antd';
import { CompanyDistributionWidget } from '@/components/dashboard/company-distribution-widget';
import { DocumentLifecycleWidget } from '@/components/dashboard/document-lifecycle-widget';
import { LiveDashboardView } from '@/components/dashboard/live-dashboard-view';
import { NeedsAttentionWidget } from '@/components/dashboard/needs-attention-widget';
import { RecentActivityWidget } from '@/components/dashboard/recent-activity-widget';
import { DemoBanner } from '@/components/shared/demo-banner';
import { MetricCard } from '@/components/shared/metric-card';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import type { ReactNode } from 'react';

const METRIC_ICONS: Record<string, ReactNode> = {
  total: <FileTextOutlined />,
  pending: <CheckSquareOutlined />,
  expiring: <CalendarOutlined />,
  overdue: <ClockCircleOutlined />,
};

export function DashboardView() {
  const { viewState, resetViewState, greeting, data, isDemoTenant } = useDashboardData();

  if (!isDemoTenant) {
    return (
      <LiveDashboardView
        greeting={greeting}
        userDisplayName={data.userDisplayName}
        workspaceName={data.workspaceName}
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${data.userDisplayName}`}
        description={`Workspace overview for ${data.workspaceName} · ${data.companyScopeLabel}`}
        actions={
          <Link href="/documents">
            <Button type="primary">Open Library</Button>
          </Link>
        }
      />

      <DemoBanner context="Showing demonstration data. Workspace metrics, company counts and recent activity reflect sample records." />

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
