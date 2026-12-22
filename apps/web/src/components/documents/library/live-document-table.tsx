'use client';
import { FavouriteButton } from '../shared/favourite-button';

import type { DocumentMoves } from '@/hooks/documents/use-document-moves';
import { MoveMenu } from '../move/move-actions';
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
  moves?: DocumentMoves;
  returnTo?: string;
  documents: DocumentSummaryItem[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  onPageChange: (page: number, pageSize: number) => void;
}

export function LiveDocumentTable({
  moves,
  returnTo = '/governance/reports',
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
          {moves && <MoveMenu moves={moves} doc={row} />}
          <FavouriteButton doc={row} />{' '}
          <Link
            draggable={!moves || !row.canMove}
            href={{ pathname: `/documents/${row.id}`, query: { returnTo } }}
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
      onRow={moves ? (row) => moves.dragProps(row) : undefined}
      rowSelection={
        moves?.available.length
          ? {
              selectedRowKeys: moves.selected.map((d) => d.id),
              hideSelectAll: !moves.available.every(
                (d) =>
                  d.companyId === moves.available[0]?.companyId &&
                  d.ownershipScope === moves.available[0]?.ownershipScope,
              ),
              getCheckboxProps: (row) => ({
                disabled: !moves.compatible(row),
                'aria-label': 'Select ' + row.title,
              }),
              onChange: (keys) => moves.select(keys.map(String)),
            }
          : undefined
      }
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
