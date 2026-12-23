'use client';

import { useState } from 'react';
import { Form, Modal, Select } from 'antd';
import type {
  AssignRoleInput,
  CompanySummaryItem,
  DepartmentSummaryItem,
  RoleScopeType,
  RoleSummaryItem,
} from '@v1-docstor/contracts';

interface AssignRoleModalProps {
  open: boolean;
  roles: RoleSummaryItem[];
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  loading: boolean;
  onCancel: () => void;
  onSubmit: (v: AssignRoleInput) => void;
}

export function AssignRoleModal({
  open,
  roles,
  companies,
  departments,
  loading,
  onCancel,
  onSubmit,
}: AssignRoleModalProps) {
  const [form] = Form.useForm<{
    roleId: string;
    scopeType: RoleScopeType;
    companyId?: string;
    departmentId?: string;
  }>();
  const [scope, setScope] = useState<RoleScopeType>('tenant');
  const [companyId, setCompanyId] = useState<string | undefined>(undefined);

  return (
    <Modal
      open={open}
      onCancel={onCancel}
      title="Assign scoped role"
      maskClosable={false}
      keyboard={false}
      destroyOnHidden
      afterClose={() => {
        setScope('tenant');
        setCompanyId(undefined);
      }}
      confirmLoading={loading}
      closable={!loading}
      cancelButtonProps={{ disabled: loading }}
      onOk={() => void form.submit()}
    >
      <Form
        clearOnDestroy
        form={form}
        layout="vertical"
        initialValues={{ scopeType: 'tenant' }}
        onFinish={(v) => {
          onSubmit({
            roleId: v.roleId,
            scopeType: v.scopeType,
            companyId: v.scopeType === 'tenant' ? null : (v.companyId ?? null),
            departmentId: v.scopeType === 'department' ? (v.departmentId ?? null) : null,
          });
        }}
      >
        <Form.Item label="Role" name="roleId" rules={[{ required: true }]}>
          <Select
            options={roles.map((r) => ({
              value: r.id,
              label: `${r.name}${r.isSystemTemplate ? ' (System)' : ''}`,
            }))}
          />
        </Form.Item>
        <Form.Item label="Scope type" name="scopeType" rules={[{ required: true }]}>
          <Select
            onChange={(val: RoleScopeType) => {
              setScope(val);
              form.setFieldsValue({ companyId: undefined, departmentId: undefined });
            }}
            options={[
              { value: 'tenant', label: 'Tenant scope' },
              { value: 'company', label: 'Company scope' },
              { value: 'department', label: 'Department scope' },
            ]}
          />
        </Form.Item>
        {scope !== 'tenant' ? (
          <Form.Item label="Company" name="companyId" rules={[{ required: true }]}>
            <Select
              onChange={(val) => {
                setCompanyId(val);
                form.setFieldValue('departmentId', undefined);
              }}
              options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
        ) : null}
        {scope === 'department' ? (
          <Form.Item label="Department" name="departmentId" rules={[{ required: true }]}>
            <Select
              disabled={!companyId}
              options={departments
                .filter((d) => d.companyId === companyId)
                .map((d) => ({ value: d.id, label: d.name }))}
            />
          </Form.Item>
        ) : null}
      </Form>
    </Modal>
  );
}
