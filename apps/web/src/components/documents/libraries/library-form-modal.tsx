'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Radio, Select } from 'antd';
import type {
  CompanySummaryItem,
  CreateLibraryInput,
  DocumentLibraryItem,
  DocumentOwnershipScope,
} from '@v1-docstor/contracts';

interface LibraryFormModalProps {
  open: boolean;
  editing: DocumentLibraryItem | null;
  companies: CompanySummaryItem[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateLibraryInput) => Promise<void>;
}

export function LibraryFormModal(props: LibraryFormModalProps) {
  if (!props.open) return null;
  return <LibraryFormModalContent {...props} />;
}

function LibraryFormModalContent({
  open,
  editing,
  companies,
  submitting,
  onCancel,
  onSubmit,
}: LibraryFormModalProps) {
  const [form] = Form.useForm<{
    ownershipScope: DocumentOwnershipScope;
    companyId?: string;
    name: string;
    description?: string;
  }>();
  const scope = Form.useWatch('ownershipScope', form) ?? 'tenant';

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        ownershipScope: editing?.ownershipScope ?? 'tenant',
        companyId: editing?.companyId ?? undefined,
        name: editing?.name ?? '',
        description: editing?.description ?? '',
      });
    }
  }, [open, editing, form]);

  return (
    <Modal
      open={open}
      title={editing ? 'Edit document library' : 'Create document library'}
      okText={editing ? 'Save changes' : 'Create library'}
      confirmLoading={submitting}
      mask={{ closable: false }}
      keyboard={false}
      onCancel={onCancel}
      onOk={async () => {
        const vals = await form.validateFields();
        await onSubmit({
          ownershipScope: vals.ownershipScope,
          companyId: vals.ownershipScope === 'company' ? (vals.companyId ?? null) : null,
          name: vals.name.trim(),
          description: vals.description?.trim() || undefined,
        });
      }}
    >
      <Form form={form} layout="vertical" className="mt-3">
        {!editing ? (
          <Form.Item name="ownershipScope" label="Ownership scope" rules={[{ required: true }]}>
            <Radio.Group>
              <Radio.Button value="tenant">Tenant-owned</Radio.Button>
              <Radio.Button value="company">Company-owned</Radio.Button>
            </Radio.Group>
          </Form.Item>
        ) : null}
        {!editing && scope === 'company' ? (
          <Form.Item
            name="companyId"
            label="Company"
            rules={[{ required: true, message: 'Select the owning company.' }]}
          >
            <Select
              placeholder="Select company"
              options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
        ) : null}
        <Form.Item name="name" label="Library name" rules={[{ required: true, min: 2 }]}>
          <Input maxLength={140} placeholder="e.g. Corporate Governance Library" />
        </Form.Item>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={3} maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
