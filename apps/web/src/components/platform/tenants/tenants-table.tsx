'use client';

import Link from 'next/link';
import { EyeOutlined } from '@ant-design/icons';
import { Button, Progress, Table, Tag } from 'antd';
import type { TenantSummaryItem } from '@v1-docstor/contracts';
import {
  formatStorageBytes,
  formatUtcTimestamp,
  TenantStatusTag,
} from '@/components/platform/platform-badges';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface TenantsTableProps {
  items: TenantSummaryItem[];
  loading: boolean;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number, pageSize: number) => void;
}

export function TenantsTable({
  items,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
}: TenantsTableProps) {
  return (
    <Table<TenantSummaryItem>
      rowKey="id"
      loading={loading}
      dataSource={items}
      scroll={{ x: 960 }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        onChange: onPageChange,
      }}
      columns={[
        {
          title: 'Organisation',
          render: (_, row) => (
            <div>
              <div className="flex items-center gap-2">
                <Link
                  href={`/platform/tenants/${row.id}`}
                  className="font-semibold text-[#29251F] hover:text-[#764E01]"
                >
                  {row.displayName}
                </Link>
                {row.isDemoFixture ? <Tag color="default">Demo</Tag> : null}
              </div>
              <div className="text-[12px] text-[#5F5F5F]">
                {row.legalName} · <code className="text-[11.5px]">{row.slug}</code>
              </div>
            </div>
          ),
        },
        {
          title: 'Type & Country',
          render: (_, row) => (
            <div>
              <div className="text-[13px] text-[#29251F]">{row.tenantType.replace(/_/g, ' ')}</div>
              <div className="text-[12px] text-[#5F5F5F]">
                {row.countryCode} · {row.timezone}
              </div>
            </div>
          ),
        },
        {
          title: 'Status',
          dataIndex: 'status',
          render: (status: string) => <TenantStatusTag status={status} />,
        },
        {
          title: 'Onboarding',
          render: (_, row) => {
            if (row.onboardingStatus === 'active_admin') {
              return (
                <Tag color="green">
                  {row.activeMemberCount} active member{row.activeMemberCount === 1 ? '' : 's'}
                </Tag>
              );
            }
            if (row.onboardingStatus === 'invitation_pending') {
              return <Tag color="gold">Admin invite pending</Tag>;
            }
            return <Tag color="default">Unassigned</Tag>;
          },
        },
        {
          title: 'Storage Quota',
          width: 190,
          render: (_, row) => {
            const quota = Number(row.allocatedQuotaBytes);
            const used = Number(row.usedBytes);
            const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
            return (
              <div>
                <div className="flex justify-between text-[12px] text-[#5F5F5F]">
                  <span>{formatStorageBytes(row.usedBytes)}</span>
                  <span>{formatStorageBytes(row.allocatedQuotaBytes)}</span>
                </div>
                <Progress
                  percent={pct}
                  showInfo={false}
                  size="small"
                  strokeColor={BRAND_COLORS.brownPrimary}
                />
              </div>
            );
          },
        },
        {
          title: 'Created',
          dataIndex: 'createdAt',
          render: (iso: string) => (
            <span className="text-[12.5px] text-[#5F5F5F]">{formatUtcTimestamp(iso)}</span>
          ),
        },
        {
          title: 'Action',
          width: 110,
          render: (_, row) => (
            <Link href={`/platform/tenants/${row.id}`}>
              <Button size="small" icon={<EyeOutlined />}>
                Manage
              </Button>
            </Link>
          ),
        },
      ]}
    />
  );
}
