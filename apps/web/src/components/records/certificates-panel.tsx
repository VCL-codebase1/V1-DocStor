'use client';

import { Table, Tag } from 'antd';
import type { DisposalCertificateItem } from '@v1-docstor/contracts';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { formatBytes } from './records-badges';

export function CertificatesPanel({
  items,
  isLoading,
  isError,
  onRetry,
}: {
  items: DisposalCertificateItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  if (isLoading) return <LoadingState rows={4} />;
  if (isError) return <ErrorState onRetry={onRetry} />;

  return (
    <Table<DisposalCertificateItem>
      size="small"
      rowKey="id"
      dataSource={items}
      scroll={{ x: 860 }}
      locale={{ emptyText: 'No disposal certificates have been issued.' }}
      columns={[
        {
          title: 'Certificate #',
          dataIndex: 'certificateNumber',
          render: (v: string) => <span className="font-mono font-semibold">{v}</span>,
        },
        {
          title: 'Record',
          render: (_, r) => (
            <div>
              <strong>{r.documentTitle}</strong>
              <div className="font-mono text-xs text-[#5F5F5F]">{r.documentReference}</div>
            </div>
          ),
        },
        {
          title: 'Policy',
          render: (_, r) => r.policyName ?? 'Manual authorised disposal',
        },
        {
          title: 'Files / Space Freed',
          render: (_, r) => (
            <Tag>
              {r.filesDeletedCount} file(s) · {formatBytes(r.bytesFreed)}
            </Tag>
          ),
        },
        {
          title: 'Disposed By',
          render: (_, r) => (
            <div className="text-xs">
              <div>{r.disposedByDisplayName}</div>
              <div className="text-[#5F5F5F]">{formatDateShort(r.disposedAt)}</div>
            </div>
          ),
        },
        {
          title: 'Reason',
          dataIndex: 'disposalReason',
          ellipsis: true,
        },
      ]}
    />
  );
}
