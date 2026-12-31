'use client';

import { Alert, Descriptions } from 'antd';
import { formatBytesCompact } from '@/components/tenant/shared/tenant-badges';

interface StepReviewProps {
  file: File | null;
  summary: {
    ownershipScope: string;
    libraryName: string;
    folderName: string;
    title: string;
    categoryName: string;
    documentType: string;
    classificationLabel: string;
    ownerName: string;
  };
}

export function StepReview({ file, summary }: StepReviewProps) {
  return (
    <div className="space-y-4">
      <Descriptions bordered size="small" column={2}>
        <Descriptions.Item label="Title" span={2}>
          {summary.title || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Ownership">{summary.ownershipScope}</Descriptions.Item>
        <Descriptions.Item label="Type">{summary.documentType}</Descriptions.Item>
        <Descriptions.Item label="Library">{summary.libraryName || '—'}</Descriptions.Item>
        <Descriptions.Item label="Folder">{summary.folderName || 'Library root'}</Descriptions.Item>
        <Descriptions.Item label="Category">{summary.categoryName || '—'}</Descriptions.Item>
        <Descriptions.Item label="Classification">
          {summary.classificationLabel || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Accountable Owner" span={2}>
          {summary.ownerName || '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Attached File" span={2}>
          {file
            ? `${file.name} (${formatBytesCompact(String(file.size))})`
            : 'None (metadata draft only)'}
        </Descriptions.Item>
      </Descriptions>

      <Alert
        type={summary.documentType === 'general' ? 'info' : 'warning'}
        showIcon
        title={
          summary.documentType === 'general'
            ? 'General registration notice'
            : 'Controlled registration notice'
        }
        description={
          summary.documentType === 'general'
            ? 'General documents become Effective automatically once validation and malware scanning finish.'
            : 'Controlled documents start in Draft until submitted and approved. Attached files are scanned in private quarantine first.'
        }
      />
    </div>
  );
}
