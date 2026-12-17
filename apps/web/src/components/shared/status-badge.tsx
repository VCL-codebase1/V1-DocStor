'use client';

import type { ReactNode } from 'react';
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  EditOutlined,
  ExclamationCircleOutlined,
  GlobalOutlined,
  InboxOutlined,
  LockOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import { Tag } from 'antd';
import type { ClassificationLevel, LifecycleStatus } from '@/types/presentation';

const STATUS_META: Record<
  LifecycleStatus,
  { label: string; color: string; bg: string; border: string; icon: ReactNode }
> = {
  effective: {
    label: 'Effective',
    color: '#15803D',
    bg: '#DCFCE7',
    border: '#BBF7D0',
    icon: <CheckCircleOutlined />,
  },
  approved: {
    label: 'Approved',
    color: '#0F766E',
    bg: '#CCFBF1',
    border: '#99F6E4',
    icon: <SafetyCertificateOutlined />,
  },
  pending_approval: {
    label: 'Pending approval',
    color: '#92400E',
    bg: '#FEF3C7',
    border: '#FDE68A',
    icon: <ClockCircleOutlined />,
  },
  draft: {
    label: 'Draft',
    color: '#4B5563',
    bg: '#F3F4F6',
    border: '#E5E7EB',
    icon: <EditOutlined />,
  },
  expired: {
    label: 'Expired',
    color: '#B91C1C',
    bg: '#FEE2E2',
    border: '#FECACA',
    icon: <ExclamationCircleOutlined />,
  },
  archived: {
    label: 'Archived',
    color: '#5F5F5F',
    bg: '#F1EDE5',
    border: '#E8E4DD',
    icon: <InboxOutlined />,
  },
};

export function StatusBadge({ status }: { status: LifecycleStatus }) {
  const meta = STATUS_META[status];
  return (
    <Tag
      icon={meta.icon}
      style={{
        color: meta.color,
        backgroundColor: meta.bg,
        borderColor: meta.border,
        fontWeight: 500,
        marginInlineEnd: 0,
      }}
    >
      {meta.label}
    </Tag>
  );
}

const CLASSIFICATION_META: Record<ClassificationLevel, { label: string; icon: ReactNode }> = {
  public: { label: 'Public', icon: <GlobalOutlined /> },
  internal: { label: 'Internal', icon: <SafetyCertificateOutlined /> },
  confidential: { label: 'Confidential', icon: <LockOutlined /> },
  restricted: { label: 'Restricted', icon: <LockOutlined /> },
};

export function ClassificationBadge({ level }: { level: ClassificationLevel }) {
  const meta = CLASSIFICATION_META[level];
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] text-[#29251F]">
      <span className="text-[#5F5F5F]">{meta.icon}</span>
      <span>{meta.label}</span>
    </span>
  );
}
