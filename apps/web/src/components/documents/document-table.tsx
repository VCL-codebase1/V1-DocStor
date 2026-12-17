'use client';

import { DownloadOutlined, InfoCircleOutlined, ShareAltOutlined } from '@ant-design/icons';
import { Button, Card, Popover, Space, Table, Tooltip, type TableProps } from 'antd';
import { FileTypeBadge } from '@/components/shared/brand-icons';
import { ClassificationBadge, StatusBadge } from '@/components/shared/status-badge';
import type { LibraryDocument } from '@/types/presentation';

interface DocumentTableProps {
  documents: LibraryDocument[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
}

const COLUMNS: TableProps<LibraryDocument>['columns'] = [
  {
    title: 'Document name',
    dataIndex: 'title',
    key: 'title',
    width: 225,
    render: (_: string, doc) => (
      <div className="flex items-center gap-2.5">
        <FileTypeBadge kind={doc.fileKind} size={30} />
        <div className="min-w-0">
          <div className="truncate font-semibold text-[#29251F]">{doc.fileName}</div>
          <div className="text-xs text-[#5F5F5F]">{doc.reference}</div>
        </div>
      </div>
    ),
  },
  {
    title: 'Company',
    dataIndex: 'companyName',
    key: 'companyName',
    width: 118,
  },
  {
    title: 'Owner',
    dataIndex: 'ownerName',
    key: 'ownerName',
    width: 115,
  },
  {
    title: 'Revision',
    dataIndex: 'revision',
    key: 'revision',
    width: 72,
  },
  {
    title: 'Status',
    dataIndex: 'status',
    key: 'status',
    width: 140,
    render: (status: LibraryDocument['status']) => <StatusBadge status={status} />,
  },
  {
    title: 'Classification',
    dataIndex: 'classification',
    key: 'classification',
    width: 108,
    render: (level: LibraryDocument['classification']) => <ClassificationBadge level={level} />,
  },
  {
    title: 'Last modified',
    dataIndex: 'lastModifiedLabel',
    key: 'lastModifiedLabel',
    width: 96,
  },
  {
    title: 'Actions',
    key: 'actions',
    width: 96,
    render: (_: unknown, doc) => (
      <Space size={2}>
        <Tooltip title="Sharing requires backend RBAC (PROMPT-004)">
          <Button
            type="text"
            size="small"
            disabled
            aria-label={`Share ${doc.reference}`}
            icon={<ShareAltOutlined />}
          />
        </Tooltip>
        <Tooltip title="Download requires signed storage URLs (PROMPT-004)">
          <Button
            type="text"
            size="small"
            disabled
            aria-label={`Download ${doc.reference}`}
            icon={<DownloadOutlined />}
          />
        </Tooltip>
        <Popover
          trigger="click"
          placement="left"
          title={doc.title}
          content={
            <div className="w-60 space-y-1 text-xs text-[#5F5F5F]">
              <div>
                <strong className="text-[#29251F]">Reference:</strong> {doc.reference}
              </div>
              <div>
                <strong className="text-[#29251F]">Category:</strong> {doc.category}
              </div>
              <div>
                <strong className="text-[#29251F]">Department:</strong> {doc.department}
              </div>
              <div>
                <strong className="text-[#29251F]">Owner:</strong> {doc.ownerName}
              </div>
            </div>
          }
        >
          <Button
            type="text"
            size="small"
            aria-label={`Details for ${doc.reference}`}
            icon={<InfoCircleOutlined />}
          />
        </Popover>
      </Space>
    ),
  },
];

export function DocumentTable({ documents, selectedIds, onSelectionChange }: DocumentTableProps) {
  return (
    <Card styles={{ body: { padding: 0 } }}>
      <Table<LibraryDocument>
        rowKey="id"
        columns={COLUMNS}
        dataSource={documents}
        rowSelection={{
          selectedRowKeys: selectedIds,
          onChange: (keys) => onSelectionChange(keys.map(String)),
        }}
        pagination={{ pageSize: 6, showSizeChanger: false }}
        scroll={{ x: 980 }}
      />
    </Card>
  );
}
