'use client';

import { Tag } from 'antd';
import type {
  ExpiryStatusBucket,
  ReviewLogAction,
  ReviewOutcome,
  ReviewStatusBucket,
} from '@v1-docstor/contracts';

export function ReviewStatusTag({
  status,
  daysUntil,
}: {
  status: ReviewStatusBucket;
  daysUntil: number | null;
}) {
  if (status === 'none') return <Tag>Not scheduled</Tag>;
  if (status === 'overdue') {
    const label = daysUntil !== null ? `Overdue (${Math.abs(daysUntil)}d)` : 'Overdue';
    return <Tag color="red">{label}</Tag>;
  }
  if (status === 'due_soon') {
    const label = daysUntil === 0 ? 'Due today' : `Due in ${daysUntil}d`;
    return <Tag color="gold">{label}</Tag>;
  }
  return <Tag color="blue">{daysUntil !== null ? `In ${daysUntil}d` : 'Scheduled'}</Tag>;
}

export function ExpiryStatusTag({
  status,
  daysUntil,
}: {
  status: ExpiryStatusBucket;
  daysUntil: number | null;
}) {
  if (status === 'none') return <Tag>No expiry</Tag>;
  if (status === 'expired') {
    const label =
      daysUntil !== null && daysUntil < 0 ? `Expired (${Math.abs(daysUntil)}d ago)` : 'Expired';
    return <Tag color="error">{label}</Tag>;
  }
  if (status === 'expiring_soon') {
    const label = daysUntil === 0 ? 'Expires today' : `Expires in ${daysUntil}d`;
    return <Tag color="orange">{label}</Tag>;
  }
  return <Tag color="green">{daysUntil !== null ? `Valid (${daysUntil}d)` : 'Valid'}</Tag>;
}

export function formatReviewOutcome(outcome: ReviewOutcome | null): string {
  if (outcome === 'confirmed_current') return 'Confirmed current';
  if (outcome === 'revision_initiated') return 'Revision initiated';
  if (outcome === 'marked_for_retirement') return 'Marked for retirement';
  return '—';
}

export function formatReviewLogAction(action: ReviewLogAction): string {
  const map: Record<ReviewLogAction, string> = {
    review_completed: 'Review completed',
    schedule_updated: 'Schedule updated',
    reviewer_assigned: 'Reviewer assigned',
    escalated: 'Escalated',
    expired_marked: 'Marked expired',
  };
  return map[action] ?? action;
}
