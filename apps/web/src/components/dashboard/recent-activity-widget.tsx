'use client';

import Link from 'next/link';
import { RightOutlined } from '@ant-design/icons';
import { Avatar, Card, Empty } from 'antd';
import type { RecentActivityItem } from '@/types/presentation';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface RecentActivityWidgetProps {
  items: RecentActivityItem[];
}

export function RecentActivityWidget({ items }: RecentActivityWidgetProps) {
  return (
    <Card
      className="h-full"
      title={
        <div>
          <div className="text-base font-semibold text-[#29251F]">Recent activity</div>
          <div className="text-xs font-normal text-[#5F5F5F]">
            Latest controlled document events
          </div>
        </div>
      }
      extra={
        <Link href="/governance/audit" className="text-xs font-semibold text-[#764E01]">
          View log <RightOutlined style={{ fontSize: 10 }} />
        </Link>
      }
    >
      {items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No recent activity recorded" />
      ) : (
        <div className="divide-y divide-[#F1EDE5]">
          {items.map((item) => (
            <div key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <Avatar
                size={34}
                style={{
                  backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                  color: BRAND_COLORS.brownPrimary,
                  fontWeight: 700,
                  fontSize: 12,
                  flexShrink: 0,
                }}
              >
                {item.actorInitials}
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-[#29251F]">
                  <span className="font-semibold">{item.actorName}</span> {item.actionText}
                </div>
                <div className="truncate text-xs text-[#5F5F5F]">
                  {item.documentTitle} · {item.timeAgo}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
