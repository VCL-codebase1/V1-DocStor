'use client';

import { Tag } from 'antd';
import type {
  ClassificationCode,
  DocumentLifecycleStatus,
  FileProcessingStatus,
} from '@v1-docstor/contracts';

const CLASSIFICATION_COLOUR: Record<ClassificationCode, string> = {
  public: 'green',
  internal: 'blue',
  restricted: 'gold',
  confidential: 'orange',
  highly_restricted: 'red',
};

const PROCESSING_COLOUR: Record<FileProcessingStatus, string> = {
  pending: 'default',
  uploaded: 'processing',
  validating: 'processing',
  scanning: 'processing',
  available: 'success',
  quarantined: 'warning',
  failed: 'error',
};

const LIFECYCLE_COLOUR: Partial<Record<DocumentLifecycleStatus, string>> = {
  draft: 'default',
  effective: 'success',
  approved: 'green',
  archived: 'default',
  rejected: 'error',
  expired: 'error',
};

export function ClassificationBadge({ code, label }: { code: ClassificationCode; label?: string }) {
  return (
    <Tag color={CLASSIFICATION_COLOUR[code] ?? 'default'}>{label ?? code.replace(/_/g, ' ')}</Tag>
  );
}

export function ProcessingStatusBadge({ status }: { status: FileProcessingStatus | null }) {
  if (!status) return <Tag>No file</Tag>;
  return <Tag color={PROCESSING_COLOUR[status] ?? 'default'}>{status}</Tag>;
}

export function LifecycleStatusBadge({ status }: { status: DocumentLifecycleStatus }) {
  return <Tag color={LIFECYCLE_COLOUR[status] ?? 'blue'}>{status.replace(/_/g, ' ')}</Tag>;
}
