'use client';
import { FavouriteButton } from '../shared/favourite-button';

import Link from 'next/link';
import { Table } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { DocumentSummaryItem } from '@v1-docstor/contracts';
import {
  ClassificationBadge,
  LifecycleStatusBadge,
  ProcessingStatusBadge,
} from '@/components/documents/shared/document-badges';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';

interface LiveDocumentTableProps {
  documents: DocumentSummaryItem[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  onPageChange: (page: number, pageSize: number) => void;
}

export function LiveDocumentTable({
  documents,
  total,
  page,
  pageSize,
  loading,
  onPageChange,
}: LiveDocumentTableProps) {
  const columns: ColumnsType<DocumentSummaryItem> = [
    {
      title: 'Document',
      key: 'title',
      render: (_, row) => (
        <div className="min-w-0">
          <FavouriteButton doc={row} />{' '}
          <Link
            href={`/documents/${row.id}`}
            className="font-semibold text-[#29251F] hover:text-[#764E01]"
          >
            {row.title}
          </Link>
          <div className="text-[11.5px] text-[#5F5F5F]">{row.reference}</div>
        </div>
      ),
    },
    {
      title: 'Scope / Company',
      key: 'company',
      render: (_, row) => (
        <span className="text-[12.5px] text-[#29251F]">{row.companyName ?? 'Tenant-wide'}</span>
      ),
    },
    {
      title: 'Category',
      key: 'category',
      render: (_, row) => <span className="text-[12.5px] text-[#5F5F5F]">{row.categoryCode}</span>,
    },
    {
      title: 'Revision',
      dataIndex: 'latestVersionLabel',
      key: 'version',
      render: (val: string | null) => val ?? '—',
    },
    {
      title: 'Classification',
      key: 'classification',
      render: (_, row) => (
        <ClassificationBadge code={row.classificationCode} label={row.classificationLabel} />
      ),
    },
    {
      title: 'Lifecycle',
      key: 'lifecycle',
      render: (_, row) => <LifecycleStatusBadge status={row.lifecycleStatus} />,
    },
    {
      title: 'File Status',
      key: 'processing',
      render: (_, row) => <ProcessingStatusBadge status={row.latestFileProcessingStatus} />,
    },
    {
      title: 'Updated',
      dataIndex: 'updatedAt',
      key: 'updatedAt',
      render: (val: string) => (
        <span className="text-[12px] text-[#5F5F5F]">{formatDateShort(val)}</span>
      ),
    },
  ];

  return (
    <Table<DocumentSummaryItem>
      rowKey="id"
      size="small"
      loading={loading}
      columns={columns}
      dataSource={documents}
      scroll={{ x: 960 }}
      pagination={{
        current: page,
        pageSize,
        total,
        showSizeChanger: true,
        onChange: onPageChange,
      }}
    />
  );
}
