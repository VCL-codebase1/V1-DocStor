'use client';

import { Card, Form, Input, InputNumber, Switch, Tag, type FormInstance } from 'antd';
import type { UpdateTenantSettingsInput } from '@v1-docstor/contracts';
import { UI_COLORS } from '@/theme/brand-theme';

interface TenantControlledFormCardProps {
  form: FormInstance<UpdateTenantSettingsInput>;
  canEdit: boolean;
  onSubmit: (values: UpdateTenantSettingsInput) => void;
}

export function TenantControlledFormCard({
  form,
  canEdit,
  onSubmit,
}: TenantControlledFormCardProps) {
  return (
    <Card
      title={
        <div className="flex flex-wrap items-center gap-2">
          <span>Tenant-controlled settings</span>
          {!canEdit ? <Tag>Read-only access</Tag> : null}
        </div>
      }
      style={{ borderColor: UI_COLORS.border }}
    >
      <Form form={form} layout="vertical" disabled={!canEdit} onFinish={onSubmit}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Form.Item label="Display name" name="displayName" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Legal name" name="legalName" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Timezone" name="timezone" rules={[{ required: true, min: 2 }]}>
            <Input placeholder="e.g. Africa/Lagos or UTC" />
          </Form.Item>
          <Form.Item label="Locale" name="locale" rules={[{ required: true, min: 2 }]}>
            <Input placeholder="e.g. en-GB" />
          </Form.Item>
          <Form.Item
            label="Session timeout (minutes)"
            name="sessionTimeoutMinutes"
            rules={[{ required: true }]}
          >
            <InputNumber min={15} max={1440} className="w-full" />
          </Form.Item>
          <Form.Item
            label="Invitation expiry (hours)"
            name="invitationExpiryHours"
            rules={[{ required: true }]}
          >
            <InputNumber min={1} max={336} className="w-full" />
          </Form.Item>
          <Form.Item
            label="Default document review cycle (days)"
            name="defaultReviewCycleDays"
            rules={[{ required: true }]}
          >
            <InputNumber min={1} max={3650} className="w-full" />
          </Form.Item>
        </div>

        <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-3">
          <Form.Item label="Require MFA for all members" name="mfaRequired" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item
            label="Allow company branding override"
            name="allowCompanyBrandingOverride"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
          <Form.Item
            label="Allow company review cycle override"
            name="allowCompanyReviewOverride"
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </div>
      </Form>
    </Card>
  );
}
