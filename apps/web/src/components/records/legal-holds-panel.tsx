'use client';

import Link from 'next/link';
import { Button, Table, Tag } from 'antd';
import { LockOutlined, PlusOutlined, UnlockOutlined } from '@ant-design/icons';
import type { LegalHoldItem } from '@v1-docstor/contracts';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { formatHoldScope } from './records-badges';

export function LegalHoldsPanel({
  items,
  isLoading,
  isError,
  onRetry,
  onCreate,
  onRelease,
}: {
  items: LegalHoldItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onCreate: () => void;
  onRelease: (hold: LegalHoldItem) => void;
}) {
  if (isLoading) return <LoadingState rows={4} />;
  if (isError) return <ErrorState onRetry={onRetry} />;

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button type="primary" danger icon={<PlusOutlined />} onClick={onCreate}>
          Apply legal hold
        </Button>
      </div>
      <Table<LegalHoldItem>
        size="small"
        rowKey="id"
        dataSource={items}
        scroll={{ x: 920 }}
        locale={{ emptyText: 'No legal holds have been recorded.' }}
        columns={[
          {
            title: 'Reference & Title',
            render: (_, r) => (
              <div>
                <span className="font-mono text-xs font-semibold">{r.referenceCode}</span>
                <div>{r.title}</div>
              </div>
            ),
          },
          {
            title: 'Scope',
            render: (_, r) => (
              <div>
                <Tag>{formatHoldScope(r.scopeType)}</Tag>
                <div className="text-xs text-[#5F5F5F]">
                  {r.scopeType === 'document' && r.documentId ? (
                    <Link href={`/documents/${r.documentId}`}>{r.documentReference}</Link>
                  ) : r.scopeType === 'company' ? (
                    r.companyName
                  ) : (
                    'Entire workspace'
                  )}
                </div>
              </div>
            ),
          },
          {
            title: 'Status',
            render: (_, r) =>
              r.status === 'active' ? (
                <Tag icon={<LockOutlined />} color="red">
                  Active
                </Tag>
              ) : (
                <Tag icon={<UnlockOutlined />}>Released</Tag>
              ),
          },
          {
            title: 'Placed',
            render: (_, r) => (
              <div className="text-xs">
                <div>{r.placedByDisplayName}</div>
                <div className="text-[#5F5F5F]">{formatDateShort(r.placedAt)}</div>
              </div>
            ),
          },
          {
            title: 'Justification',
            dataIndex: 'reason',
            ellipsis: true,
          },
          {
            title: 'Actions',
            render: (_, r) =>
              r.status === 'active' ? (
                <Button size="small" onClick={() => onRelease(r)}>
                  Release
                </Button>
              ) : (
                <span className="text-xs text-[#5F5F5F]">
                  {r.releasedAt ? formatDateShort(r.releasedAt) : 'Released'}
                </span>
              ),
          },
        ]}
      />
    </div>
  );
}
