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
        type="warning"
        showIcon
        title="Controlled registration notice"
        description="Controlled documents always start in Draft. Attached files are placed in private quarantine until validation and malware scanning finish."
      />
    </div>
  );
}
