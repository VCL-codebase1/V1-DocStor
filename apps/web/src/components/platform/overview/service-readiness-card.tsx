'use client';

import Link from 'next/link';
import { CheckCircleOutlined } from '@ant-design/icons';
import { Card, Tag } from 'antd';
import type { LivePlatformOverview } from '@v1-docstor/contracts';

interface ServiceReadinessCardProps {
  serviceHealth: LivePlatformOverview['serviceHealth'];
}

export function ServiceReadinessCard({ serviceHealth }: ServiceReadinessCardProps) {
  return (
    <Card
      title="Platform Service Readiness"
      className="h-full border-[#E8E4DD]"
      extra={<Link href="/platform/settings">Settings</Link>}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] px-4 py-3">
          <div>
            <div className="text-[13px] font-semibold text-[#29251F]">Core REST API</div>
            <div className="text-[12px] text-[#5F5F5F]">/api/v1 &amp; OpenAPI documentation</div>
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
            <div className="text-[12px] text-[#5F5F5F]">RLS &amp; isolated governance store</div>
          </div>
          <Tag color={serviceHealth.database === 'connected' ? 'green' : 'orange'}>
            {serviceHealth.database === 'connected' ? 'Connected' : 'Check DB'}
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
          <Tag color={serviceHealth.emailProvider === 'configured' ? 'green' : 'orange'}>
            {serviceHealth.emailProvider === 'configured' ? 'Configured' : 'Not configured'}
          </Tag>
        </div>
      </div>
    </Card>
  );
}
