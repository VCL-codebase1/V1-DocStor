'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Select } from 'antd';
import {
  COMPANY_TYPES,
  type CompanySummaryItem,
  type CreateCompanyInput,
} from '@v1-docstor/contracts';

interface CreateCompanyModalProps {
  open: boolean;
  allCompanies: CompanySummaryItem[];
  confirmLoading: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateCompanyInput) => void;
}

export function CreateCompanyModal(props: CreateCompanyModalProps) {
  if (!props.open) return null;
  return <CreateCompanyModalContent {...props} />;
}

function CreateCompanyModalContent({
  open,
  allCompanies,
  confirmLoading,
  onCancel,
  onSubmit,
}: CreateCompanyModalProps) {
  const [form] = Form.useForm<CreateCompanyInput>();

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({
      companyType: 'operating_company',
      countryCode: 'NG',
      timezone: 'Africa/Lagos',
    });
  }, [open, form]);

  const handleClose = () => {
    form.resetFields();
    onCancel();
  };

  return (
    <Modal
      open={open}
      title="Create company"
      mask={{ closable: false }}
      keyboard={false}
      destroyOnHidden
      onCancel={handleClose}
      onOk={() => form.submit()}
      okText="Create company"
      confirmLoading={confirmLoading}
      closable={!confirmLoading}
      cancelButtonProps={{ disabled: confirmLoading }}
    >
      <Form form={form} layout="vertical" onFinish={onSubmit}>
        <Form.Item name="displayName" label="Display name" rules={[{ required: true }]}>
          <Input placeholder="e.g. Acme Energy Limited" />
        </Form.Item>
        <Form.Item name="legalName" label="Legal name" rules={[{ required: true }]}>
          <Input placeholder="e.g. Acme Energy Limited" />
        </Form.Item>
        <Form.Item
          name="companyCode"
          label="Company code"
          rules={[{ required: true }]}
          extra="2–32 characters, uppercase alphanumeric, hyphens or underscores."
        >
          <Input placeholder="e.g. ACME_EN" />
        </Form.Item>
        <Form.Item name="companyType" label="Company type" rules={[{ required: true }]}>
          <Select options={COMPANY_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} />
        </Form.Item>
        <Form.Item name="parentCompanyId" label="Parent company (optional)">
          <Select
            allowClear
            placeholder="None (root entity)"
            options={allCompanies
              .filter((c) => c.status !== 'archived')
              .map((c) => ({ value: c.id, label: `${c.displayName} (${c.companyCode})` }))}
          />
        </Form.Item>
        <div className="grid grid-cols-2 gap-3">
          <Form.Item name="countryCode" label="Country code (ISO-2)" rules={[{ required: true }]}>
            <Input maxLength={2} placeholder="NG" />
          </Form.Item>
          <Form.Item name="timezone" label="Timezone" rules={[{ required: true }]}>
            <Input placeholder="Africa/Lagos" />
          </Form.Item>
        </div>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
