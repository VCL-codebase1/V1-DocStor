'use client';

import Link from 'next/link';
import { LockOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Col, Descriptions, Row, Skeleton, Tag } from 'antd';
import { PLATFORM_PERMISSIONS } from '@v1-docstor/contracts';
import { usePlatformSettings } from '@/hooks/platform/use-platform-api';

export default function PlatformSecurityPage() {
  const { data: settings, isLoading } = usePlatformSettings();

  if (isLoading) {
    return <Skeleton active paragraph={{ rows: 6 }} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F]">
            Security &amp; Session Posture
          </h1>
          <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
            Privileged authentication assurance, idle/lifetime controls, and role authority
            boundaries.
          </p>
        </div>
        <Link href="/platform/settings">
          <Button>Configure session policies</Button>
        </Link>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<LockOutlined />}
        title="Platform-Tenant Isolation Enforcement"
        description="Platform Console tokens require TOTP AAL2 assurance and are explicitly blocked from tenant business endpoints by NestJS guards and restricted PostgreSQL runtime roles."
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            title={
              <span className="flex items-center gap-2">
                <SafetyCertificateOutlined /> Privileged Session Controls
              </span>
            }
            className="h-full border-[#E8E4DD]"
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Minimum Assurance Level">
                <Tag color="green">Mandatory AAL2 (TOTP MFA)</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Privileged Idle Timeout">
                {settings?.privilegedIdleTimeoutMinutes ?? 30} minutes
              </Descriptions.Item>
              <Descriptions.Item label="Maximum Session Lifetime">
                {settings?.privilegedMaxSessionHours ?? 12} hours
              </Descriptions.Item>
              <Descriptions.Item label="Step-Up MFA Window">
                {settings?.stepUpMaxAgeMinutes ?? 15} minutes
              </Descriptions.Item>
              <Descriptions.Item label="Public Self-Registration">
                <Tag color="red">Disabled (Invite-only)</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Anonymous Access">
                <Tag color="red">Disabled</Tag>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card
            title={
              <span className="flex items-center gap-2">
                <SafetyCertificateOutlined /> Role &amp; Delegation Boundaries
              </span>
            }
            className="h-full border-[#E8E4DD]"
          >
            <div className="space-y-3">
              <div className="rounded-lg border border-[#E8E4DD] bg-[#FCF9F2] p-3">
                <div className="flex items-center justify-between">
                  <code className="font-semibold text-[#29251F]">platform_super_admin</code>
                  <Tag color="green">Active ({PLATFORM_PERMISSIONS.length} permissions)</Tag>
                </div>
                <div className="mt-1 text-[12.5px] text-[#5F5F5F]">
                  Full tenant lifecycle provisioning, operator management, audit inspection, and
                  global settings governance.
                </div>
              </div>

              <div className="rounded-lg border border-[#E8E4DD] bg-white p-3">
                <div className="flex items-center justify-between">
                  <code className="font-semibold text-[#29251F]">platform_support_admin</code>
                  <Tag color="default">Reserved (Inactive)</Tag>
                </div>
                <div className="mt-1 text-[12.5px] text-[#5F5F5F]">
                  Reserved future role; currently holds zero active permissions and cannot access
                  Console routes.
                </div>
              </div>

              <div className="rounded-lg border border-[#E8E4DD] bg-white p-3">
                <div className="flex items-center justify-between">
                  <code className="font-semibold text-[#29251F]">platform_security_auditor</code>
                  <Tag color="default">Reserved (Inactive)</Tag>
                </div>
                <div className="mt-1 text-[12.5px] text-[#5F5F5F]">
                  Reserved future read-only compliance role; currently inactive and unselectable.
                </div>
              </div>
            </div>
          </Card>
        </Col>
      </Row>

      <Card title="Active Platform Permission Catalogue" className="border-[#E8E4DD]">
        <div className="flex flex-wrap gap-2">
          {PLATFORM_PERMISSIONS.map((perm) => (
            <Tag key={perm} className="font-mono text-[12px]">
              {perm}
            </Tag>
          ))}
        </div>
      </Card>
    </div>
  );
}
