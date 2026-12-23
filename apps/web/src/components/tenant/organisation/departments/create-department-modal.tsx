'use client';

import { Form, Input, Modal, Select } from 'antd';
import type { CompanySummaryItem, CreateDepartmentInput } from '@v1-docstor/contracts';
import { useParentDepartmentCandidates } from '@/hooks/tenant/use-departments';

interface CreateDepartmentModalProps {
  open: boolean;
  companies: CompanySummaryItem[];
  confirmLoading: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateDepartmentInput) => void;
}

export function CreateDepartmentModal({
  open,
  companies,
  confirmLoading,
  onCancel,
  onSubmit,
}: CreateDepartmentModalProps) {
  const [form] = Form.useForm<CreateDepartmentInput>();
  const watchedCompanyId = Form.useWatch('companyId', form);
  const parentCandidatesQuery = useParentDepartmentCandidates(watchedCompanyId, open);

  const handleClose = () => {
    form.resetFields();
    onCancel();
  };

  return (
    <Modal
      open={open}
      title="Create department"
      maskClosable={false}
      keyboard={false}
      destroyOnHidden
      onCancel={handleClose}
      onOk={() => form.submit()}
      confirmLoading={confirmLoading}
      closable={!confirmLoading}
      cancelButtonProps={{ disabled: confirmLoading }}
    >
      <Form clearOnDestroy form={form} layout="vertical" onFinish={onSubmit}>
        <Form.Item name="companyId" label="Company" rules={[{ required: true }]}>
          <Select
            placeholder="Select company"
            options={companies
              .filter((c) => c.status === 'active')
              .map((c) => ({ value: c.id, label: c.displayName }))}
          />
        </Form.Item>
        <Form.Item name="name" label="Department name" rules={[{ required: true }]}>
          <Input placeholder="e.g. Finance" />
        </Form.Item>
        <Form.Item name="code" label="Department code" rules={[{ required: true }]}>
          <Input placeholder="e.g. FIN" />
        </Form.Item>
        <Form.Item name="parentDepartmentId" label="Parent department (optional)">
          <Select
            allowClear
            disabled={!watchedCompanyId}
            placeholder="Top-level department"
            options={(parentCandidatesQuery.data?.items ?? [])
              .filter((d) => d.status !== 'archived')
              .map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }))}
          />
        </Form.Item>
        <Form.Item name="description" label="Description (optional)">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
