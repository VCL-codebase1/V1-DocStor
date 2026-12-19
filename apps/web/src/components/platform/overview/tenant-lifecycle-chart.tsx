'use client';

import Link from 'next/link';
import { Card, Empty } from 'antd';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

const LIFECYCLE_COLORS: Record<string, string> = {
  active: UI_COLORS.success,
  provisioning: BRAND_COLORS.sunsetYellow,
  suspended: UI_COLORS.error,
  read_only: UI_COLORS.warning,
  archived: BRAND_COLORS.greyNeutral,
};

interface TenantLifecycleChartProps {
  data: Array<{ status: string; count: number }>;
}

export function TenantLifecycleChart({ data }: TenantLifecycleChartProps) {
  return (
    <Card
      title="Tenant Lifecycle Breakdown"
      className="h-full border-[#E8E4DD]"
      extra={<Link href="/platform/tenants">Manage tenants</Link>}
    >
      {data.length === 0 ? (
        <Empty description="No tenant lifecycle records found." />
      ) : (
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={UI_COLORS.border} />
              <XAxis dataKey="status" tick={{ fill: UI_COLORS.textSecondary, fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fill: UI_COLORS.textSecondary, fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={56}>
                {data.map((entry) => (
                  <Cell
                    key={entry.status}
                    fill={LIFECYCLE_COLORS[entry.status] ?? BRAND_COLORS.brownPrimary}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
