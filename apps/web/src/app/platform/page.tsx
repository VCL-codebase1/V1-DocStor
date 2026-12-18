'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  AuditOutlined,
  CheckCircleOutlined,
  DatabaseOutlined,
  LockOutlined,
  MailOutlined,
  PlusOutlined,
  TeamOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import { Alert, Button, Card, Col, Empty, Row, Skeleton, Table, Tag } from 'antd';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AuditOutcomeTag,
  formatStorageBytes,
  formatUtcTimestamp,
  TenantStatusTag,
} from '@/components/platform/platform-badges';
import { useLivePlatformOverview } from '@/hooks/platform/use-platform-api';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

const LIFECYCLE_COLORS: Record<string, string> = {
  active: UI_COLORS.success,
  provisioning: BRAND_COLORS.sunsetYellow,
  suspended: UI_COLORS.error,
  read_only: UI_COLORS.warning,
  archived: BRAND_COLORS.greyNeutral,
};

export default function PlatformOverviewPage() {
  const { data: overview, isLoading, error } = useLivePlatformOverview(true);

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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.02em] text-[#29251F]">
            Platform Operations Overview
          </h1>
          <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
            Multi-tenant provisioning, administrator lifecycle, invitation delivery, and governance
            telemetry.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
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
        </div>
      </div>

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
            <Card className="h-full border-[#E8E4DD]" styles={{ body: { padding: '18px 20px' } }}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[12.5px] font-medium text-[#5F5F5F]">{item.label}</div>
                  <div className="mt-1.5 text-[28px] font-bold leading-tight text-[#29251F]">
                    {item.value}
                  </div>
                  <div className="mt-1 text-[12px] text-[#5C564E]">{item.hint}</div>
                </div>
                <div
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[18px]"
                  style={{
                    backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                    color: BRAND_COLORS.brownPrimary,
                  }}
                >
                  {item.icon}
                </div>
              </div>
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            title="Tenant Lifecycle Breakdown"
            className="h-full border-[#E8E4DD]"
            extra={<Link href="/platform/tenants">Manage tenants</Link>}
          >
            {overview.lifecycleBreakdown.length === 0 ? (
              <Empty description="No tenant lifecycle records found." />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview.lifecycleBreakdown}
                    margin={{ top: 8, right: 16, left: -12, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={UI_COLORS.border} />
                    <XAxis
                      dataKey="status"
                      tick={{ fill: UI_COLORS.textSecondary, fontSize: 12 }}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fill: UI_COLORS.textSecondary, fontSize: 12 }}
                    />
                    <Tooltip />
                    <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={56}>
                      {overview.lifecycleBreakdown.map((entry) => (
                        <Cell
                          key={entry.status}
                          fill={LIFECYCLE_COLORS[entry.status] ?? BRAND_COLORS.brownPrimary}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            title="Platform Service Readiness"
            className="h-full border-[#E8E4DD]"
            extra={<Link href="/platform/settings">Settings</Link>}
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] px-4 py-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#29251F]">Core REST API</div>
                  <div className="text-[12px] text-[#5F5F5F]">
                    /api/v1 &amp; OpenAPI documentation
                  </div>
                </div>
                <Tag color="green" icon={<CheckCircleOutlined />}>
                  Operational
                </Tag>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] px-4 py-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#29251F]">
                    PostgreSQL Restricted Runtime
                  </div>
                  <div className="text-[12px] text-[#5F5F5F]">
                    RLS &amp; isolated governance store
                  </div>
                </div>
                <Tag color={overview.serviceHealth.database === 'connected' ? 'green' : 'orange'}>
                  {overview.serviceHealth.database === 'connected' ? 'Connected' : 'Check DB'}
                </Tag>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] px-4 py-3">
                <div>
                  <div className="text-[13px] font-semibold text-[#29251F]">
                    Transactional Email (Resend)
                  </div>
                  <div className="text-[12px] text-[#5F5F5F]">
                    Invitation &amp; security notification dispatch
                  </div>
                </div>
                <Tag
                  color={overview.serviceHealth.emailProvider === 'configured' ? 'green' : 'orange'}
                >
                  {overview.serviceHealth.emailProvider === 'configured'
                    ? 'Configured'
                    : 'Not configured'}
                </Tag>
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            title="Recent Provisioned Tenants"
            className="border-[#E8E4DD]"
            extra={<Link href="/platform/tenants">View all</Link>}
          >
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={overview.recentTenants}
              columns={[
                {
                  title: 'Tenant',
                  render: (_, row) => (
                    <div>
                      <Link
                        href={`/platform/tenants/${row.id}`}
                        className="font-semibold text-[#29251F] hover:text-[#764E01]"
                      >
                        {row.displayName}
                      </Link>
                      <div className="text-[11.5px] text-[#5F5F5F]">{row.slug}</div>
                    </div>
                  ),
                },
                {
                  title: 'Status',
                  dataIndex: 'status',
                  render: (status: string) => <TenantStatusTag status={status} />,
                },
                {
                  title: 'Quota',
                  dataIndex: 'allocatedQuotaBytes',
                  render: (bytes: string) => formatStorageBytes(bytes),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title="Recent Platform Security Activity"
            className="border-[#E8E4DD]"
            extra={
              <Link href="/platform/audit" className="inline-flex items-center gap-1">
                <AuditOutlined /> Full log
              </Link>
            }
          >
            <Table
              rowKey="id"
              size="small"
              pagination={false}
              dataSource={overview.recentActivity}
              columns={[
                {
                  title: 'Event',
                  render: (_, row) => (
                    <div>
                      <div className="font-mono text-[12px] text-[#29251F]">{row.eventType}</div>
                      <div className="text-[11.5px] text-[#5F5F5F]">
                        {row.actorDisplayName ?? 'System'} · {formatUtcTimestamp(row.occurredAt)}
                      </div>
                    </div>
                  ),
                },
                {
                  title: 'Outcome',
                  dataIndex: 'outcome',
                  width: 96,
                  render: (outcome: string) => <AuditOutcomeTag outcome={outcome} />,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
