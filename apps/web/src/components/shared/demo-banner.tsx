'use client';

import { InfoCircleOutlined } from '@ant-design/icons';
import { Alert } from 'antd';

interface DemoBannerProps {
  context?: string;
}

export function DemoBanner({
  context = 'Synthetic demonstration fixtures are displayed while database and authentication integrations are pending.',
}: DemoBannerProps) {
  return (
    <Alert
      className="mb-5"
      type="info"
      showIcon
      icon={<InfoCircleOutlined />}
      title="Demonstration Preview Mode"
      description={context}
    />
  );
}
