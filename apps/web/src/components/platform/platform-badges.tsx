'use client';

import { useEffect, useState } from 'react';
import { Button, Form, Input, Modal, Tag } from 'antd';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function formatStorageBytes(rawBytes: string | number): string {
  const numeric = typeof rawBytes === 'number' ? rawBytes : Number(rawBytes);
  if (!Number.isFinite(numeric) || numeric <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = numeric;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value >= 10 || unitIdx === 0 ? Math.round(value) : value.toFixed(1)} ${units[unitIdx]}`;
}

export function formatUtcTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TenantStatusTag({ status }: { status: string }) {
  switch (status) {
    case 'active':
      return <Tag color="green">Active</Tag>;
    case 'suspended':
      return <Tag color="red">Suspended</Tag>;
    case 'archived':
      return <Tag color="default">Archived</Tag>;
    case 'read_only':
      return <Tag color="orange">Read-only</Tag>;
    default:
      return <Tag color="gold">{status}</Tag>;
  }
}

export function InvitationAcceptanceTag({ status }: { status: string }) {
  switch (status) {
    case 'accepted':
      return <Tag color="green">Accepted</Tag>;
    case 'pending':
      return (
        <Tag
          style={{
            backgroundColor: BRAND_COLORS.sunsetYellowSoft,
            color: BRAND_COLORS.sunsetYellowInk,
            borderColor: BRAND_COLORS.sunsetYellow,
          }}
        >
          Pending acceptance
        </Tag>
      );
    case 'revoked':
      return <Tag color="red">Revoked</Tag>;
    case 'expired':
      return <Tag color="orange">Expired</Tag>;
    default:
      return <Tag>{status}</Tag>;
  }
}

export function DeliveryStatusTag({ status }: { status: string }) {
  switch (status) {
    case 'sent':
      return <Tag color="green">Email sent</Tag>;
    case 'reconciled_existing_user':
      return <Tag color="blue">Existing user notified</Tag>;
    case 'failed':
      return <Tag color="red">Delivery failed</Tag>;
    case 'not_configured':
      return <Tag color="orange">Email not configured</Tag>;
    default:
      return <Tag>Pending dispatch</Tag>;
  }
}

export function AuditOutcomeTag({ outcome }: { outcome: string }) {
  if (outcome === 'success') return <Tag color="green">Success</Tag>;
  if (outcome === 'denied') return <Tag color="orange">Denied</Tag>;
  return <Tag color="red">Failure</Tag>;
}

export function AdminStatusTag({ status }: { status: string }) {
  switch (status) {
    case 'active':
      return <Tag color="green">Active</Tag>;
    case 'suspended':
      return <Tag color="orange">Suspended</Tag>;
    case 'revoked':
      return <Tag color="red">Revoked</Tag>;
    default:
      return <Tag>{status}</Tag>;
  }
}

interface ReasonConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}

export function ReasonConfirmModal(props: ReasonConfirmModalProps) {
  if (!props.open) return null;
  return <ReasonConfirmModalContent {...props} />;
}

function ReasonConfirmModalContent({
  open,
  title,
  description,
  confirmLabel,
  danger = false,
  loading = false,
  onCancel,
  onConfirm,
}: ReasonConfirmModalProps) {
  const [form] = Form.useForm<{ reason: string }>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
  }, [open, form]);

  const handleFinish = async (values: { reason: string }) => {
    setSubmitting(true);
    try {
      await onConfirm(values.reason.trim());
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={loading || submitting ? undefined : onCancel}
      footer={null}
      centered
      destroyOnHidden
      mask={{ closable: false }}
      keyboard={false}
      width={460}
      title={title}
    >
      <div className="space-y-4 pt-1">
        <p className="m-0 text-[13.5px] leading-relaxed text-[#5F5F5F]">{description}</p>
        <Form form={form} layout="vertical" requiredMark={false} onFinish={handleFinish}>
          <Form.Item
            label={<span className="text-[13px] font-semibold text-[#29251F]">Audit reason</span>}
            name="reason"
            rules={[
              { required: true, message: 'Provide an audit reason.' },
              { min: 3, message: 'Audit reason must be at least 3 characters.' },
              { max: 400, message: 'Reason must not exceed 400 characters.' },
            ]}
          >
            <Input.TextArea
              rows={3}
              placeholder="Explain why this governance action is being performed"
            />
          </Form.Item>
          <div className="flex justify-end gap-2">
            <Button onClick={onCancel} disabled={loading || submitting}>
              Cancel
            </Button>
            <Button
              type="primary"
              danger={danger}
              htmlType="submit"
              loading={loading || submitting}
              style={
                danger
                  ? undefined
                  : {
                      backgroundColor: BRAND_COLORS.brownPrimary,
                      borderColor: BRAND_COLORS.brownPrimary,
                    }
              }
            >
              {confirmLabel}
            </Button>
          </div>
        </Form>
      </div>
    </Modal>
  );
}
