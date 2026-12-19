'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  AuditOutlined,
  MailOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Col, Progress, Row, Skeleton, Tag, Typography } from 'antd';
import { TenantOnboardingChecklist } from '@/components/dashboard/tenant-onboarding-checklist';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import {
  formatBytesCompact,
  formatDateShort,
  OrgStatusTag,
} from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantOverview } from '@/lib/tenant-api-client';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

function computeQuotaPercent(usedBytes: string, allocatedBytes: string): number {
  const used = Number(usedBytes);
  const allocated = Number(allocatedBytes);
  if (!Number.isFinite(used) || !Number.isFinite(allocated) || allocated <= 0) {
    return 0;
  }
  return Math.min(100, Math.round((used / allocated) * 100));
}

export function TenantAdminOverviewView() {
  const { tenantId, userProfileId, hasPermission, getAccessToken } = useTenantApi();

  const canManageSettings = hasPermission('tenant:configure', 'tenant:read');
  const canManageOrg = hasPermission(
    'organisation:read',
    'organisation:manage',
    'company:create',
    'company:update',
    'department:create',
    'branch:create',
  );
  const canManageUsers = hasPermission(
    'membership:read',
    'membership:manage',
    'membership:invite',
    'membership:suspend',
  );
  const canManageRoles = hasPermission(
    'rbac:read',
    'rbac:manage',
    'rbac:role_create',
    'rbac:role_update',
    'rbac:role_assign',
  );
  const canManageInvitations = hasPermission(
    'invitation:read',
    'invitation:manage',
    'membership:invite',
  );
  const canReadAudit = hasPermission('audit:read');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'admin-overview'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchTenantOverview(token, tenantId!);
    },
  });

  if (!tenantId) {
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

  if (query.isLoading) {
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

  if (query.isError || !query.data) {
    return (
      <div>
        <PageHeader
          title="Tenant Administration"
          description="Manage your organisation structure, users, dynamic roles, invitations, and audit trail."
        />
        <AdministrationTabs />
        <ErrorState
          title="Unable to load tenant administration overview"
          description={query.error instanceof Error ? query.error.message : 'Unexpected error.'}
          onRetry={() => void query.refetch()}
        />
      </div>
    );
  }

  const data = query.data;
  const quotaPercent = computeQuotaPercent(data.usedBytes, data.allocatedQuotaBytes);

  const kpis = [
    {
      label: 'Companies',
      value: data.totalCompanies,
      sub: `${data.activeCompanies} active`,
      icon: <ApartmentOutlined />,
      href: '/organisation/companies',
    },
    {
      label: 'Departments & branches',
      value: data.totalDepartments + data.totalBranches,
      sub: `${data.totalDepartments} dept · ${data.totalBranches} branch`,
      icon: <ApartmentOutlined />,
      href: '/organisation/departments',
    },
    {
      label: 'Active members',
      value: data.activeMembers,
      sub: `${data.pendingInvitations} pending invite${data.pendingInvitations === 1 ? '' : 's'}`,
      icon: <TeamOutlined />,
      href: '/administration/users',
    },
    {
      label: 'Configured roles',
      value: data.configuredRoles,
      sub: `${data.scopeType} scope`,
      icon: <SafetyCertificateOutlined />,
      href: '/administration/roles',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tenant Administration"
        description={`${data.tenantName} — live administrative overview and governance controls.`}
        actions={
          <>
            <OrgStatusTag status={data.tenantStatus} />
            {canManageSettings ? (
              <Link href="/settings">
                <Button icon={<SettingOutlined />}>Settings</Button>
              </Link>
            ) : null}
          </>
        }
      />

      <AdministrationTabs />

      <Row gutter={[16, 16]}>
        {kpis.map((item) => (
          <Col key={item.label} xs={24} sm={12} xl={6}>
            <Link href={item.href} className="block no-underline">
              <Card
                className="h-full transition-shadow hover:shadow-sm"
                style={{ borderColor: UI_COLORS.border }}
                styles={{ body: { padding: 18 } }}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className="text-[13px] font-medium"
                    style={{ color: UI_COLORS.textSecondary }}
                  >
                    {item.label}
                  </span>
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[14px]"
                    style={{
                      backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                      color: BRAND_COLORS.brownPrimary,
                    }}
                  >
                    {item.icon}
                  </span>
                </div>
                <div
                  className="mt-2 text-[28px] font-bold leading-tight"
                  style={{ color: UI_COLORS.textPrimary }}
                >
                  {item.value.toLocaleString()}
                </div>
                <div className="mt-1 text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                  {item.sub}
                </div>
              </Card>
            </Link>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <TenantOnboardingChecklist checklist={data.onboarding} />
        </Col>

        <Col xs={24} lg={10}>
          <div className="space-y-4">
            <Card
              title="Storage allocation (platform-controlled)"
              style={{ borderColor: UI_COLORS.border }}
            >
              <div className="flex items-baseline justify-between gap-2">
                <Typography.Text strong style={{ fontSize: 16 }}>
                  {formatBytesCompact(data.usedBytes)} used
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  of {formatBytesCompact(data.allocatedQuotaBytes)} allocated
                </Typography.Text>
              </div>
              <Progress
                percent={quotaPercent}
                strokeColor={BRAND_COLORS.brownPrimary}
                railColor={UI_COLORS.trackBg}
                showInfo={false}
                className="mt-2"
              />
              <Typography.Paragraph
                type="secondary"
                style={{ fontSize: 12, marginTop: 8, marginBottom: 0 }}
              >
                Storage quota is managed by Platform Administration. Document upload metering
                activates in the next module.
              </Typography.Paragraph>
            </Card>

            <Card title="Quick actions" style={{ borderColor: UI_COLORS.border }}>
              <div className="flex flex-wrap gap-2">
                {canManageOrg ? (
                  <Link href="/organisation/companies">
                    <Button icon={<ApartmentOutlined />}>Manage companies</Button>
                  </Link>
                ) : null}
                {canManageUsers ? (
                  <Link href="/administration/users">
                    <Button icon={<TeamOutlined />}>Users directory</Button>
                  </Link>
                ) : null}
                {canManageRoles ? (
                  <Link href="/administration/roles">
                    <Button icon={<SafetyCertificateOutlined />}>Roles &amp; RBAC</Button>
                  </Link>
                ) : null}
                {canManageInvitations ? (
                  <Link href="/administration/invitations">
                    <Button icon={<MailOutlined />}>Invitations</Button>
                  </Link>
                ) : null}
                {canReadAudit ? (
                  <Link href="/administration/audit">
                    <Button icon={<AuditOutlined />}>Audit log</Button>
                  </Link>
                ) : null}
              </div>
            </Card>
          </div>
        </Col>
      </Row>

      <Card
        title="Recent administrative activity"
        style={{ borderColor: UI_COLORS.border }}
        extra={
          canReadAudit ? (
            <Link href="/administration/audit">
              <Button type="link" size="small">
                View full audit log
              </Button>
            </Link>
          ) : null
        }
      >
        {data.recentActivity.length === 0 ? (
          <Typography.Text type="secondary">
            No administrative events recorded yet in your authorised scope.
          </Typography.Text>
        ) : (
          <div className="divide-y" style={{ borderColor: UI_COLORS.border }}>
            {data.recentActivity.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="text-[12px] font-semibold">{ev.eventType}</code>
                    <Tag
                      color={
                        ev.outcome === 'success'
                          ? 'success'
                          : ev.outcome === 'denied'
                            ? 'warning'
                            : 'error'
                      }
                    >
                      {ev.outcome}
                    </Tag>
                  </div>
                  <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                    {ev.actorDisplayName ?? 'System'} · {ev.targetEntityType}
                  </div>
                </div>
                <span className="shrink-0 text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                  {formatDateShort(ev.occurredAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
