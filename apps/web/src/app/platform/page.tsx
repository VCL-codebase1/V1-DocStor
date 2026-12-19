'use client';

import Link from 'next/link';
import {
  LockOutlined,
  LogoutOutlined,
  SafetyCertificateOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { Alert, Button, Card, Descriptions, Result, Spin, Tag } from 'antd';
import { BrandLogo } from '@/components/shared/brand-logo';
import { usePlatformOverview } from '@/hooks/use-platform-overview';
import { BRAND_COLORS } from '@/theme/brand-theme';

export default function PlatformConsolePage() {
  const { loading, overview, errorMessage, signOut } = usePlatformOverview();

  return (
    <div className="min-h-dvh bg-[#F8F7F4]">
      <header className="border-b border-[#E8E4DD] bg-white px-6 py-3.5">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo variant="auth" />
            <Tag
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                color: BRAND_COLORS.sunsetYellowInk,
                borderColor: BRAND_COLORS.sunsetYellow,
              }}
            >
              Platform Console
            </Tag>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/auth/select-workspace">
              <Button icon={<SwapOutlined />}>Switch workspace</Button>
            </Link>
            <Button icon={<LogoutOutlined />} onClick={() => void signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {loading ? (
          <div className="flex justify-center py-16">
            <Spin size="large" />
          </div>
        ) : errorMessage ? (
          <Result
            status="403"
            title="Platform Console access restricted"
            subTitle={errorMessage}
            extra={
              <Link href="/auth/select-workspace">
                <Button
                  type="primary"
                  style={{ backgroundColor: '#764E01', borderColor: '#764E01' }}
                >
                  Return to workspace selector
                </Button>
              </Link>
            }
          />
        ) : overview ? (
          <div className="space-y-6">
            <Card className="border-[#E8E4DD]">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <SafetyCertificateOutlined
                      className="text-lg"
                      style={{ color: BRAND_COLORS.brownPrimary }}
                    />
                    <h1 className="m-0 text-[22px] font-bold text-[#29251F]">
                      V1-DocStor Platform Administration
                    </h1>
                  </div>
                  <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
                    Authenticated MFA-verified Platform Operator landing view.
                  </p>
                </div>
                <Tag color="green">MFA Assurance Verified (aal2)</Tag>
              </div>
            </Card>

            <Alert
              type="info"
              showIcon
              icon={<LockOutlined />}
              title="Strict Platform-Tenant Separation"
              description={overview.boundaryStatement}
            />

            <Card title="Operator Authority & Environment Baseline" className="border-[#E8E4DD]">
              <Descriptions column={{ xs: 1, sm: 2 }} bordered size="small">
                <Descriptions.Item label="Active Platform Role">
                  <code>{overview.activePlatformRole}</code>
                </Descriptions.Item>
                <Descriptions.Item label="Bootstrap Status">
                  {overview.bootstrapCompleted ? 'Completed' : 'Pending initial bootstrap'}
                </Descriptions.Item>
                <Descriptions.Item label="Provisioned Tenants (Count Only)">
                  {overview.tenantCount}
                </Descriptions.Item>
                <Descriptions.Item label="Inactive Reserved Roles">
                  {overview.inactiveReservedRoles.map((role) => (
                    <Tag key={role}>{role} (Inactive)</Tag>
                  ))}
                </Descriptions.Item>
              </Descriptions>
            </Card>
          </div>
        ) : null}
      </main>
    </div>
  );
}
