'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import {
  CalendarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
  ExclamationCircleOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { Card, Empty, Tag } from 'antd';
import type { AttentionCategory, AttentionItem } from '@/types/presentation';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface NeedsAttentionWidgetProps {
  items: AttentionItem[];
}

const CATEGORY_ICON: Record<AttentionCategory, { bg: string; fg: string; icon: ReactNode }> = {
  pending_approval: {
    bg: BRAND_COLORS.sunsetYellowSoft,
    fg: BRAND_COLORS.brownPrimary,
    icon: <CheckSquareOutlined />,
  },
  expiring_document: {
    bg: UI_COLORS.errorBg,
    fg: UI_COLORS.error,
    icon: <CalendarOutlined />,
  },
  upcoming_review: {
    bg: UI_COLORS.warningBg,
    fg: UI_COLORS.warning,
    icon: <ClockCircleOutlined />,
  },
  personal_task: {
    bg: UI_COLORS.successBg,
    fg: UI_COLORS.success,
    icon: <CheckSquareOutlined />,
  },
  organisational_alert: {
    bg: UI_COLORS.errorBg,
    fg: UI_COLORS.error,
    icon: <ExclamationCircleOutlined />,
  },
};

const BADGE_STYLE: Record<AttentionItem['badgeTone'], { bg: string; fg: string }> = {
  warning: { bg: BRAND_COLORS.sunsetYellowSoft, fg: BRAND_COLORS.sunsetYellowInk },
  danger: { bg: UI_COLORS.errorBg, fg: UI_COLORS.error },
  success: { bg: UI_COLORS.successBg, fg: UI_COLORS.success },
  neutral: { bg: '#F3F4F6', fg: '#4B5563' },
};

export function NeedsAttentionWidget({ items }: NeedsAttentionWidgetProps) {
  return (
    <Card
      className="h-full"
      title={
        <div>
          <div className="text-base font-semibold text-[#29251F]">Needs attention</div>
          <div className="text-xs font-normal text-[#5F5F5F]">
            Priority items requiring review or action
          </div>
        </div>
      }
      extra={
        <Link href="/tasks" className="text-xs font-semibold text-[#764E01]">
          View tasks <RightOutlined style={{ fontSize: 10 }} />
        </Link>
      }
    >
      {items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No pending attention items" />
      ) : (
        <div className="divide-y divide-[#F1EDE5]">
          {items.map((item) => {
            const iconMeta = CATEGORY_ICON[item.category];
            const badge = BADGE_STYLE[item.badgeTone];
            return (
              <Link
                key={item.id}
                href={item.href}
                className="flex items-center justify-between gap-3 py-3 text-inherit no-underline transition hover:bg-[#FCF9F2] first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: iconMeta.bg, color: iconMeta.fg }}
                  >
                    {iconMeta.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#29251F]">
                      {item.title}
                    </div>
                    <div className="truncate text-xs text-[#5F5F5F]">{item.meta}</div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Tag
                    style={{
                      backgroundColor: badge.bg,
                      color: badge.fg,
                      borderColor: 'transparent',
                      fontWeight: 600,
                      marginInlineEnd: 0,
                    }}
                  >
                    {item.badgeLabel}
                  </Tag>
                  <RightOutlined className="text-xs text-[#8A8175]" />
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}
