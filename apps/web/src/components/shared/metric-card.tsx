'use client';

import type { ReactNode } from 'react';
import { Card, Skeleton } from 'antd';
import type { DashboardMetric } from '@/types/presentation';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface MetricCardProps {
  metric: DashboardMetric;
  icon: ReactNode;
  loading?: boolean;
}

const TONE_STYLES: Record<
  DashboardMetric['tone'],
  { iconBg: string; iconFg: string; captionFg: string }
> = {
  brand: {
    iconBg: BRAND_COLORS.sunsetYellowSoft,
    iconFg: BRAND_COLORS.brownPrimary,
    captionFg: UI_COLORS.success,
  },
  warning: {
    iconBg: UI_COLORS.warningBg,
    iconFg: UI_COLORS.warning,
    captionFg: BRAND_COLORS.brownPrimary,
  },
  danger: {
    iconBg: UI_COLORS.errorBg,
    iconFg: UI_COLORS.error,
    captionFg: UI_COLORS.error,
  },
  info: {
    iconBg: UI_COLORS.infoBg,
    iconFg: UI_COLORS.info,
    captionFg: UI_COLORS.textSecondary,
  },
};

export function MetricCard({ metric, icon, loading = false }: MetricCardProps) {
  const tone = TONE_STYLES[metric.tone];

  return (
    <Card className="h-full" styles={{ body: { padding: '18px 20px' } }}>
      {loading ? (
        <Skeleton active paragraph={{ rows: 2 }} title={false} />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[#5F5F5F]">{metric.label}</span>
            <span
              className="flex h-8 w-8 items-center justify-center rounded-lg text-sm"
              style={{ backgroundColor: tone.iconBg, color: tone.iconFg }}
            >
              {icon}
            </span>
          </div>

          <div className="text-3xl font-bold tracking-tight text-[#29251F] tabular-nums">
            {metric.availability === 'unavailable' || metric.value === null
              ? '—'
              : metric.value.toLocaleString()}
          </div>

          <div className="text-xs font-medium" style={{ color: tone.captionFg }}>
            {metric.caption}
          </div>
        </div>
      )}
    </Card>
  );
}
