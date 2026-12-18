'use client';

import { useState } from 'react';
import { MailOutlined, SettingOutlined } from '@ant-design/icons';
import { App, Button, Card, Col, Descriptions, Form, InputNumber, Row, Skeleton, Tag } from 'antd';
import type { UpdatePlatformSettingsInput } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { usePlatformMutations, usePlatformSettings } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';
import { BRAND_COLORS } from '@/theme/brand-theme';

export default function PlatformSettingsPage() {
  const { message } = App.useApp();
  const { data: settings, isLoading } = usePlatformSettings();
  const { updateSettings } = usePlatformMutations();
  const [stepUpOpen, setStepUpOpen] = useState(false);

  if (isLoading || !settings) {
    return <Skeleton active paragraph={{ rows: 6 }} />;
  }

  const handleSave = async (values: UpdatePlatformSettingsInput) => {
    try {
      await updateSettings.mutateAsync(values);
      message.success('Platform defaults and privileged session policies updated.');
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      message.error(err instanceof ApiRequestError ? err.message : 'Unable to save settings.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F]">
          Platform Settings &amp; Email Configuration
        </h1>
        <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
          Configure tenant provisioning defaults, privileged session controls, and verify Resend
          sender identity posture.
        </p>
      </div>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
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
              onFinish={handleSave}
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
                loading={updateSettings.isPending}
                style={{
                  backgroundColor: BRAND_COLORS.brownPrimary,
                  borderColor: BRAND_COLORS.brownPrimary,
                }}
              >
                Save platform defaults
              </Button>
            </Form>
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            title={
              <span className="flex items-center gap-2">
                <MailOutlined /> Transactional Email Posture (Resend)
              </span>
            }
            className="h-full border-[#E8E4DD]"
          >
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Provider Status">
                {settings.emailProviderConfigured ? (
                  <Tag color="green">Configured</Tag>
                ) : (
                  <Tag color="orange">Not configured (RESEND_API_KEY unset)</Tag>
                )}
              </Descriptions.Item>
              <Descriptions.Item label="Security Sender Name">
                {settings.emailFromName}
              </Descriptions.Item>
              <Descriptions.Item label="Security Sender Email">
                <code>{settings.emailFromAddress}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Notifications Sender">
                <code>{settings.emailNotificationsFrom}</code>
              </Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
      </Row>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Step-up MFA verified. Click Save to apply changes.');
        }}
      />
    </div>
  );
}
