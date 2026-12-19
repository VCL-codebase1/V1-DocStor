'use client';

import { MailOutlined } from '@ant-design/icons';
import { Card, Descriptions, Tag } from 'antd';
import type { PlatformSettingsState } from '@v1-docstor/contracts';

interface EmailPostureCardProps {
  settings: PlatformSettingsState;
}

export function EmailPostureCard({ settings }: EmailPostureCardProps) {
  return (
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
        <Descriptions.Item label="Security Sender Name">{settings.emailFromName}</Descriptions.Item>
        <Descriptions.Item label="Security Sender Email">
          <code>{settings.emailFromAddress}</code>
        </Descriptions.Item>
        <Descriptions.Item label="Notifications Sender">
          <code>{settings.emailNotificationsFrom}</code>
        </Descriptions.Item>
      </Descriptions>
    </Card>
  );
}
