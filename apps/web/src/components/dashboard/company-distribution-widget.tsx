'use client';

import { CalendarOutlined } from '@ant-design/icons';
import { Card, Empty, Tag } from 'antd';
import type { CompanyDistributionItem } from '@/types/presentation';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface CompanyDistributionWidgetProps {
  items: CompanyDistributionItem[];
  scopeLabel: string;
}

export function CompanyDistributionWidget({ items, scopeLabel }: CompanyDistributionWidgetProps) {
  const maxCount = Math.max(1, ...items.map((item) => item.count));

  return (
    <Card
      className="h-full"
      title={
        <div>
          <div className="text-base font-semibold text-[#29251F]">Documents by company</div>
          <div className="text-xs font-normal text-[#5F5F5F]">
            Registered documents across authorised companies
          </div>
        </div>
      }
      extra={
        <Tag icon={<CalendarOutlined />} style={{ marginInlineEnd: 0 }}>
          {scopeLabel}
        </Tag>
      }
    >
      {items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No company records available" />
      ) : (
        <div
          role="img"
          aria-label="Horizontal bar chart showing document counts by company"
          className="max-h-64 space-y-3.5 overflow-y-auto pr-1"
        >
          {items.map((item, idx) => {
            const widthPercent = Math.max(6, Math.round((item.count / maxCount) * 100));
            const barColor = idx % 2 === 0 ? BRAND_COLORS.brownPrimary : BRAND_COLORS.sunsetYellow;

            return (
              <div
                key={item.companyId}
                className="grid grid-cols-[minmax(96px,135px)_1fr_36px] items-center gap-3"
              >
                <span
                  className="truncate text-[13px] font-medium text-[#29251F]"
                  title={item.companyName}
                >
                  {item.companyName}
                </span>
                <div
                  className="h-2.5 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: UI_COLORS.trackBg }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${widthPercent}%`, backgroundColor: barColor }}
                  />
                </div>
                <span className="text-right text-[13px] font-semibold text-[#29251F] tabular-nums">
                  {item.count.toLocaleString()}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
