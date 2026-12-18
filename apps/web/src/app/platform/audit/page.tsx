'use client';

import { useState } from 'react';
import { CodeOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Descriptions, Input, Modal, Select, Table, Tag } from 'antd';
import type { PlatformAuditEventItem } from '@v1-docstor/contracts';
import { AuditOutcomeTag, formatUtcTimestamp } from '@/components/platform/platform-badges';
import { usePlatformAuditEvents } from '@/hooks/platform/use-platform-api';

export default function PlatformAuditPage() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'success' | 'denied' | 'failure' | undefined>(undefined);
  const [selectedEvent, setSelectedEvent] = useState<PlatformAuditEventItem | null>(null);

  const { data, isLoading } = usePlatformAuditEvents({
    page,
    pageSize,
    search: search.trim() || undefined,
    outcome,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F]">
          Platform Audit &amp; Security Log
        </h1>
        <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
          Immutable record of administrative operations, security denials, and invitation
          dispatches. Document-level tenant business events remain isolated.
        </p>
      </div>

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search event type, target, or correlation ID"
            className="max-w-sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="Outcome"
            className="w-40"
            value={outcome}
            onChange={(v) => {
              setOutcome(v);
              setPage(1);
            }}
            options={[
              { value: 'success', label: 'Success' },
              { value: 'denied', label: 'Denied' },
              { value: 'failure', label: 'Failure' },
            ]}
          />
        </div>

        <Table<PlatformAuditEventItem>
          rowKey="id"
          loading={isLoading}
          dataSource={data?.items ?? []}
          scroll={{ x: 960 }}
          pagination={{
            current: page,
            pageSize,
            total: data?.total ?? 0,
            showSizeChanger: true,
            onChange: (nextPage, nextSize) => {
              setPage(nextPage);
              setPageSize(nextSize);
            },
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
                <Button size="small" icon={<CodeOutlined />} onClick={() => setSelectedEvent(row)}>
                  Inspect
                </Button>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={selectedEvent !== null}
        onCancel={() => setSelectedEvent(null)}
        footer={null}
        width={600}
        title="Audit Event Payload"
      >
        {selectedEvent ? (
          <div className="space-y-4">
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Event Type">
                <code>{selectedEvent.eventType}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Correlation ID">
                <code>{selectedEvent.correlationId ?? 'None'}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Occurred At">
                {formatUtcTimestamp(selectedEvent.occurredAt)}
              </Descriptions.Item>
            </Descriptions>
            <pre className="max-h-72 overflow-auto rounded-lg border border-[#E8E4DD] bg-[#FCF9F2] p-3 text-[12px] text-[#29251F]">
              {JSON.stringify(selectedEvent.metadata, null, 2)}
            </pre>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
