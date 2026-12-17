'use client';

import { InfoCircleOutlined } from '@ant-design/icons';
import { Tag } from 'antd';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface DemoBannerProps {
  context?: string;
}

export function DemoBanner({
  context = 'Synthetic demonstration fixtures shown while database and auth integrations are pending.',
}: DemoBannerProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] px-3.5 py-2 text-xs text-[#5F5F5F]">
      <Tag
        icon={<InfoCircleOutlined />}
        style={{
          backgroundColor: BRAND_COLORS.sunsetYellowSoft,
          color: BRAND_COLORS.sunsetYellowInk,
          borderColor: BRAND_COLORS.sunsetYellow,
          marginInlineEnd: 0,
          fontWeight: 600,
        }}
      >
        Demo Data
      </Tag>
      <span>{context}</span>
    </div>
  );
}
