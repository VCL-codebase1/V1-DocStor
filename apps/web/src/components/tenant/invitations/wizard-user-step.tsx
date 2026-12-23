'use client';
import { InvitationEmailField } from '@/components/shared/invitation-email-field';

import { Form, Input, Select, type FormInstance } from 'antd';
import { TENANT_MEMBERSHIP_TYPES, type TenantMembershipType } from '@v1-docstor/contracts';

export interface WizardUserFormValues {
  displayName: string;
  email: string;
  membershipType: TenantMembershipType;
  message?: string;
}

interface WizardUserStepProps {
  form: FormInstance<WizardUserFormValues>;
  onChange: (vals: Partial<WizardUserFormValues>) => void;
}

export function WizardUserStep({ form, onChange }: WizardUserStepProps) {
  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ membershipType: 'employee' }}
      onValuesChange={(_, all) => onChange(all)}
    >
      <Form.Item
        label="Full name"
        name="displayName"
        rules={[{ required: true, min: 2, message: 'Enter the full name.' }]}
      >
        <Input placeholder="e.g. Amina Bello" />
      </Form.Item>
      <InvitationEmailField
        scope="tenant"
        label="Work email"
        name="email"
        placeholder="name@organisation.com"
      />
      <Form.Item label="Membership type" name="membershipType" rules={[{ required: true }]}>
        <Select
          options={TENANT_MEMBERSHIP_TYPES.map((t) => ({
            value: t,
            label: t.replace(/_/g, ' '),
          }))}
        />
      </Form.Item>
      <Form.Item label="Personal note (optional)" name="message">
        <Input.TextArea rows={2} maxLength={500} placeholder="Included in the invitation email." />
      </Form.Item>
    </Form>
  );
}
