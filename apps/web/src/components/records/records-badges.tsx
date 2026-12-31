'use client';

import { Tag } from 'antd';
import type { DispositionAction, LegalHoldScope, RetentionTrigger } from '@v1-docstor/contracts';

export function formatRetentionTrigger(trigger: RetentionTrigger): string {
  const map: Record<RetentionTrigger, string> = {
    created: 'Creation date',
    effective: 'Effective date',
    expired: 'Expiry date',
    archived: 'Archival date',
  };
  return map[trigger] ?? trigger;
}

export function formatDispositionAction(action: DispositionAction): string {
  return action === 'permanent_archive' ? 'Permanent archive' : 'Review before disposal';
}

export function formatHoldScope(scope: LegalHoldScope): string {
  if (scope === 'tenant') return 'Tenant-wide';
  if (scope === 'company') return 'Company';
  return 'Document';
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function RetentionEligibilityTag({
  isEligible,
  daysUntil,
  dispositionAction,
  activeHoldCount,
  lifecycleStatus,
}: {
  isEligible: boolean;
  daysUntil: number | null;
  dispositionAction: DispositionAction | null;
  activeHoldCount: number;
  lifecycleStatus: string;
}) {
  if (lifecycleStatus === 'disposed') return <Tag>Disposed</Tag>;
  if (activeHoldCount > 0) return <Tag color="red">Legal hold ({activeHoldCount})</Tag>;
  if (dispositionAction === 'permanent_archive') return <Tag color="purple">Permanent</Tag>;
  if (isEligible) return <Tag color="volcano">Eligible for disposal</Tag>;
  if (daysUntil !== null && daysUntil > 0) return <Tag color="blue">{daysUntil}d remaining</Tag>;
  if (daysUntil !== null && daysUntil <= 0) return <Tag color="gold">Retention matured</Tag>;
  return <Tag>No active trigger</Tag>;
}
