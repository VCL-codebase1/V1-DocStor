'use client';
import { ownerOptions, departmentOwner } from '@/lib/department-options';

import { useEffect, useState } from 'react';
import { Form, Modal, Select } from 'antd';
import type { CompanySummaryItem, DepartmentSummaryItem } from '@v1-docstor/contracts';

interface AssignDepartmentModalProps {
  open: boolean;
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  loading: boolean;
  onCancel: () => void;
  onSubmit: (v: { companyId: string | null; departmentId: string }) => void;
}

export function AssignDepartmentModal(props: AssignDepartmentModalProps) {
  if (!props.open) return null;
  return <AssignDepartmentModalContent {...props} />;
}

function AssignDepartmentModalContent({
  open,
  companies,
  departments,
  loading,
  onCancel,
  onSubmit,
}: AssignDepartmentModalProps) {
  const [form] = Form.useForm<{ companyId: string; departmentId: string }>();
  const [companyId, setCompanyId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
  }, [open, form]);

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title="Assign department membership"
      mask={{ closable: false }}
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
      <Form
        form={form}
        layout="vertical"
        onFinish={(values) =>
          onSubmit({ ...values, companyId: departmentOwner(values.companyId) ?? null })
        }
      >
        <Form.Item label="Organisation" name="companyId" rules={[{ required: true }]}>
          <Select
            onChange={(val) => {
              setCompanyId(val);
              form.setFieldValue('departmentId', undefined);
            }}
            options={ownerOptions(companies, true)}
          />
        </Form.Item>
        <Form.Item label="Department" name="departmentId" rules={[{ required: true }]}>
          <Select
            disabled={!companyId}
            options={departments
              .filter((d) => d.companyId === departmentOwner(companyId))
              .map((d) => ({ value: d.id, label: d.name }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
