'use client';

import Link from 'next/link';
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  RightOutlined,
  RocketOutlined,
} from '@ant-design/icons';
import { Card, Progress, Tag } from 'antd';
import type { TenantOnboardingChecklist } from '@v1-docstor/contracts';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface TenantOnboardingChecklistProps {
  checklist: TenantOnboardingChecklist | null;
}

export function TenantOnboardingChecklist({ checklist }: TenantOnboardingChecklistProps) {
  if (!checklist) {
    return null;
  }

  return (
    <Card
      title={
        <div className="flex items-center gap-2">
          <RocketOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
          <span>Tenant onboarding checklist</span>
        </div>
      }
      extra={
        <Tag color={checklist.percentComplete === 100 ? 'success' : 'gold'}>
          {checklist.completedCount} / {checklist.totalActionableCount} completed
        </Tag>
      }
      className="border-[#E8E4DD]"
    >
      <Progress
        percent={checklist.percentComplete}
        strokeColor={BRAND_COLORS.brownPrimary}
        className="mb-4"
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {checklist.milestones.map((m) => {
          const isCompleted = m.status === 'completed';
          const isUpcoming = m.status === 'upcoming';
          const content = (
            <div
              className={`flex h-full flex-col justify-between rounded-xl border p-3.5 transition-colors ${
                isCompleted
                  ? 'border-[#BBF7D0] bg-[#F0FDF4]'
                  : isUpcoming
                    ? 'border-[#E8E4DD] bg-[#F8F7F4]'
                    : 'border-[#E8E4DD] bg-[#FCF9F2] hover:border-[#764E01]'
              }`}
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  {isCompleted ? (
                    <CheckCircleFilled style={{ color: '#15803D', fontSize: 16 }} />
                  ) : (
                    <ClockCircleOutlined
                      style={{
                        color: isUpcoming ? '#8C857A' : BRAND_COLORS.brownPrimary,
                        fontSize: 16,
                      }}
                    />
                  )}
                  <Tag
                    color={isCompleted ? 'success' : isUpcoming ? 'default' : 'warning'}
                    style={{ marginInlineEnd: 0 }}
                  >
                    {isCompleted ? 'Done' : isUpcoming ? 'Upcoming' : 'Pending'}
                  </Tag>
                </div>
                <div className="text-[13.5px] font-semibold text-[#29251F]">{m.title}</div>
                <div className="mt-1 text-[12px] text-[#5F5F5F]">{m.description}</div>
              </div>
              {m.href && !isUpcoming ? (
                <div className="mt-2.5 flex items-center gap-1 text-[12px] font-semibold text-[#764E01]">
                  <span>{isCompleted ? 'Review' : 'Configure'}</span>
                  <RightOutlined style={{ fontSize: 10 }} />
                </div>
              ) : null}
            </div>
          );

          return m.href && !isUpcoming ? (
            <Link key={m.key} href={m.href} className="block h-full no-underline">
              {content}
            </Link>
          ) : (
            <div key={m.key} className="h-full">
              {content}
            </div>
          );
        })}
      </div>
    </Card>
  );
}
