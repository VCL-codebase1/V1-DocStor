'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Radio } from 'antd';
import type {
  CreateDocumentCategoryInput,
  DocumentCategoryItem,
  DocumentType,
} from '@v1-docstor/contracts';

interface CategoryFormModalProps {
  open: boolean;
  editing: DocumentCategoryItem | null;
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateDocumentCategoryInput) => Promise<void>;
}

export function CategoryFormModal(props: CategoryFormModalProps) {
  if (!props.open) return null;
  return <CategoryFormModalContent {...props} />;
}

function CategoryFormModalContent({
  open,
  editing,
  submitting,
  onCancel,
  onSubmit,
}: CategoryFormModalProps) {
  const [form] = Form.useForm<{
    code: string;
    name: string;
    description?: string;
    defaultDocumentType: DocumentType;
  }>();

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        code: editing?.code ?? '',
        name: editing?.name ?? '',
        description: editing?.description ?? '',
        defaultDocumentType: editing?.defaultDocumentType ?? 'controlled',
      });
    }
  }, [open, editing, form]);

  return (
    <Modal
      open={open}
      title={editing ? `Edit category ${editing.code}` : 'New document category'}
      okText={editing ? 'Save changes' : 'Create category'}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={async () => {
        const vals = await form.validateFields();
        await onSubmit({
          code: vals.code.trim().toUpperCase(),
          name: vals.name.trim(),
          description: vals.description?.trim() || undefined,
          defaultDocumentType: vals.defaultDocumentType,
        });
      }}
    >
      <Form form={form} layout="vertical" className="mt-3">
        {!editing ? (
          <Form.Item
            name="code"
            label="Category code"
            rules={[{ required: true, message: 'Enter an uppercase code (e.g. QMS).' }]}
          >
            <Input maxLength={16} placeholder="e.g. TAX" />
          </Form.Item>
        ) : null}
        <Form.Item name="name" label="Category name" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={120} />
        </Form.Item>
        <Form.Item name="defaultDocumentType" label="Default document type">
          <Radio.Group>
            <Radio.Button value="controlled">Controlled</Radio.Button>
            <Radio.Button value="general">General</Radio.Button>
          </Radio.Group>
        </Form.Item>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={2} maxLength={400} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
