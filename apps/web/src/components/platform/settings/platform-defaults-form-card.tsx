'use client';

import { SettingOutlined } from '@ant-design/icons';
import { Button, Card, Col, Form, InputNumber, Row } from 'antd';
import type { PlatformSettingsState, UpdatePlatformSettingsInput } from '@v1-docstor/contracts';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface PlatformDefaultsFormCardProps {
  settings: PlatformSettingsState;
  saving: boolean;
  onSave: (values: UpdatePlatformSettingsInput) => Promise<void>;
}

export function PlatformDefaultsFormCard({
  settings,
  saving,
  onSave,
}: PlatformDefaultsFormCardProps) {
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <SettingOutlined /> Global Governance Defaults
        </span>
      }
      className="h-full border-[#E8E4DD]"
    >
      <Form<UpdatePlatformSettingsInput>
        layout="vertical"
        requiredMark={false}
        initialValues={{
          defaultTenantQuotaGb: settings.defaultTenantQuotaGb,
          invitationExpiryHours: settings.invitationExpiryHours,
          privilegedIdleTimeoutMinutes: settings.privilegedIdleTimeoutMinutes,
          privilegedMaxSessionHours: settings.privilegedMaxSessionHours,
          stepUpMaxAgeMinutes: settings.stepUpMaxAgeMinutes,
        }}
        onFinish={(values) => void onSave(values)}
      >
        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item
              label="Default Tenant Storage Quota (GB)"
              name="defaultTenantQuotaGb"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={100000} className="w-full" size="large" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              label="Invitation Validity (Hours)"
              name="invitationExpiryHours"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={336} className="w-full" size="large" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              label="Privileged Idle Timeout (Minutes)"
              name="privilegedIdleTimeoutMinutes"
              rules={[{ required: true }]}
            >
              <InputNumber min={5} max={1440} className="w-full" size="large" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              label="Privileged Max Session (Hours)"
              name="privilegedMaxSessionHours"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={72} className="w-full" size="large" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              label="Step-Up MFA Window (Minutes)"
              name="stepUpMaxAgeMinutes"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={60} className="w-full" size="large" />
            </Form.Item>
          </Col>
        </Row>

        <Button
          type="primary"
          htmlType="submit"
          loading={saving}
          style={{
            backgroundColor: BRAND_COLORS.brownPrimary,
            borderColor: BRAND_COLORS.brownPrimary,
          }}
        >
          Save platform defaults
        </Button>
      </Form>
    </Card>
  );
}
