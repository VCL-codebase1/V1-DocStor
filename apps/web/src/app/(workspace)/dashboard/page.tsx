'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ApartmentOutlined,
  CalendarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  DownloadOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  PlusOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Button, Card, Col, Row, Tag, Tooltip } from 'antd';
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
  const { viewState, resetViewState, greeting, data, isDemoTenant } = useDashboardData();

  const onboardingSteps = [
    {
      title: '1. Configure subsidiary companies & structure',
      description: 'Add corporate entities, parent companies, and operational branches.',
      href: '/organisation',
      icon: <ApartmentOutlined />,
    },
    {
      title: '2. Invite team members & assign roles',
      description: 'Onboard company stewards, approvers, and department contributors.',
      href: '/administration/users-roles',
      icon: <TeamOutlined />,
    },
    {
      title: '3. Prepare controlled document folders',
      description: 'Organise document categories and register your first governance record.',
      href: '/documents',
      icon: <FolderOpenOutlined />,
    },
  ];

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${data.userDisplayName}`}
        description={`Workspace overview for ${data.workspaceName} · ${data.companyScopeLabel}`}
        actions={
          <>
            <Tooltip title="Report export is not yet enabled in preview mode.">
              <Button icon={<DownloadOutlined />} disabled={!data.capabilities.canExportReport}>
                Export report
              </Button>
            </Tooltip>
            <Tooltip title="Document creation is not yet enabled in preview mode.">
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

          {!isDemoTenant && data.lifecycleTotal === 0 ? (
            <Card
              title="Complete your workspace setup"
              extra={<Tag color="gold">New tenant onboarding</Tag>}
              className="border-[#E8E4DD]"
            >
              <Row gutter={[16, 16]}>
                {onboardingSteps.map((step) => (
                  <Col key={step.title} xs={24} md={8}>
                    <Link
                      href={step.href}
                      className="flex h-full flex-col justify-between rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4 transition-colors hover:border-[#764E01]"
                    >
                      <div>
                        <div className="mb-2 text-[18px] text-[#764E01]">{step.icon}</div>
                        <div className="text-[14px] font-semibold text-[#29251F]">{step.title}</div>
                        <div className="mt-1 text-[12.5px] text-[#5F5F5F]">{step.description}</div>
                      </div>
                      <div className="mt-3 text-[12.5px] font-semibold text-[#764E01]">
                        Open section &rarr;
                      </div>
                    </Link>
                  </Col>
                ))}
              </Row>
            </Card>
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
