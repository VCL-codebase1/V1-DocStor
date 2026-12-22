'use client';

import { PageBack } from './page-back';
import type { ReactNode } from 'react';
import { Space, Typography } from 'antd';

interface PageHeaderProps {
  title: string;
  description: string;
  actions?: ReactNode;
  back?: ReactNode;
}

export function PageHeader({ title, description, back, actions }: PageHeaderProps) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div>
        {back ?? <PageBack />}
        <Typography.Title level={2} style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>
          {title}
        </Typography.Title>
        <Typography.Paragraph type="secondary" style={{ margin: '2px 0 0 0', fontSize: 13 }}>
          {description}
        </Typography.Paragraph>
      </div>
      {actions ? <Space wrap>{actions}</Space> : null}
    </div>
  );
}
