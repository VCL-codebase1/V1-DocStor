'use client';

import { useEffect } from 'react';
import { Alert, Form, Input, InputNumber, Modal, Select, Switch } from 'antd';
import type { DocumentMemberOption, UpdateReviewScheduleInput } from '@v1-docstor/contracts';

interface ScheduleValues {
  reviewDate?: string;
  expiryDate?: string;
  reviewerMembershipId?: string | null;
  escalationMembershipId?: string | null;
  reviewCycleDays?: number | null;
  reminderDaysBefore?: string;
  escalationGraceDays?: number;
  remindersEnabled?: boolean;
  notes?: string;
}

export interface ReviewScheduleModalTarget {
  documentId: string;
  title: string;
  reference: string;
  approvalLocked: boolean;
  reviewDate: string | null;
  expiryDate: string | null;
  reviewLocalDate: string | null;
  expiryLocalDate: string | null;
  reviewerMembershipId: string | null;
  escalationMembershipId: string | null;
  reviewCycleDays: number | null;
  reminderDaysBefore: number[];
  escalationGraceDays: number;
  remindersEnabled: boolean;
}

function toNoonUtcIso(dateStr?: string): string | null {
  const trimmed = dateStr?.trim();
  if (!trimmed) return null;
  return `${trimmed}T12:00:00.000Z`;
}

const REMINDER_PRESETS = [
  { value: '60,30,14,7,1', label: '60, 30, 14, 7, 1 days before' },
  { value: '30,14,7,1', label: '30, 14, 7, 1 days before (standard)' },
  { value: '14,7,1', label: '14, 7, 1 days before' },
  { value: '7,1', label: '7, 1 days before' },
];

interface ReviewScheduleModalProps {
  open: boolean;
  target: ReviewScheduleModalTarget | null;
  members: DocumentMemberOption[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (payload: UpdateReviewScheduleInput) => Promise<void>;
}

export function ReviewScheduleModal(props: ReviewScheduleModalProps) {
  if (!props.open) return null;
  return <ReviewScheduleModalContent {...props} />;
}

function ReviewScheduleModalContent({
  open,
  target,
  members,
  submitting,
  onCancel,
  onSubmit,
}: ReviewScheduleModalProps) {
  const [form] = Form.useForm<ScheduleValues>();

  useEffect(() => {
    if (!open || !target) return;
    form.setFieldsValue({
      reviewDate: target.reviewLocalDate ?? '',
      expiryDate: target.expiryLocalDate ?? '',
      reviewerMembershipId: target.reviewerMembershipId ?? undefined,
      escalationMembershipId: target.escalationMembershipId ?? undefined,
      reviewCycleDays: target.reviewCycleDays ?? undefined,
      reminderDaysBefore: target.reminderDaysBefore.join(','),
      escalationGraceDays: target.escalationGraceDays,
      remindersEnabled: target.remindersEnabled,
      notes: '',
    });
  }, [form, open, target]);

  const memberOptions = members.map((m) => ({
    value: m.id,
    label: m.jobTitle ? `${m.displayName} (${m.jobTitle})` : m.displayName,
  }));

  const handleFinish = async (values: ScheduleValues) => {
    const parsedDays = (values.reminderDaysBefore ?? '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 365);

    const payload: UpdateReviewScheduleInput = {
      reviewerMembershipId: values.reviewerMembershipId ?? null,
      escalationMembershipId: values.escalationMembershipId ?? null,
      reviewCycleDays: values.reviewCycleDays ?? null,
      reminderDaysBefore: parsedDays.length > 0 ? parsedDays : [30, 14, 7, 1],
      escalationGraceDays: values.escalationGraceDays ?? 7,
      remindersEnabled: values.remindersEnabled ?? true,
      notes: values.notes?.trim() || null,
    };

    if (!target?.approvalLocked) {
      payload.reviewDate = toNoonUtcIso(values.reviewDate);
      payload.expiryDate = toNoonUtcIso(values.expiryDate);
    }

    await onSubmit(payload);
  };

  return (
    <Modal
      open={open}
      title={target ? `Schedule review — ${target.reference}` : 'Schedule review'}
      okText="Save schedule"
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      width={560}
    >
      {target?.approvalLocked ? (
        <Alert
          type="info"
          showIcon
          className="mb-4"
          title="Active approval open — dates are locked"
          description="You can still update the reviewer, escalation contact and reminder preferences now."
        />
      ) : null}
      <Form form={form} layout="vertical" onFinish={(v) => void handleFinish(v)}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Form.Item name="reviewDate" label="Next review date">
            <Input type="date" disabled={Boolean(target?.approvalLocked)} />
          </Form.Item>
          <Form.Item name="expiryDate" label="Expiry date">
            <Input type="date" disabled={Boolean(target?.approvalLocked)} />
          </Form.Item>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Form.Item name="reviewerMembershipId" label="Assigned reviewer">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select reviewer"
              options={memberOptions}
            />
          </Form.Item>
          <Form.Item name="escalationMembershipId" label="Escalation contact">
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Default (owner / oversight)"
              options={memberOptions}
            />
          </Form.Item>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Form.Item name="reviewCycleDays" label="Review cycle (days)">
            <InputNumber className="w-full" min={1} max={3650} placeholder="Workspace default" />
          </Form.Item>
          <Form.Item name="escalationGraceDays" label="Escalate after overdue (days)">
            <InputNumber className="w-full" min={0} max={365} />
          </Form.Item>
        </div>
        <Form.Item name="reminderDaysBefore" label="Reminder schedule">
          <Select options={REMINDER_PRESETS} />
        </Form.Item>
        <Form.Item name="remindersEnabled" label="Automated reminders" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item name="notes" label="Notes (optional)">
          <Input.TextArea rows={2} maxLength={1000} placeholder="Reason for schedule change…" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
