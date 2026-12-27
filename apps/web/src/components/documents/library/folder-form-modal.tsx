'use client';

import { useEffect } from 'react';
import { Form, Input, Modal } from 'antd';
import type { FolderItem } from '@v1-docstor/contracts';

interface FolderFormModalProps {
  open: boolean;
  editing: FolderItem | null;
  parentFolderName: string | null;
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (values: { name: string; description?: string }) => Promise<void>;
}

export function FolderFormModal(props: FolderFormModalProps) {
  if (!props.open) return null;
  return <FolderFormModalContent {...props} />;
}

function FolderFormModalContent({
  open,
  editing,
  parentFolderName,
  submitting,
  onCancel,
  onSubmit,
}: FolderFormModalProps) {
  const [form] = Form.useForm<{ name: string; description?: string }>();

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        name: editing?.name ?? '',
        description: editing?.description ?? '',
      });
    }
  }, [open, editing, form]);

  return (
    <Modal
      open={open}
      title={
        editing
          ? 'Rename folder'
          : parentFolderName
            ? `New subfolder in "${parentFolderName}"`
            : 'New folder'
      }
      okText={editing ? 'Save changes' : 'Create folder'}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={async () => {
        const values = await form.validateFields();
        await onSubmit({
          name: values.name.trim(),
          description: values.description?.trim() || undefined,
        });
      }}
    >
      <Form form={form} layout="vertical" className="mt-3">
        <Form.Item
          name="name"
          label="Folder name"
          rules={[{ required: true, message: 'Enter a folder name.' }]}
        >
          <Input maxLength={140} placeholder="e.g. Governance Policies" />
        </Form.Item>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={3} maxLength={500} placeholder="Purpose of this folder" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
