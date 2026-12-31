'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Select } from 'antd';
import {
  BRANCH_TYPES,
  type CompanySummaryItem,
  type CreateBranchInput,
} from '@v1-docstor/contracts';

interface CreateBranchModalProps {
  open: boolean;
  companies: CompanySummaryItem[];
  confirmLoading: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateBranchInput) => void;
}

export function CreateBranchModal(props: CreateBranchModalProps) {
  if (!props.open) return null;
  return <CreateBranchModalContent {...props} />;
}

function CreateBranchModalContent({
  open,
  companies,
  confirmLoading,
  onCancel,
  onSubmit,
}: CreateBranchModalProps) {
  const [form] = Form.useForm<CreateBranchInput>();

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({
      branchType: 'regional_office',
      timezone: 'Africa/Lagos',
      addressMetadata: {},
    });
  }, [open, form]);

  const handleClose = () => {
    form.resetFields();
    onCancel();
  };

  return (
    <Modal
      open={open}
      title="Create branch"
      mask={{ closable: false }}
      keyboard={false}
      destroyOnHidden
      onCancel={handleClose}
      onOk={() => form.submit()}
      confirmLoading={confirmLoading}
      closable={!confirmLoading}
      cancelButtonProps={{ disabled: confirmLoading }}
    >
      <Form form={form} layout="vertical" onFinish={onSubmit}>
        <Form.Item name="companyId" label="Company" rules={[{ required: true }]}>
          <Select
            placeholder="Select company"
            options={companies
              .filter((c) => c.status === 'active')
              .map((c) => ({ value: c.id, label: c.displayName }))}
          />
        </Form.Item>
        <Form.Item name="name" label="Branch name" rules={[{ required: true }]}>
          <Input placeholder="e.g. Lagos Head Office" />
        </Form.Item>
        <Form.Item name="code" label="Branch code" rules={[{ required: true }]}>
          <Input placeholder="e.g. LOS-HQ" />
        </Form.Item>
        <Form.Item name="branchType" label="Branch type" rules={[{ required: true }]}>
          <Select options={BRANCH_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} />
        </Form.Item>
        <Form.Item name="timezone" label="Timezone" rules={[{ required: true }]}>
          <Input placeholder="Africa/Lagos" />
        </Form.Item>
      </Form>
    </Modal>
  );
}
