'use client';
import { ownerOptions, departmentOwner } from '@/lib/department-options';

import { DatePicker, Form, Input, Modal, Select } from 'antd';
import type {
  ClassificationCode,
  ClearanceScopeType,
  CompanySummaryItem,
  CreateMembershipClearanceInput,
  DepartmentSummaryItem,
  DocumentClassificationItem,
  DocumentMemberOption,
} from '@v1-docstor/contracts';
type IsoDateLike = { toISOString(): string };

interface GrantClearanceModalProps {
  open: boolean;
  members: DocumentMemberOption[];
  classifications: DocumentClassificationItem[];
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (input: CreateMembershipClearanceInput) => Promise<void>;
}

export function GrantClearanceModal(props: GrantClearanceModalProps) {
  if (!props.open) return null;
  return <GrantClearanceModalContent {...props} />;
}

function GrantClearanceModalContent({
  open,
  members,
  classifications,
  companies,
  departments,
  submitting,
  onCancel,
  onSubmit,
}: GrantClearanceModalProps) {
  const [form] = Form.useForm<{
    membershipId: string;
    classificationCode: ClassificationCode;
    scopeType: ClearanceScopeType;
    companyId?: string;
    departmentId?: string;
    reason: string;
    expiresAt?: IsoDateLike;
  }>();
  const scopeType = Form.useWatch('scopeType', form) ?? 'tenant';
  const companyId = Form.useWatch('companyId', form);

  return (
    <Modal
      open={open}
      title="Grant confidentiality clearance"
      okText="Grant clearance"
      confirmLoading={submitting}
      mask={{ closable: false }}
      closable={!submitting}
      cancelButtonProps={{ disabled: submitting }}
      keyboard={false}
      onCancel={onCancel}
      afterClose={() => {
        form.resetFields();
      }}
      onOk={async () => {
        const vals = await form.validateFields();
        await onSubmit({
          membershipId: vals.membershipId,
          classificationCode: vals.classificationCode,
          scopeType: vals.scopeType,
          companyId: vals.scopeType === 'tenant' ? null : (departmentOwner(vals.companyId) ?? null),
          departmentId: vals.scopeType === 'department' ? (vals.departmentId ?? null) : null,
          reason: vals.reason.trim(),
          expiresAt: vals.expiresAt ? vals.expiresAt.toISOString() : null,
        });
      }}
    >
      <Form form={form} layout="vertical" initialValues={{ scopeType: 'tenant' }} className="mt-3">
        <Form.Item name="membershipId" label="Member" rules={[{ required: true }]}>
          <Select
            showSearch
            optionFilterProp="label"
            options={members
              .filter((m) => m.status === 'active')
              .map((m) => ({
                value: m.id,
                label: m.jobTitle ? `${m.displayName} — ${m.jobTitle}` : m.displayName,
              }))}
          />
        </Form.Item>
        <Form.Item name="classificationCode" label="Clearance level" rules={[{ required: true }]}>
          <Select
            options={classifications.map((c) => ({
              value: c.code,
              label: `${c.securityRank}. ${c.label}`,
            }))}
          />
        </Form.Item>
        <Form.Item name="scopeType" label="Scope" rules={[{ required: true }]}>
          <Select
            onChange={() => form.setFieldsValue({ companyId: undefined, departmentId: undefined })}
            options={[
              { value: 'tenant', label: 'Tenant-wide' },
              { value: 'company', label: 'Specific company' },
              { value: 'department', label: 'Specific department' },
            ]}
          />
        </Form.Item>
        {scopeType !== 'tenant' ? (
          <Form.Item name="companyId" label="Organisation" rules={[{ required: true }]}>
            <Select
              onChange={() => form.setFieldValue('departmentId', undefined)}
              options={ownerOptions(companies, scopeType === 'department')}
            />
          </Form.Item>
        ) : null}
        {scopeType === 'department' ? (
          <Form.Item name="departmentId" label="Department" rules={[{ required: true }]}>
            <Select
              disabled={!companyId}
              options={departments
                .filter((d) => d.companyId === departmentOwner(companyId))
                .map((d) => ({ value: d.id, label: d.name }))}
            />
          </Form.Item>
        ) : null}
        <Form.Item name="expiresAt" label="Expiry (optional)">
          <DatePicker className="w-full" showTime />
        </Form.Item>
        <Form.Item
          name="reason"
          label="Authorisation justification"
          rules={[{ required: true, min: 3 }]}
        >
          <Input.TextArea rows={2} maxLength={500} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
