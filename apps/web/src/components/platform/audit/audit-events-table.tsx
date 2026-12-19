'use client';

import { CodeOutlined } from '@ant-design/icons';
import { Button, Table, Tag } from 'antd';
import type { PlatformAuditEventItem } from '@v1-docstor/contracts';
import { AuditOutcomeTag, formatUtcTimestamp } from '@/components/platform/platform-badges';

interface AuditEventsTableProps {
  items: PlatformAuditEventItem[];
  loading: boolean;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number, pageSize: number) => void;
  onInspect: (event: PlatformAuditEventItem) => void;
}

export function AuditEventsTable({
  items,
  loading,
  page,
  pageSize,
  total,
  onPageChange,
  onInspect,
}: AuditEventsTableProps) {
  return (
    <Table<PlatformAuditEventItem>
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
          title: 'Occurred (UTC)',
          dataIndex: 'occurredAt',
          width: 170,
          render: (iso: string) => (
            <span className="text-[12.5px] text-[#5F5F5F]">{formatUtcTimestamp(iso)}</span>
          ),
        },
        {
          title: 'Event Type',
          dataIndex: 'eventType',
          render: (evt: string) => <code className="text-[12.5px] text-[#29251F]">{evt}</code>,
        },
        {
          title: 'Actor',
          render: (_, row) => (
            <div>
              <div className="text-[13px] font-medium text-[#29251F]">
                {row.actorDisplayName ?? 'System'}
              </div>
              <Tag color={row.actorType === 'platform_admin' ? 'purple' : 'default'}>
                {row.actorType}
              </Tag>
            </div>
          ),
        },
        {
          title: 'Scope / Target',
          render: (_, row) => (
            <div className="text-[12.5px] text-[#5F5F5F]">
              <div>{row.tenantName ?? 'Platform'}</div>
              <div>
                {row.targetEntityType}: <code>{row.targetEntityId ?? '—'}</code>
              </div>
            </div>
          ),
        },
        {
          title: 'Outcome',
          dataIndex: 'outcome',
          width: 100,
          render: (o: string) => <AuditOutcomeTag outcome={o} />,
        },
        {
          title: 'Metadata',
          width: 100,
          render: (_, row) => (
            <Button size="small" icon={<CodeOutlined />} onClick={() => onInspect(row)}>
              Inspect
            </Button>
          ),
        },
      ]}
    />
  );
}
