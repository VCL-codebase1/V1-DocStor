'use client';

import Link from 'next/link';
import { ClockCircleOutlined } from '@ant-design/icons';
import { Button, Card, Result } from 'antd';
import { PageHeader } from '@/components/shared/page-header';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface ModulePlaceholderProps {
  title: string;
  description: string;
  plannedPhase?: string;
}

export function ModulePlaceholder({
  title,
  description,
  plannedPhase = 'This module will become available once enabled for your workspace.',
}: ModulePlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <Card>
        <Result
          icon={<ClockCircleOutlined style={{ color: BRAND_COLORS.brownPrimary }} />}
          title={`${title} is not yet enabled`}
          subTitle={`${description} ${plannedPhase}`}
          extra={
            <Link href="/dashboard">
              <Button type="primary">Return to Overview</Button>
            </Link>
          }
        />
      </Card>
    </div>
  );
}
