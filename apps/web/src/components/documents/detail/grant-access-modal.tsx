'use client';

import { Checkbox, DatePicker, Form, Input, Modal, Select } from 'antd';
import type {
  CreateDocumentAccessGrantInput,
  TenantMembershipSummaryItem,
} from '@v1-docstor/contracts';
type IsoDateLike = { toISOString(): string };

interface GrantAccessModalProps {
  open: boolean;
  members: TenantMembershipSummaryItem[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (input: CreateDocumentAccessGrantInput) => Promise<void>;
}

export function GrantAccessModal({
  open,
  members,
  submitting,
  onCancel,
  onSubmit,
}: GrantAccessModalProps) {
  const [form] = Form.useForm<{
    granteeMembershipId: string;
    actions: string[];
    reason?: string;
    expiresAt?: IsoDateLike;
  }>();

  return (
    <Modal
      open={open}
      title="Grant explicit document access"
      okText="Grant access"
      confirmLoading={submitting}
      maskClosable={false}
      keyboard={false}
      onCancel={() => {
        form.resetFields();
        onCancel();
      }}
      onOk={async () => {
        const vals = await form.validateFields();
        const actions = new Set(vals.actions ?? []);
        await onSubmit({
          granteeMembershipId: vals.granteeMembershipId,
          canReadMetadata: actions.has('read'),
          canPreview: actions.has('preview'),
          canDownload: actions.has('download'),
          reason: vals.reason?.trim() || undefined,
          expiresAt: vals.expiresAt ? vals.expiresAt.toISOString() : null,
        });
        form.resetFields();
      }}
    >
      <Form form={form} layout="vertical" initialValues={{ actions: ['read'] }} className="mt-3">
        <Form.Item
          name="granteeMembershipId"
          label="Member"
          rules={[{ required: true, message: 'Select a member.' }]}
        >
          <Select
            showSearch
            optionFilterProp="label"
            placeholder="Select active member"
            options={members
              .filter((m) => m.status === 'active')
              .map((m) => ({
                value: m.id,
                label: m.email ? `${m.displayName} (${m.email})` : m.displayName,
              }))}
          />
        </Form.Item>
        <Form.Item
          name="actions"
          label="Permitted actions (never bypasses confidentiality clearance or role capability)"
          rules={[{ required: true, message: 'Select at least one action.' }]}
        >
          <Checkbox.Group
            options={[
              { label: 'Read metadata', value: 'read' },
              { label: 'Preview', value: 'preview' },
              { label: 'Download', value: 'download' },
            ]}
          />
        </Form.Item>
        <Form.Item name="expiresAt" label="Expiry date (optional)">
          <DatePicker className="w-full" showTime />
        </Form.Item>
        <Form.Item name="reason" label="Business reason (optional)">
          <Input.TextArea rows={2} maxLength={400} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
