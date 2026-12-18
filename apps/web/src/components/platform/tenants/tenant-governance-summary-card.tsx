'use client';

import { Card, Descriptions, Progress } from 'antd';
import type { TenantDetailItem } from '@v1-docstor/contracts';
import { formatStorageBytes, formatUtcTimestamp } from '@/components/platform/platform-badges';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface TenantGovernanceSummaryCardProps {
  tenant: TenantDetailItem;
}

export function TenantGovernanceSummaryCard({ tenant }: TenantGovernanceSummaryCardProps) {
  const quotaBytes = Number(tenant.allocatedQuotaBytes);
  const usedBytes = Number(tenant.usedBytes);
  const usedPct = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

  return (
    <Card title="Governance Summary & Quota" className="h-full border-[#E8E4DD]">
      <Descriptions column={1} size="small" bordered>
        <Descriptions.Item label="Tenant Type">{tenant.tenantType}</Descriptions.Item>
        <Descriptions.Item label="Jurisdiction">
          {tenant.countryCode} · {tenant.timezone} ({tenant.locale})
        </Descriptions.Item>
        <Descriptions.Item label="Active Members">{tenant.activeMemberCount}</Descriptions.Item>
        <Descriptions.Item label="Pending Invites">
          {tenant.pendingAdminInvitations}
        </Descriptions.Item>
        <Descriptions.Item label="MFA Enforcement">
          {tenant.mfaRequired ? 'Required (all users)' : 'Optional (required for admins)'}
        </Descriptions.Item>
        <Descriptions.Item label="Created">
          {formatUtcTimestamp(tenant.createdAt)}
        </Descriptions.Item>
      </Descriptions>

      <div className="mt-5 rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4">
        <div className="flex justify-between text-[13px] font-semibold text-[#29251F]">
          <span>Storage Allocation</span>
          <span>
            {formatStorageBytes(tenant.usedBytes)} /{' '}
            {formatStorageBytes(tenant.allocatedQuotaBytes)}
          </span>
        </div>
        <Progress percent={usedPct} strokeColor={BRAND_COLORS.brownPrimary} className="mt-2 mb-0" />
      </div>
    </Card>
  );
}
