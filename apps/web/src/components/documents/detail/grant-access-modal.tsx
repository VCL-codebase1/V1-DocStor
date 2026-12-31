'use client';

import type { ReactNode } from 'react';
import { Checkbox, DatePicker, Form, Input, Modal, Select } from 'antd';
import type { CreateDocumentAccessGrantInput, DocumentMemberOption } from '@v1-docstor/contracts';
type IsoDateLike = { toISOString(): string };

interface GrantAccessModalProps {
  title?: string;
  description?: ReactNode;
  loadingMembers?: boolean;
  open: boolean;
  members: DocumentMemberOption[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (input: CreateDocumentAccessGrantInput) => Promise<void>;
}

export function GrantAccessModal(props: GrantAccessModalProps) {
  if (!props.open) return null;
  return <GrantAccessModalContent {...props} />;
}

function GrantAccessModalContent({
  open,
  title,
  description,
  loadingMembers,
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
      title={title ?? 'Grant explicit document access'}
      closable={!submitting}
      cancelButtonProps={{ disabled: submitting }}
      okButtonProps={{ disabled: !members.length }}
      okText="Grant access"
      confirmLoading={submitting}
      mask={{ closable: false }}
      afterClose={() => form.resetFields()}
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
      }}
    >
      {description}
      <Form form={form} layout="vertical" initialValues={{ actions: ['read'] }} className="mt-3">
        <Form.Item
          name="granteeMembershipId"
          label="Member"
          rules={[{ required: true, message: 'Select a member.' }]}
        >
          <Select
            loading={loadingMembers}
            showSearch
            optionFilterProp="label"
            placeholder="Select active member"
            options={members
              .filter((m) => m.status === 'active')
              .map((m) => ({
                value: m.id,
                label: m.jobTitle ? `${m.displayName} — ${m.jobTitle}` : m.displayName,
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
        <Form.Item
          name="reason"
          label="Business reason (optional)"
          rules={[
            {
              min: 3,
              whitespace: true,
              message: 'Enter at least three characters or leave this blank.',
            },
          ]}
        >
          <Input.TextArea rows={2} maxLength={400} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
