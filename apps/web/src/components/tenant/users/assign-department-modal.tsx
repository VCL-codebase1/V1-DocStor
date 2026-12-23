'use client';

import { useState } from 'react';
import { Form, Modal, Select } from 'antd';
import type { CompanySummaryItem, DepartmentSummaryItem } from '@v1-docstor/contracts';

interface AssignDepartmentModalProps {
  open: boolean;
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  loading: boolean;
  onCancel: () => void;
  onSubmit: (v: { companyId: string; departmentId: string }) => void;
}

export function AssignDepartmentModal({
  open,
  companies,
  departments,
  loading,
  onCancel,
  onSubmit,
}: AssignDepartmentModalProps) {
  const [form] = Form.useForm<{ companyId: string; departmentId: string }>();
  const [companyId, setCompanyId] = useState<string | undefined>(undefined);
  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title="Assign department membership"
      maskClosable={false}
      keyboard={false}
      destroyOnHidden
      afterClose={() => {
        setCompanyId(undefined);
      }}
      confirmLoading={loading}
      closable={!loading}
      cancelButtonProps={{ disabled: loading }}
      onOk={() => void form.submit()}
    >
      <Form clearOnDestroy form={form} layout="vertical" onFinish={onSubmit}>
        <Form.Item label="Company" name="companyId" rules={[{ required: true }]}>
          <Select
            onChange={(val) => {
              setCompanyId(val);
              form.setFieldValue('departmentId', undefined);
            }}
            options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
          />
        </Form.Item>
        <Form.Item label="Department" name="departmentId" rules={[{ required: true }]}>
          <Select
            disabled={!companyId}
            options={departments
              .filter((d) => d.companyId === companyId)
              .map((d) => ({ value: d.id, label: d.name }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
