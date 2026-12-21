'use client';

import { useEffect } from 'react';
import { Button, Card, Descriptions, Form, Input, Select } from 'antd';
import {
  TENANT_MEMBERSHIP_TYPES,
  type TenantMembershipDetailItem,
  type UpdateMembershipInput,
} from '@v1-docstor/contracts';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface MembershipMetadataCardProps {
  member: TenantMembershipDetailItem;
  canUpdate: boolean;
  saving: boolean;
  onSave: (values: UpdateMembershipInput) => void;
}

export function MembershipMetadataCard({
  member,
  canUpdate,
  saving,
  onSave,
}: MembershipMetadataCardProps) {
  const [form] = Form.useForm<UpdateMembershipInput>();

  useEffect(() => {
    form.setFieldsValue({
      membershipType: member.membershipType,
      employeeReference: member.employeeReference ?? undefined,
      jobTitle: member.jobTitle ?? undefined,
    });
  }, [member, form]);

  return (
    <Card title="Profile & membership details" style={{ borderColor: UI_COLORS.border }}>
      <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" bordered className="mb-4">
        <Descriptions.Item label="Account status">{member.accountStatus}</Descriptions.Item>
        <Descriptions.Item label="Joined">{formatDateShort(member.joinedAt)}</Descriptions.Item>
        <Descriptions.Item label="Last login">
          {formatDateShort(member.lastLoginAt)}
        </Descriptions.Item>
      </Descriptions>

      <Form form={form} layout="vertical" disabled={!canUpdate} onFinish={onSave}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Form.Item label="Membership type" name="membershipType">
            <Select
              options={TENANT_MEMBERSHIP_TYPES.map((t) => ({
                value: t,
                label: t.replace(/_/g, ' '),
              }))}
            />
          </Form.Item>
          <Form.Item label="Employee reference" name="employeeReference">
            <Input placeholder="Optional internal reference" />
          </Form.Item>
          <Form.Item label="Job title" name="jobTitle">
            <Input placeholder="Optional job title" />
          </Form.Item>
        </div>
        {canUpdate ? (
          <Button type="primary" htmlType="submit" loading={saving}>
            Save metadata
          </Button>
        ) : null}
      </Form>
    </Card>
  );
}
