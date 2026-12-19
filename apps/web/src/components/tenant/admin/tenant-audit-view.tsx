'use client';

import { useState } from 'react';
import { EyeOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import {
  Button,
  Card,
  Descriptions,
  Input,
  Modal,
  Select,
  Table,
  Tag,
  type TableColumnsType,
} from 'antd';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { formatDateShort } from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantAuditEvents } from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

export function TenantAuditView({ showAdminTabs = true }: { showAdminTabs?: boolean }) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'success' | 'denied' | 'failure' | undefined>(undefined);
  const [eventType, setEventType] = useState('');
  const [page, setPage] = useState(1);
  const [inspected, setInspected] = useState<TenantAuditEventItem | null>(null);

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'audit', { page, search, outcome, eventType }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchTenantAuditEvents(token, tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        outcome,
        eventType: eventType || undefined,
      });
    },
  });

  const columns: TableColumnsType<TenantAuditEventItem> = [
    {
      title: 'Event',
      key: 'event',
      render: (_, ev) => (
        <div>
          <code className="text-[12px] font-semibold">{ev.eventType}</code>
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
        <Button size="small" icon={<EyeOutlined />} onClick={() => setInspected(ev)}>
          View
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Audit Log"
        description="Immutable security and administrative event trail scoped to your authorised tenant access."
      />

      {showAdminTabs ? <AdministrationTabs /> : null}

      <Card style={{ borderColor: UI_COLORS.border }}>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search audit events..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Input
            allowClear
            placeholder="Filter by event type..."
            value={eventType}
            onChange={(e) => {
              setEventType(e.target.value);
              setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            allowClear
            placeholder="Outcome"
            value={outcome}
            onChange={(v) => {
              setOutcome(v);
              setPage(1);
            }}
            className="w-full sm:w-40"
            options={[
              { value: 'success', label: 'Success' },
              { value: 'denied', label: 'Denied' },
              { value: 'failure', label: 'Failure' },
            ]}
          />
        </div>

        {query.isError ? (
          <ErrorState
            title="Unable to load audit events"
            description={query.error instanceof Error ? query.error.message : 'Unexpected error.'}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <Table<TenantAuditEventItem>
            rowKey="id"
            loading={query.isLoading}
            columns={columns}
            dataSource={query.data?.items ?? []}
            scroll={{ x: 760 }}
            size="middle"
            pagination={{
              current: page,
              pageSize: 20,
              total: query.data?.total ?? 0,
              onChange: setPage,
            }}
          />
        )}
      </Card>

      <Modal
        open={inspected !== null}
        onCancel={() => setInspected(null)}
        footer={null}
        maskClosable={false}
        keyboard={false}
        width={680}
        title="Audit Event Details"
      >
        {inspected ? (
          <div className="space-y-4">
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Event Type">
                <code>{inspected.eventType}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Target">
                {inspected.targetEntityType} ({inspected.targetEntityId ?? '—'})
              </Descriptions.Item>
              <Descriptions.Item label="Outcome">{inspected.outcome}</Descriptions.Item>
              <Descriptions.Item label="Correlation ID">
                <code>{inspected.correlationId ?? 'None'}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Occurred At">{inspected.occurredAt}</Descriptions.Item>
            </Descriptions>
            <div>
              <div className="mb-1 text-[12px] font-semibold">Metadata</div>
              <pre
                className="max-h-52 overflow-auto rounded-lg border p-3 text-[12px]"
                style={{
                  borderColor: UI_COLORS.border,
                  backgroundColor: UI_COLORS.surfaceWarm,
                }}
              >
                {JSON.stringify(inspected.metadata, null, 2)}
              </pre>
            </div>
            {inspected.beforeState || inspected.afterState ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-[12px] font-semibold">Before state</div>
                  <pre
                    className="max-h-40 overflow-auto rounded-lg border p-2 text-[11px]"
                    style={{
                      borderColor: UI_COLORS.border,
                      backgroundColor: UI_COLORS.surfaceWarm,
                    }}
                  >
                    {JSON.stringify(inspected.beforeState, null, 2)}
                  </pre>
                </div>
                <div>
                  <div className="mb-1 text-[12px] font-semibold">After state</div>
                  <pre
                    className="max-h-40 overflow-auto rounded-lg border p-2 text-[11px]"
                    style={{
                      borderColor: UI_COLORS.border,
                      backgroundColor: UI_COLORS.surfaceWarm,
                    }}
                  >
                    {JSON.stringify(inspected.afterState, null, 2)}
                  </pre>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
