'use client';

import type { ReactNode } from 'react';
import { Card } from 'antd';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface PlatformKpiCardProps {
  label: string;
  value: string | number;
  hint: string;
  icon: ReactNode;
}

export function PlatformKpiCard({ label, value, hint, icon }: PlatformKpiCardProps) {
  return (
    <Card className="h-full border-[#E8E4DD]" styles={{ body: { padding: '18px 20px' } }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-[12.5px] font-medium text-[#5F5F5F]">{label}</div>
          <div className="mt-1.5 text-[28px] font-bold leading-tight text-[#29251F]">{value}</div>
          <div className="mt-1 text-[12px] text-[#5C564E]">{hint}</div>
        </div>
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[18px]"
          style={{
            backgroundColor: BRAND_COLORS.sunsetYellowSoft,
            color: BRAND_COLORS.brownPrimary,
          }}
        >
          {icon}
        </div>
      </div>
    </Card>
  );
}
