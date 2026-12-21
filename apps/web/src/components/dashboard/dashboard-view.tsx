'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  BankOutlined,
  CalendarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  CloudOutlined,
  FileTextOutlined,
  MailOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Progress, Row, Tag } from 'antd';
import { CompanyDistributionWidget } from '@/components/dashboard/company-distribution-widget';
import { DocumentLifecycleWidget } from '@/components/dashboard/document-lifecycle-widget';
import { NeedsAttentionWidget } from '@/components/dashboard/needs-attention-widget';
import { RecentActivityWidget } from '@/components/dashboard/recent-activity-widget';
import { TenantOnboardingChecklist } from '@/components/dashboard/tenant-onboarding-checklist';
import { DemoBanner } from '@/components/shared/demo-banner';
import { MetricCard } from '@/components/shared/metric-card';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { formatBytesCompact, formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import { fetchDashboardOverview } from '@/lib/tenant-api-client';
import { BRAND_COLORS } from '@/theme/brand-theme';
import type { ReactNode } from 'react';

const METRIC_ICONS: Record<string, ReactNode> = {
  total: <FileTextOutlined />,
  pending: <CheckSquareOutlined />,
  expiring: <CalendarOutlined />,
  overdue: <ClockCircleOutlined />,
};

export function DashboardView() {
  const { viewState, resetViewState, greeting, data, isDemoTenant } = useDashboardData();
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();

  const liveQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'dashboard-overview'],
    enabled: !isDemoTenant && Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDashboardOverview(token, tenantId!);
    },
  });

  if (!isDemoTenant) {
    const live = liveQuery.data;
    const quotaNum = Number(live?.allocatedQuotaBytes ?? 0);
    const usedNum = Number(live?.usedBytes ?? 0);
    const storagePct = quotaNum > 0 ? Math.min(100, Math.round((usedNum / quotaNum) * 100)) : 0;

    return (
      <div className="space-y-4">
        <PageHeader
          title={`${greeting}, ${data.userDisplayName}`}
          description={`Live workspace overview for ${live?.tenantName ?? data.workspaceName}${
            live?.scopeType === 'company' ? ' · Company-scoped view' : ' · Tenant-wide view'
          }`}
          actions={
            <>
              <Link href="/organisation">
                <Button icon={<ApartmentOutlined />}>Organisation</Button>
              </Link>
              <Link href="/administration">
                <Button type="primary" icon={<TeamOutlined />}>
                  Users &amp; Roles
                </Button>
              </Link>
            </>
          }
        />

        {liveQuery.isLoading ? (
          <LoadingState rows={6} />
        ) : liveQuery.isError || !live ? (
          <ErrorState onRetry={() => void liveQuery.refetch()} />
        ) : (
          <>
            <Row gutter={[16, 16]}>
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Companies</span>
                    <BankOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.companiesCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">
                    {live.activeCompaniesCount} active
                  </div>
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Departments &amp; Branches</span>
                    <ApartmentOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.departmentsCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">
                    {live.branchesCount} branches configured
                  </div>
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Active Members</span>
                    <TeamOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.activeMembersCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">
                    {live.configuredRolesCount} roles configured
                  </div>
                </Card>
              </Col>
              <Col xs={24} sm={12} xl={6}>
                <Card className="h-full border-[#E8E4DD]">
                  <div className="flex items-center justify-between text-[13px] text-[#5F5F5F]">
                    <span>Pending Invitations</span>
                    <MailOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                  </div>
                  <div className="mt-2 text-[28px] font-bold text-[#29251F]">
                    {live.pendingInvitationsCount}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5F5F5F]">Awaiting activation</div>
                </Card>
              </Col>
            </Row>

            {live.onboarding ? <TenantOnboardingChecklist checklist={live.onboarding} /> : null}

            <Row gutter={[16, 16]}>
              <Col xs={24} lg={10}>
                <Card
                  title={
                    <span className="flex items-center gap-2">
                      <CloudOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                      Storage &amp; Documents
                    </span>
                  }
                  className="h-full border-[#E8E4DD]"
                >
                  {live.allocatedQuotaBytes !== null ? (
                    <div className="mb-4 rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4">
                      <div className="flex justify-between text-[13px] font-semibold text-[#29251F]">
                        <span>Allocated Quota</span>
                        <span>
                          {formatBytesCompact(live.usedBytes)} /{' '}
                          {formatBytesCompact(live.allocatedQuotaBytes)}
                        </span>
                      </div>
                      <Progress
                        percent={storagePct}
                        strokeColor={BRAND_COLORS.brownPrimary}
                        className="mt-2 mb-0"
                      />
                      <div className="mt-2 text-[12px] text-[#5F5F5F]">
                        Logical quota provisioned by Platform Administration. Live object-storage
                        usage tracking activates with Document Management.
                      </div>
                    </div>
                  ) : null}

                  <Alert
                    type="info"
                    showIcon
                    title="Controlled Document Library — Upcoming Phase"
                    description="Document uploads, version control, approvals, and private object-storage buckets are scheduled for the next milestone. Zero synthetic documents are shown for real workspaces."
                  />
                </Card>
              </Col>

              <Col xs={24} lg={14}>
                <Card
                  title={
                    <span className="flex items-center gap-2">
                      <SafetyCertificateOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
                      Recent Administrative Activity
                    </span>
                  }
                  extra={<Link href="/administration/audit">View audit log &rarr;</Link>}
                  className="h-full border-[#E8E4DD]"
                >
                  {live.recentActivity.length === 0 ? (
                    <EmptyState
                      title="No administrative events yet"
                      description="Actions across companies, departments, members, roles, and invitations will appear here."
                    />
                  ) : (
                    <div className="divide-y divide-[#E8E4DD]">
                      {live.recentActivity.map((ev) => (
                        <div key={ev.id} className="flex items-center justify-between gap-3 py-2.5">
                          <div className="min-w-0">
                            <div className="truncate text-[13px] font-semibold text-[#29251F]">
                              {ev.eventType}
                            </div>
                            <div className="truncate text-[12px] text-[#5F5F5F]">
                              {ev.actorDisplayName ?? 'System'} · {ev.targetEntityType}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <Tag color={ev.outcome === 'success' ? 'success' : 'error'}>
                              {ev.outcome}
                            </Tag>
                            <span className="text-[11.5px] text-[#5F5F5F]">
                              {formatDateShort(ev.occurredAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </Col>
            </Row>
          </>
        )}
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={`${greeting}, ${data.userDisplayName}`}
        description={`Workspace overview for ${data.workspaceName} · ${data.companyScopeLabel}`}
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
