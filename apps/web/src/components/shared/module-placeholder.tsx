'use client';

import Link from 'next/link';
import { ClockCircleOutlined } from '@ant-design/icons';
import { Button, Card, Result, Tag } from 'antd';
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
  plannedPhase = 'Planned for upcoming implementation stage',
}: ModulePlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} description={description} />
      <Card>
        <Result
          icon={<ClockCircleOutlined style={{ color: BRAND_COLORS.brownPrimary }} />}
          title={`${title} is not yet implemented`}
          subTitle={description}
          extra={
            <div className="flex flex-col items-center gap-4">
              <Tag
                style={{
                  backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                  color: BRAND_COLORS.sunsetYellowInk,
                  borderColor: BRAND_COLORS.sunsetYellowSecondary,
                }}
              >
                {plannedPhase}
              </Tag>
              <Link href="/dashboard">
                <Button type="primary">Return to Overview</Button>
              </Link>
            </div>
          }
        />
      </Card>
    </div>
  );
}
