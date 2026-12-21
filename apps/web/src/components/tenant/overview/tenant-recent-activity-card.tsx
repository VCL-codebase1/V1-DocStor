'use client';

import Link from 'next/link';
import { Button, Card, Tag, Typography } from 'antd';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface TenantRecentActivityCardProps {
  events: TenantAuditEventItem[];
  canReadAudit: boolean;
}

export function TenantRecentActivityCard({ events, canReadAudit }: TenantRecentActivityCardProps) {
  return (
    <Card
      title="Recent administrative activity"
      style={{ borderColor: UI_COLORS.border }}
      extra={
        canReadAudit ? (
          <Link href="/administration/audit">
            <Button type="link" size="small">
              View full audit log
            </Button>
          </Link>
        ) : null
      }
    >
      {events.length === 0 ? (
        <Typography.Text type="secondary">
          No administrative events recorded yet in your authorised scope.
        </Typography.Text>
      ) : (
        <div className="divide-y" style={{ borderColor: UI_COLORS.border }}>
          {events.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-[12px] font-semibold">{ev.eventType}</code>
                  <Tag
                    color={
                      ev.outcome === 'success'
                        ? 'success'
                        : ev.outcome === 'denied'
                          ? 'warning'
                          : 'error'
                    }
                  >
                    {ev.outcome}
                  </Tag>
                </div>
                <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                  {ev.actorDisplayName ?? 'System'} · {ev.targetEntityType}
                </div>
              </div>
              <span className="shrink-0 text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                {formatDateShort(ev.occurredAt)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
