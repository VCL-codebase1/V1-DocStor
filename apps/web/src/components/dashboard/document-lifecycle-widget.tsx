'use client';

import { Card, Empty, Tag } from 'antd';
import type { LifecycleSegment, LifecycleStatus } from '@/types/presentation';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface DocumentLifecycleWidgetProps {
  totalCount: number;
  headlineCount: number;
  headlinePercent: number;
  segments: LifecycleSegment[];
}

const SEGMENT_COLORS: Record<LifecycleStatus, string> = {
  effective: BRAND_COLORS.brownPrimary,
  approved: '#0F766E',
  pending_approval: BRAND_COLORS.sunsetYellow,
  draft: '#D6A954',
  expired: UI_COLORS.error,
  archived: '#B5AEA3',
};

export function DocumentLifecycleWidget({
  totalCount,
  headlineCount,
  headlinePercent,
  segments,
}: DocumentLifecycleWidgetProps) {
  return (
    <Card
      className="h-full"
      title={
        <div>
          <div className="text-base font-semibold text-[#29251F]">Document lifecycle</div>
          <div className="text-xs font-normal text-[#5F5F5F]">
            Status distribution across {totalCount.toLocaleString()} controlled records
          </div>
        </div>
      }
    >
      {totalCount === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="No lifecycle data available" />
      ) : (
        <div>
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <div className="text-3xl font-bold tracking-tight text-[#29251F] tabular-nums">
                {headlineCount.toLocaleString()}
              </div>
              <div className="text-xs text-[#5F5F5F]">Effective controlled documents</div>
            </div>
            <Tag
              style={{
                backgroundColor: UI_COLORS.successBg,
                color: UI_COLORS.success,
                borderColor: '#BBF7D0',
                fontWeight: 600,
                marginInlineEnd: 0,
              }}
            >
              {headlinePercent}%
            </Tag>
          </div>

          <div
            role="img"
            aria-label="Segmented bar showing document lifecycle proportions"
            className="mb-4 flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-[#F1EDE5]"
          >
            {segments
              .filter((s) => s.count > 0)
              .map((segment) => (
                <div
                  key={segment.status}
                  title={`${segment.label}: ${segment.count} (${segment.percentage}%)`}
                  style={{
                    width: `${segment.percentage}%`,
                    backgroundColor: SEGMENT_COLORS[segment.status],
                  }}
                />
              ))}
          </div>

          <div className="space-y-2">
            {segments.map((segment) => (
              <div key={segment.status} className="flex items-center justify-between text-[13px]">
                <span className="flex items-center gap-2 text-[#29251F]">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: SEGMENT_COLORS[segment.status] }}
                  />
                  <span>{segment.label}</span>
                </span>
                <span className="font-semibold text-[#29251F] tabular-nums">
                  {segment.count.toLocaleString()}{' '}
                  <span className="font-normal text-[#5F5F5F]">({segment.percentage}%)</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
