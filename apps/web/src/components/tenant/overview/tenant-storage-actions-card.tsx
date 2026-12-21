'use client';

import Link from 'next/link';
import {
  ApartmentOutlined,
  AuditOutlined,
  MailOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Button, Card, Progress, Typography } from 'antd';
import { formatBytesCompact } from '@/components/tenant/shared/tenant-badges';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface TenantStorageActionsCardProps {
  usedBytes: string | null;
  allocatedQuotaBytes: string | null;
  canManageOrg: boolean;
  canManageUsers: boolean;
  canManageRoles: boolean;
  canManageInvitations: boolean;
  canReadAudit: boolean;
}

function computeQuotaPercent(usedBytes: string, allocatedBytes: string): number {
  const used = Number(usedBytes);
  const allocated = Number(allocatedBytes);
  if (!Number.isFinite(used) || !Number.isFinite(allocated) || allocated <= 0) return 0;
  return Math.min(100, Math.round((used / allocated) * 100));
}

export function TenantStorageActionsCard({
  usedBytes,
  allocatedQuotaBytes,
  canManageOrg,
  canManageUsers,
  canManageRoles,
  canManageInvitations,
  canReadAudit,
}: TenantStorageActionsCardProps) {
  const quotaPercent = computeQuotaPercent(usedBytes ?? '0', allocatedQuotaBytes ?? '0');

  return (
    <div className="space-y-4">
      {allocatedQuotaBytes !== null && usedBytes !== null && (
        <Card
          title="Storage allocation (platform-controlled)"
          style={{ borderColor: UI_COLORS.border }}
        >
          <div className="flex items-baseline justify-between gap-2">
            <Typography.Text strong style={{ fontSize: 16 }}>
              {formatBytesCompact(usedBytes)} used
            </Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              of {formatBytesCompact(allocatedQuotaBytes)} allocated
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
            Storage quota is managed by Platform Administration. See Overview for reservations and
            remaining capacity.
          </Typography.Paragraph>
        </Card>
      )}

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
  );
}
