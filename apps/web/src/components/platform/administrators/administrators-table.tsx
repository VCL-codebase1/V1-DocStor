'use client';

import { EyeOutlined } from '@ant-design/icons';
import { Button, Table, Tag } from 'antd';
import type { PlatformAdminItem } from '@v1-docstor/contracts';
import { AdminStatusTag, formatUtcTimestamp } from '@/components/platform/platform-badges';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface AdministratorsTableProps {
  items: PlatformAdminItem[];
  loading: boolean;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number, pageSize: number) => void;
  onSelect: (admin: PlatformAdminItem) => void;
  onAction: (admin: PlatformAdminItem, action: 'suspend' | 'reactivate' | 'revoke') => void;
}

export function AdministratorsTable({
  items,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  onSelect,
  onAction,
}: AdministratorsTableProps) {
  return (
    <Table<PlatformAdminItem>
      rowKey="assignmentId"
      loading={loading}
      dataSource={items}
      scroll={{ x: 860 }}
      pagination={{
        current: page,
        pageSize,
        total,
        onChange: onPageChange,
      }}
      columns={[
        {
          title: 'Administrator',
          render: (_, row) => (
            <div>
              <div className="font-semibold text-[#29251F]">{row.displayName}</div>
              <div className="text-[12px] text-[#5F5F5F]">
                {row.email ?? 'Identity verified via Supabase Auth'}
              </div>
            </div>
          ),
        },
        {
          title: 'Platform Role',
          dataIndex: 'platformRole',
          render: (role: string) => (
            <Tag
              style={{
                backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                color: BRAND_COLORS.sunsetYellowInk,
                borderColor: BRAND_COLORS.sunsetYellow,
              }}
            >
              {role}
            </Tag>
          ),
        },
        {
          title: 'Assignment',
          dataIndex: 'assignmentStatus',
          render: (s: string) => <AdminStatusTag status={s} />,
        },
        {
          title: 'MFA Posture',
          dataIndex: 'mfaEnrolled',
          render: (enrolled: boolean | null) =>
            enrolled === true ? (
              <Tag color="green">TOTP Verified</Tag>
            ) : enrolled === false ? (
              <Tag color="orange">Pending TOTP</Tag>
            ) : (
              <Tag color="default">Unknown</Tag>
            ),
        },
        {
          title: 'Last Sign-In',
          dataIndex: 'lastLoginAt',
          render: (iso: string | null) => (
            <span className="text-[12.5px] text-[#5F5F5F]">{formatUtcTimestamp(iso)}</span>
          ),
        },
        {
          title: 'Actions',
          render: (_, row) => (
            <div className="flex flex-wrap gap-1.5">
              <Button size="small" icon={<EyeOutlined />} onClick={() => onSelect(row)}>
                Details
              </Button>
              {row.assignmentStatus === 'active' ? (
                <Button size="small" onClick={() => onAction(row, 'suspend')}>
                  Suspend
                </Button>
              ) : null}
              {row.assignmentStatus === 'suspended' ? (
                <Button
                  size="small"
                  type="primary"
                  onClick={() => onAction(row, 'reactivate')}
                  style={{
                    backgroundColor: BRAND_COLORS.brownPrimary,
                    borderColor: BRAND_COLORS.brownPrimary,
                  }}
                >
                  Reactivate
                </Button>
              ) : null}
              {row.assignmentStatus !== 'revoked' ? (
                <Button size="small" danger onClick={() => onAction(row, 'revoke')}>
                  Revoke
                </Button>
              ) : null}
            </div>
          ),
        },
      ]}
    />
  );
}
