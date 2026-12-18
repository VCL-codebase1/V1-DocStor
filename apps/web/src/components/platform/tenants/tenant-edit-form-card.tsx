'use client';

import { Button, Card, Col, Form, Input, InputNumber, Row } from 'antd';
import type { TenantDetailItem } from '@v1-docstor/contracts';
import type { EditTenantValues } from '@/hooks/platform/use-tenant-detail-controller';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface TenantEditFormCardProps {
  tenant: TenantDetailItem;
  saving: boolean;
  onSave: (values: EditTenantValues) => Promise<void>;
}

export function TenantEditFormCard({ tenant, saving, onSave }: TenantEditFormCardProps) {
  const quotaBytes = Number(tenant.allocatedQuotaBytes);
  const quotaGb = Math.max(1, Math.round(quotaBytes / (1024 * 1024 * 1024)));

  return (
    <Card title="Edit Tenant Configuration" className="h-full border-[#E8E4DD]">
      <Form<EditTenantValues>
        layout="vertical"
        requiredMark={false}
        initialValues={{
          displayName: tenant.displayName,
          legalName: tenant.legalName,
          countryCode: tenant.countryCode,
          timezone: tenant.timezone,
          locale: tenant.locale,
          storageQuotaGb: quotaGb,
          sessionTimeoutMinutes: tenant.sessionTimeoutMinutes,
          defaultReviewCycleDays: tenant.defaultReviewCycleDays,
        }}
        onFinish={(values) => void onSave(values)}
      >
        <Row gutter={16}>
          <Col xs={24} sm={12}>
            <Form.Item
              label="Display Name"
              name="displayName"
              rules={[{ required: true }, { min: 2 }]}
            >
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item label="Legal Name" name="legalName" rules={[{ required: true }, { min: 2 }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item
              label="Country Code"
              name="countryCode"
              rules={[{ required: true }, { len: 2 }]}
            >
              <Input maxLength={2} />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item label="Timezone" name="timezone" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item label="Locale" name="locale" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item
              label="Storage Quota (GB)"
              name="storageQuotaGb"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={100000} className="w-full" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item
              label="Session Timeout (min)"
              name="sessionTimeoutMinutes"
              rules={[{ required: true }]}
            >
              <InputNumber min={15} max={1440} className="w-full" />
            </Form.Item>
          </Col>
          <Col xs={24} sm={8}>
            <Form.Item
              label="Review Cycle (days)"
              name="defaultReviewCycleDays"
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={3650} className="w-full" />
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
          Save configuration
        </Button>
      </Form>
    </Card>
  );
}
