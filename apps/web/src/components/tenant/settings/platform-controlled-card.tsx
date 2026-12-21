'use client';

import { LockOutlined } from '@ant-design/icons';
import { Card, Descriptions, Progress } from 'antd';
import type { TenantSettingsItem } from '@v1-docstor/contracts';
import {
  formatBytesCompact,
  formatDateShort,
  OrgStatusTag,
} from '@/components/tenant/shared/tenant-badges';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

export function PlatformControlledCard({ settings }: { settings: TenantSettingsItem }) {
  const used = Number(settings.usedBytes);
  const allocated = Number(settings.allocatedQuotaBytes);
  const percent =
    Number.isFinite(used) && Number.isFinite(allocated) && allocated > 0
      ? Math.min(100, Math.round((used / allocated) * 100))
      : 0;

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <LockOutlined /> Platform-controlled (read-only)
        </span>
      }
      style={{ borderColor: UI_COLORS.border }}
    >
      <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" bordered>
        <Descriptions.Item label="Tenant ID">
          <code>{settings.tenantId}</code>
        </Descriptions.Item>
        <Descriptions.Item label="Tenant Slug">
          <code>{settings.slug}</code>
        </Descriptions.Item>
        <Descriptions.Item label="Status">
          <OrgStatusTag status={settings.status} />
        </Descriptions.Item>
        <Descriptions.Item label="Tenant Type">{settings.tenantType}</Descriptions.Item>
        <Descriptions.Item label="Country">{settings.countryCode}</Descriptions.Item>
        <Descriptions.Item label="Last Reviewed">
          {formatDateShort(settings.settingsReviewedAt)}
        </Descriptions.Item>
      </Descriptions>

      <div className="mt-4">
        <div className="flex items-baseline justify-between text-[13px]">
          <span className="font-medium">Allocated storage quota</span>
          <span style={{ color: UI_COLORS.textSecondary }}>
            {formatBytesCompact(settings.usedBytes)} /{' '}
            {formatBytesCompact(settings.allocatedQuotaBytes)}
          </span>
        </div>
        <Progress
          percent={percent}
          strokeColor={BRAND_COLORS.brownPrimary}
          railColor={UI_COLORS.trackBg}
          showInfo={false}
          className="mt-1.5"
        />
      </div>
    </Card>
  );
}
