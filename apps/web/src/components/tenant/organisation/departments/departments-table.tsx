'use client';

import { Button, Space, Table, type TableColumnsType } from 'antd';
import type { DepartmentSummaryItem } from '@v1-docstor/contracts';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';

interface DepartmentsTableProps {
  items: DepartmentSummaryItem[];
  loading: boolean;
  page: number;
  total: number;
  canManageLifecycle: boolean;
  onPageChange: (page: number) => void;
  onLifecycleAction: (
    department: DepartmentSummaryItem,
    action: 'suspend' | 'reactivate' | 'archive',
  ) => void;
}

export function DepartmentsTable({
  items,
  loading,
  page,
  total,
  canManageLifecycle,
  onPageChange,
  onLifecycleAction,
}: DepartmentsTableProps) {
  const columns: TableColumnsType<DepartmentSummaryItem> = [
    {
      title: 'Department',
      key: 'name',
      render: (_, row) => (
        <div>
          <div className="font-semibold text-[#29251F]">{row.name}</div>
          <div className="text-[12px] text-[#5F5F5F]">{row.code}</div>
        </div>
      ),
    },
    { title: 'Company', dataIndex: 'companyName' },
    {
      title: 'Parent Department',
      dataIndex: 'parentDepartmentName',
      render: (val: string | null) => val ?? 'Top-level',
    },
    { title: 'Members', dataIndex: 'memberCount' },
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
      scroll={{ x: 780 }}
      pagination={{ current: page, pageSize: 20, total, onChange: onPageChange }}
    />
  );
}
