'use client';

import { EyeOutlined } from '@ant-design/icons';
import { Button, Table, Tag, type TableColumnsType } from 'antd';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface TenantAuditTableProps {
  items: TenantAuditEventItem[];
  loading: boolean;
  page: number;
  total: number;
  onPageChange: (page: number) => void;
  onInspect: (event: TenantAuditEventItem) => void;
}

export function TenantAuditTable({
  items,
  loading,
  page,
  total,
  onPageChange,
  onInspect,
}: TenantAuditTableProps) {
  const columns: TableColumnsType<TenantAuditEventItem> = [
    {
      title: 'Event',
      key: 'event',
      render: (_, ev) => (
        <div>
          <strong title={ev.eventType}>{ev.eventType.replace(/[._]/g, ' ')}</strong>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            {ev.targetEntityType}
            {ev.targetEntityId ? ` · ${ev.targetEntityId.slice(0, 8)}…` : ''}
          </div>
        </div>
      ),
    },
    {
      title: 'Actor',
      key: 'actor',
      render: (_, ev) => (
        <div>
          <span className="font-medium">{ev.actorDisplayName ?? 'System'}</span>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            {ev.actorType}
          </div>
        </div>
      ),
    },
    {
      title: 'Outcome',
      dataIndex: 'outcome',
      width: 110,
      render: (val: string) => (
        <Tag color={val === 'success' ? 'success' : val === 'denied' ? 'warning' : 'error'}>
          {val}
        </Tag>
      ),
    },
    {
      title: 'Occurred',
      dataIndex: 'occurredAt',
      width: 140,
      render: (val: string) => formatDateShort(val),
    },
    {
      title: 'Inspect',
      key: 'inspect',
      width: 90,
      render: (_, ev) => (
        <Button size="small" icon={<EyeOutlined />} onClick={() => onInspect(ev)}>
          View
        </Button>
      ),
    },
  ];

  return (
    <Table<TenantAuditEventItem>
      rowKey="id"
      loading={loading}
      columns={columns}
      dataSource={items}
      scroll={{ x: 760 }}
      size="middle"
      pagination={{ current: page, pageSize: 20, total, onChange: onPageChange }}
    />
  );
}
