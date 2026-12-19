'use client';

import { Tag } from 'antd';
import type { EmailDeliveryStatus } from '@v1-docstor/contracts';

export function OrgStatusTag({ status }: { status: string }) {
  const color =
    status === 'active'
      ? 'success'
      : status === 'suspended'
        ? 'warning'
        : status === 'archived'
          ? 'default'
          : 'processing';
  return <Tag color={color}>{status.replace(/_/g, ' ')}</Tag>;
}

export function DeliveryStatusTag({ status }: { status: EmailDeliveryStatus | string }) {
  const color =
    status === 'sent' || status === 'reconciled_existing_user'
      ? 'success'
      : status === 'failed'
        ? 'error'
        : status === 'not_configured'
          ? 'warning'
          : 'default';
  return <Tag color={color}>{status.replace(/_/g, ' ')}</Tag>;
}

export function formatBytesCompact(rawBytes: string | null | undefined): string {
  if (!rawBytes) return '0 B';
  const n = Number(rawBytes);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = n;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  return `${Number.isInteger(value) ? value : value.toFixed(1)} ${units[idx]}`;
}

export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: '2-digit' });
}
