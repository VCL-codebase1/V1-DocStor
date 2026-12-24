'use client';
import { RefreshButton, type RefreshTargets } from '@/components/shared/refresh-button';

import { Button, Table, Tag } from 'antd';
import { DownloadOutlined, PlusOutlined } from '@ant-design/icons';
import type { DocumentVersionItem } from '@v1-docstor/contracts';
import {
  LifecycleStatusBadge,
  ProcessingStatusBadge,
} from '@/components/documents/shared/document-badges';
import { formatBytesCompact, formatDateShort } from '@/components/tenant/shared/tenant-badges';

interface DocumentVersionsPanelProps {
  refresh: RefreshTargets;
  versions: DocumentVersionItem[];
  canCreateVersion: boolean;
  canDownload: boolean;
  onNewRevision: () => void;
  onDownload: (fileId: string) => void;
}

export function DocumentVersionsPanel({
  refresh,
  versions,
  canCreateVersion,
  canDownload,
  onNewRevision,
  onDownload,
}: DocumentVersionsPanelProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-[#5F5F5F]">
          All prior versions and files are preserved immutably.
        </span>
        <div className="flex items-center gap-2">
          <RefreshButton size="small" queries={refresh} />
          {canCreateVersion ? (
            <Button type="primary" size="small" icon={<PlusOutlined />} onClick={onNewRevision}>
              New revision
            </Button>
          ) : null}
        </div>
      </div>

      <Table<DocumentVersionItem>
        rowKey="id"
        size="small"
        pagination={false}
        dataSource={versions}
        columns={[
          {
            title: 'Version',
            dataIndex: 'versionLabel',
            render: (v: string) => <Tag color="gold">{v}</Tag>,
          },
          { title: 'Status', render: (_, r) => <LifecycleStatusBadge status={r.status} /> },
          { title: 'Revision Reason', dataIndex: 'revisionReason' },
          { title: 'Author', dataIndex: 'createdByDisplayName' },
          {
            title: 'File & Scan Status',
            render: (_, r) =>
              r.files.length === 0 ? (
                <span className="text-[12px] text-[#5F5F5F]">No file</span>
              ) : (
                <div className="space-y-1">
                  {r.files.map((f) => (
                    <div key={f.id} className="flex flex-wrap items-center gap-2 text-[12px]">
                      <span>{f.originalFilename}</span>
                      <span className="text-[#5F5F5F]">
                        ({formatBytesCompact(f.actualSizeBytes ?? f.declaredSizeBytes)})
                      </span>
                      <ProcessingStatusBadge status={f.processingStatus} />
                      {canDownload && f.processingStatus === 'available' && f.isPromoted ? (
                        <Button
                          size="small"
                          type="link"
                          icon={<DownloadOutlined />}
                          onClick={() => onDownload(f.id)}
                        >
                          Download
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ),
          },
          {
            title: 'Created',
            dataIndex: 'createdAt',
            render: (v: string) => formatDateShort(v),
          },
        ]}
      />
    </div>
  );
}
