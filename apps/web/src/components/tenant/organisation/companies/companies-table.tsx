'use client';

import Link from 'next/link';
import { Button, Space, Table, type TableColumnsType } from 'antd';
import type { CompanySummaryItem } from '@v1-docstor/contracts';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';

interface CompaniesTableProps {
  items: CompanySummaryItem[];
  loading: boolean;
  page: number;
  total: number;
  canManageLifecycle: boolean;
  onPageChange: (page: number) => void;
  onLifecycleAction: (
    company: CompanySummaryItem,
    action: 'suspend' | 'reactivate' | 'archive',
  ) => void;
}

export function CompaniesTable({
  items,
  loading,
  page,
  total,
  canManageLifecycle,
  onPageChange,
  onLifecycleAction,
}: CompaniesTableProps) {
  const columns: TableColumnsType<CompanySummaryItem> = [
    {
      title: 'Company',
      key: 'name',
      render: (_, row) => (
        <div>
          <Link
            href={`/organisation/companies/${row.id}`}
            className="font-semibold text-[#764E01] hover:underline"
          >
            {row.displayName}
          </Link>
          <div className="text-[12px] text-[#5F5F5F]">
            {row.companyCode} · {row.legalName}
          </div>
        </div>
      ),
    },
    {
      title: 'Parent Company',
      dataIndex: 'parentCompanyName',
      render: (val: string | null) => val ?? 'Root entity',
    },
    {
      title: 'Type',
      dataIndex: 'companyType',
      render: (val: string) => val.replace(/_/g, ' '),
    },
    {
      title: 'Structure',
      key: 'structure',
      render: (_, row) => (
        <span className="text-[12.5px] text-[#5F5F5F]">
          {row.departmentCount} depts · {row.branchCount} branches · {row.activeMemberCount} members
        </span>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      render: (val: string) => <OrgStatusTag status={val} />,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, row) => (
        <Space size="small">
          <Link href={`/organisation/companies/${row.id}`}>
            <Button size="small">View</Button>
          </Link>
          {canManageLifecycle && row.status === 'active' ? (
            <Button size="small" onClick={() => onLifecycleAction(row, 'suspend')}>
              Suspend
            </Button>
          ) : null}
          {canManageLifecycle && (row.status === 'suspended' || row.status === 'inactive') ? (
            <Button size="small" onClick={() => onLifecycleAction(row, 'reactivate')}>
              Reactivate
            </Button>
          ) : null}
          {canManageLifecycle && row.status !== 'archived' ? (
            <Button size="small" danger onClick={() => onLifecycleAction(row, 'archive')}>
              Archive
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <Table
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={items}
      scroll={{ x: 860 }}
      pagination={{ current: page, pageSize: 15, total, onChange: onPageChange }}
    />
  );
}
