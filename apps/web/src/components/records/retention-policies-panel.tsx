'use client';

import { Button, Space, Table, Tag } from 'antd';
import { EditOutlined, InboxOutlined, PlusOutlined } from '@ant-design/icons';
import type { RetentionPolicyItem } from '@v1-docstor/contracts';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { formatDispositionAction, formatRetentionTrigger } from './records-badges';

export function RetentionPoliciesPanel({
  items,
  isLoading,
  isError,
  onRetry,
  onCreate,
  onEdit,
  onArchive,
}: {
  items: RetentionPolicyItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (policy: RetentionPolicyItem) => void;
  onArchive: (policy: RetentionPolicyItem) => void;
}) {
  if (isLoading) return <LoadingState rows={4} />;
  if (isError) return <ErrorState onRetry={onRetry} />;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button type="primary" icon={<PlusOutlined />} onClick={onCreate}>
          New retention policy
        </Button>
      </div>
      <Table<RetentionPolicyItem>
        size="small"
        rowKey="id"
        dataSource={items}
        scroll={{ x: 860 }}
        locale={{ emptyText: 'No retention policies configured yet.' }}
        columns={[
          {
            title: 'Policy',
            render: (_, r) => (
              <div>
                <strong>{r.name}</strong>
                {r.description ? (
                  <div className="text-xs text-[#5F5F5F]">{r.description}</div>
                ) : null}
              </div>
            ),
          },
          {
            title: 'Scope',
            render: (_, r) => (
              <div className="text-xs">
                <div>{r.companyName ?? 'All companies'}</div>
                <div className="text-[#5F5F5F]">
                  {r.categoryCode ? `${r.categoryCode} — ${r.categoryName}` : 'All categories'}
                </div>
              </div>
            ),
          },
          {
            title: 'Duration',
            render: (_, r) =>
              r.dispositionAction === 'permanent_archive'
                ? 'Permanent'
                : `${r.retentionYears}y ${r.retentionMonths}m`,
          },
          {
            title: 'Trigger',
            render: (_, r) =>
              r.dispositionAction === 'permanent_archive'
                ? '—'
                : formatRetentionTrigger(r.triggerEvent),
          },
          {
            title: 'Rule',
            render: (_, r) => formatDispositionAction(r.dispositionAction),
          },
          {
            title: 'Status',
            render: (_, r) => (
              <Tag color={r.status === 'active' ? 'green' : 'default'}>{r.status}</Tag>
            ),
          },
          {
            title: 'Actions',
            render: (_, r) =>
              r.status === 'active' ? (
                <Space size="small">
                  <Button size="small" icon={<EditOutlined />} onClick={() => onEdit(r)}>
                    Edit
                  </Button>
                  <Button size="small" danger icon={<InboxOutlined />} onClick={() => onArchive(r)}>
                    Archive
                  </Button>
                </Space>
              ) : null,
          },
        ]}
      />
    </div>
  );
}
