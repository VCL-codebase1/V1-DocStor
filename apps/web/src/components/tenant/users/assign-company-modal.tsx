'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Select } from 'antd';
import type { CompanySummaryItem } from '@v1-docstor/contracts';

interface AssignCompanyModalProps {
  open: boolean;
  companies: CompanySummaryItem[];
  loading: boolean;
  onCancel: () => void;
  onSubmit: (v: { companyId: string; jobTitle?: string }) => void;
}

export function AssignCompanyModal(props: AssignCompanyModalProps) {
  if (!props.open) return null;
  return <AssignCompanyModalContent {...props} />;
}

function AssignCompanyModalContent({
  open,
  companies,
  loading,
  onCancel,
  onSubmit,
}: AssignCompanyModalProps) {
  const [form] = Form.useForm<{ companyId: string; jobTitle?: string }>();

  useEffect(() => {
    if (!open) return;
    form.resetFields();
  }, [open, form]);

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title="Assign company membership"
      mask={{ closable: false }}
      keyboard={false}
      destroyOnHidden
      confirmLoading={loading}
      closable={!loading}
      cancelButtonProps={{ disabled: loading }}
      onOk={() => void form.submit()}
    >
      <Form form={form} layout="vertical" onFinish={onSubmit}>
        <Form.Item label="Company" name="companyId" rules={[{ required: true }]}>
          <Select options={companies.map((c) => ({ value: c.id, label: c.displayName }))} />
        </Form.Item>
        <Form.Item label="Job title (optional)" name="jobTitle">
          <Input />
        </Form.Item>
      </Form>
    </Modal>
  );
}
