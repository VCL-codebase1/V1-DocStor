'use client';

import Link from 'next/link';
import { ApartmentOutlined, SafetyCertificateOutlined, TeamOutlined } from '@ant-design/icons';
import { Card, Col, Row } from 'antd';
import type { TenantAdminOverview } from '@v1-docstor/contracts';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

export function TenantKpiGrid({ data }: { data: TenantAdminOverview }) {
  const kpis = [
    {
      label: 'Companies',
      value: data.canViewOrganisation ? data.totalCompanies : null,
      sub: `${data.activeCompanies} active`,
      icon: <ApartmentOutlined />,
      href: '/organisation/companies',
    },
    {
      label: 'Departments & branches',
      value: data.canViewOrganisation ? data.totalDepartments + data.totalBranches : null,
      sub: `${data.totalDepartments} dept · ${data.totalBranches} branch`,
      icon: <ApartmentOutlined />,
      href: '/organisation/departments',
    },
    {
      label: 'Active members',
      value: data.activeMembers,
      sub:
        data.pendingInvitations === null
          ? ''
          : `${data.pendingInvitations} pending invite${data.pendingInvitations === 1 ? '' : 's'}`,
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
    <Row gutter={[16, 16]}>
      {kpis
        .filter((item) => item.value !== null)
        .map((item) => (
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
                  {item.value?.toLocaleString()}
                </div>
                <div className="mt-1 text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                  {item.sub}
                </div>
              </Card>
            </Link>
          </Col>
        ))}
    </Row>
  );
}
