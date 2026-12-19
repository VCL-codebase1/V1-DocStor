'use client';

import { Descriptions, Tag } from 'antd';
import type { DocumentDetailItem } from '@v1-docstor/contracts';
import {
  ClassificationBadge,
  LifecycleStatusBadge,
  ProcessingStatusBadge,
} from '@/components/documents/shared/document-badges';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';

export function DocumentOverviewPanel({ doc }: { doc: DocumentDetailItem }) {
  return (
    <div className="space-y-4">
      <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
        <Descriptions.Item label="Reference">
          <span className="font-mono font-semibold">{doc.reference}</span>
          {doc.isLegacyReference ? <Tag className="ml-2">Legacy</Tag> : null}
        </Descriptions.Item>
        <Descriptions.Item label="Document Type">{doc.documentType}</Descriptions.Item>
        <Descriptions.Item label="Ownership Scope">{doc.ownershipScope}</Descriptions.Item>
        <Descriptions.Item label="Company">{doc.companyName ?? 'Tenant-wide'}</Descriptions.Item>
        <Descriptions.Item label="Department">{doc.departmentName ?? '—'}</Descriptions.Item>
        <Descriptions.Item label="Branch">{doc.branchName ?? '—'}</Descriptions.Item>
        <Descriptions.Item label="Library">{doc.libraryName}</Descriptions.Item>
        <Descriptions.Item label="Folder">{doc.folderName ?? 'Library root'}</Descriptions.Item>
        <Descriptions.Item label="Category">
          {doc.categoryCode} — {doc.categoryName}
        </Descriptions.Item>
        <Descriptions.Item label="Classification">
          <ClassificationBadge code={doc.classificationCode} label={doc.classificationLabel} />
        </Descriptions.Item>
        <Descriptions.Item label="Lifecycle">
          <LifecycleStatusBadge status={doc.lifecycleStatus} />
        </Descriptions.Item>
        <Descriptions.Item label="Latest File">
          <ProcessingStatusBadge status={doc.latestFileProcessingStatus} />
        </Descriptions.Item>
        <Descriptions.Item label="Accountable Owner">{doc.ownerDisplayName}</Descriptions.Item>
        <Descriptions.Item label="Registered By">{doc.createdByDisplayName}</Descriptions.Item>
        <Descriptions.Item label="Review Date">
          {doc.reviewDate ? formatDateShort(doc.reviewDate) : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Expiry Date">
          {doc.expiryDate ? formatDateShort(doc.expiryDate) : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Keywords" span={2}>
          {doc.keywords.length > 0 ? doc.keywords.map((k) => <Tag key={k}>{k}</Tag>) : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Description" span={2}>
          {doc.description || 'No description provided.'}
        </Descriptions.Item>
      </Descriptions>
    </div>
  );
}
