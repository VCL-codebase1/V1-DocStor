'use client';

import { SaveOutlined } from '@ant-design/icons';
import { Button, Card, Form, Input, Select } from 'antd';
import {
  COMPANY_TYPES,
  type CompanySummaryItem,
  type UpdateCompanyInput,
} from '@v1-docstor/contracts';

interface CompanyEditCardProps {
  company: CompanySummaryItem;
  allCompanies: CompanySummaryItem[];
  saving: boolean;
  onSubmit: (values: UpdateCompanyInput) => void;
}

export function CompanyEditCard({ company, allCompanies, saving, onSubmit }: CompanyEditCardProps) {
  return (
    <Card title="Edit company metadata" className="border-[#E8E4DD]">
      <Form<UpdateCompanyInput>
        layout="vertical"
        initialValues={{
          displayName: company.displayName,
          legalName: company.legalName,
          companyCode: company.companyCode,
          companyType: company.companyType,
          parentCompanyId: company.parentCompanyId,
          countryCode: company.countryCode,
          timezone: company.timezone,
          description: company.description ?? '',
        }}
        onFinish={onSubmit}
      >
        <div className="grid gap-3 md:grid-cols-2">
          <Form.Item name="displayName" label="Display name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="legalName" label="Legal name" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="companyCode" label="Company code" rules={[{ required: true }]}>
            <Input />
          </Form.Item>
          <Form.Item name="companyType" label="Company type">
            <Select
              options={COMPANY_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))}
            />
          </Form.Item>
          <Form.Item name="parentCompanyId" label="Parent company">
            <Select
              allowClear
              placeholder="None (root entity)"
              options={allCompanies
                .filter((item) => item.id !== company.id && item.status !== 'archived')
                .map((item) => ({
                  value: item.id,
                  label: `${item.displayName} (${item.companyCode})`,
                }))}
            />
          </Form.Item>
          <Form.Item name="timezone" label="Timezone">
            <Input />
          </Form.Item>
        </div>
        <Form.Item name="description" label="Description">
          <Input.TextArea rows={2} />
        </Form.Item>
        <Button type="primary" htmlType="submit" icon={<SaveOutlined />} loading={saving}>
          Save changes
        </Button>
      </Form>
    </Card>
  );
}
