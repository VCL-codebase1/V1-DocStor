'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Select } from 'antd';
import type { DocumentMemberOption, EscalateReviewInput } from '@v1-docstor/contracts';

interface EscalateReviewModalProps {
  open: boolean;
  documentRef: string;
  defaultTargetId: string | null;
  members: DocumentMemberOption[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (payload: EscalateReviewInput) => Promise<void>;
}

export function EscalateReviewModal(props: EscalateReviewModalProps) {
  if (!props.open) return null;
  return <EscalateReviewModalContent {...props} />;
}

function EscalateReviewModalContent({
  open,
  documentRef,
  defaultTargetId,
  members,
  submitting,
  onCancel,
  onSubmit,
}: EscalateReviewModalProps) {
  const [form] = Form.useForm<{ targetMembershipId?: string; reason: string }>();

  useEffect(() => {
    if (!open) return;
    form.setFieldsValue({
      targetMembershipId: defaultTargetId ?? undefined,
      reason: '',
    });
  }, [defaultTargetId, form, open]);

  return (
    <Modal
      open={open}
      title={`Escalate review — ${documentRef}`}
      okText="Send escalation"
      okButtonProps={{ danger: true }}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={() => void form.submit()}
      width={480}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(v) =>
          void onSubmit({
            targetMembershipId: v.targetMembershipId ?? null,
            reason: v.reason.trim(),
          })
        }
      >
        <Form.Item name="targetMembershipId" label="Escalate to">
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Default (escalation contact / executive oversight)"
            options={members.map((m) => ({
              value: m.id,
              label: m.jobTitle ? `${m.displayName} (${m.jobTitle})` : m.displayName,
            }))}
          />
        </Form.Item>
        <Form.Item
          name="reason"
          label="Escalation reason"
          rules={[
            { required: true, message: 'Provide a reason for escalating.' },
            { min: 4, message: 'Provide at least 4 characters.' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={1000}
            placeholder="Explain why this review needs attention…"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
