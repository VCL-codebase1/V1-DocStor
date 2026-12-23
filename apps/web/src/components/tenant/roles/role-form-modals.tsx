'use client';

import { useEffect } from 'react';
import { Form, Input, Modal, Select } from 'antd';
import {
  ROLE_SCOPE_TYPES,
  type CreateRoleInput,
  type DuplicateRoleInput,
  type RoleSummaryItem,
} from '@v1-docstor/contracts';

interface CreateRoleModalProps {
  open: boolean;
  loading: boolean;
  onCancel: () => void;
  onSubmit: (values: CreateRoleInput) => void;
}

export function CreateRoleModal({ open, loading, onCancel, onSubmit }: CreateRoleModalProps) {
  const [form] = Form.useForm<CreateRoleInput>();

  useEffect(() => {
    if (open) {
      form.setFieldsValue({ allowedScopes: ['tenant', 'company'] });
    } else {
      form.resetFields();
    }
  }, [open, form]);

  return (
    <Modal
      open={open}
      onCancel={() => {
        form.resetFields();
        onCancel();
      }}
      title="Create custom role"
      maskClosable={false}
      keyboard={false}
      destroyOnHidden
      okText="Create role"
      confirmLoading={loading}
      closable={!loading}
      cancelButtonProps={{ disabled: loading }}
      onOk={() => void form.submit()}
    >
      <Form form={form} layout="vertical" onFinish={onSubmit}>
        <Form.Item
          label="Role name"
          name="name"
          rules={[{ required: true, min: 2, message: 'Enter a role name.' }]}
        >
          <Input placeholder="e.g. Regional Compliance Reviewer" />
        </Form.Item>
        <Form.Item
          label="Role code"
          name="code"
          rules={[{ required: true, min: 2, message: 'Enter a unique role code.' }]}
        >
          <Input placeholder="e.g. regional_compliance_reviewer" />
        </Form.Item>
        <Form.Item
          label="Allowed scopes"
          name="allowedScopes"
          rules={[{ required: true, message: 'Select at least one scope.' }]}
        >
          <Select mode="multiple" options={ROLE_SCOPE_TYPES.map((s) => ({ value: s, label: s }))} />
        </Form.Item>
        <Form.Item label="Description" name="description">
          <Input.TextArea rows={3} maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}

interface DuplicateRoleModalProps {
  target: RoleSummaryItem | null;
  loading: boolean;
  onCancel: () => void;
  onSubmit: (roleId: string, values: DuplicateRoleInput) => void;
}

export function DuplicateRoleModal({
  target,
  loading,
  onCancel,
  onSubmit,
}: DuplicateRoleModalProps) {
  const [form] = Form.useForm<DuplicateRoleInput>();

  useEffect(() => {
    if (target) {
      form.setFieldsValue({
        name: `${target.name} Copy`,
        code: `${target.code}_copy`,
        description: target.description ?? undefined,
      });
    } else {
      form.resetFields();
    }
  }, [target, form]);

  return (
    <Modal
      open={target !== null}
      onCancel={() => {
        form.resetFields();
        onCancel();
      }}
      title={target ? `Duplicate "${target.name}"` : 'Duplicate role'}
      maskClosable={false}
      keyboard={false}
      destroyOnHidden
      okText="Create copy"
      confirmLoading={loading}
      closable={!loading}
      cancelButtonProps={{ disabled: loading }}
      onOk={() => void form.submit()}
    >
      <Form
        form={form}
        layout="vertical"
        onFinish={(values) => {
          if (!target) return;
          onSubmit(target.id, values);
        }}
      >
        <Form.Item label="New role name" name="name" rules={[{ required: true, min: 2 }]}>
          <Input />
        </Form.Item>
        <Form.Item label="New role code" name="code" rules={[{ required: true, min: 2 }]}>
          <Input />
        </Form.Item>
        <Form.Item label="Description" name="description">
          <Input.TextArea rows={3} maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
