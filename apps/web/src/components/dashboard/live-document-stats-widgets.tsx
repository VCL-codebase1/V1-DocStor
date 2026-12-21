'use client';

import Link from 'next/link';
import { Card, Col, Progress, Row, Tag } from 'antd';
import { CloudOutlined, FileTextOutlined, FolderOpenOutlined } from '@ant-design/icons';
import type { TenantDashboardOverview } from '@v1-docstor/contracts';
import { EmptyState } from '@/components/shared/state-feedback';
import { formatBytesCompact, formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { BRAND_COLORS } from '@/theme/brand-theme';

export function LiveDocumentStatsWidgets({ live }: { live: TenantDashboardOverview }) {
  const quotaNum = Number(live.allocatedQuotaBytes ?? 0);
  const usedNum = Number(live.usedBytes ?? 0);
  const reservedNum = Number(live.reservedBytes ?? 0);
  const storagePct =
    quotaNum > 0 ? Math.min(100, Math.round(((usedNum + reservedNum) / quotaNum) * 100)) : 0;

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} lg={10}>
        <Card
          title={
            <span className="flex items-center gap-2">
              <CloudOutlined style={{ color: BRAND_COLORS.brownPrimary }} />
              Storage &amp; Processing
            </span>
          }
          extra={<Link href="/documents">Open Library &rarr;</Link>}
          className="h-full border-[#E8E4DD]"
        >
          {live.allocatedQuotaBytes !== null ? (
            <div className="mb-4 rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4">
              <div className="flex justify-between text-[13px] font-semibold text-[#29251F]">
                <span>Allocated Quota</span>
                <span>
                  {formatBytesCompact(live.usedBytes)} /{' '}
                  {formatBytesCompact(live.allocatedQuotaBytes)}
                </span>
              </div>
              <Progress
                percent={storagePct}
                strokeColor={BRAND_COLORS.brownPrimary}
                className="mt-2 mb-1"
              />
              <div className="text-[12px] text-[#5F5F5F]">
                Reserved for in-flight uploads: {formatBytesCompact(live.reservedBytes)}
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-[#E8E4DD] p-3">
              <div className="flex items-center gap-1.5 text-[12px] text-[#5F5F5F]">
                <FileTextOutlined /> Authorised Documents
              </div>
              <div className="mt-1 text-[22px] font-bold text-[#29251F]">{live.totalDocuments}</div>
            </div>
            <div className="rounded-lg border border-[#E8E4DD] p-3">
              <div className="flex items-center gap-1.5 text-[12px] text-[#5F5F5F]">
                <FolderOpenOutlined /> Active Libraries
              </div>
              <div className="mt-1 text-[22px] font-bold text-[#29251F]">{live.totalLibraries}</div>
            </div>
          </div>

          {live.filesAwaitingProcessing > 0 || live.quarantinedOrFailedFiles > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              <Tag color="processing">{live.filesAwaitingProcessing} awaiting processing</Tag>
              <Tag color="warning">{live.quarantinedOrFailedFiles} quarantined / failed</Tag>
            </div>
          ) : null}
        </Card>
      </Col>

      <Col xs={24} lg={14}>
        <Card title="Documents by Company &amp; Category" className="h-full border-[#E8E4DD]">
          {live.documentsByCompany.length === 0 && live.documentsByCategory.length === 0 ? (
            <EmptyState
              title="No documents registered yet"
              description="Authoritative breakdowns will appear here once authorised documents are registered."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#5F5F5F]">
                  By Company
                </div>
                <div className="space-y-2">
                  {live.documentsByCompany.map((item) => (
                    <div
                      key={item.companyId ?? 'tenant'}
                      className="flex items-center justify-between text-[13px]"
                    >
                      <span className="truncate text-[#29251F]">{item.companyName}</span>
                      <Tag>{item.count}</Tag>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#5F5F5F]">
                  By Category
                </div>
                <div className="space-y-2">
                  {live.documentsByCategory.map((item) => (
                    <div
                      key={item.categoryId}
                      className="flex items-center justify-between text-[13px]"
                    >
                      <span className="truncate text-[#29251F]">
                        {item.categoryCode} — {item.categoryName}
                      </span>
                      <Tag>{item.count}</Tag>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {live.recentDocumentActivity.length > 0 ? (
            <div className="mt-4 border-t border-[#E8E4DD] pt-3">
              <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-[#5F5F5F]">
                Recent Document Events
              </div>
              <div className="divide-y divide-[#E8E4DD]">
                {live.recentDocumentActivity.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between py-1.5 text-[12.5px]"
                  >
                    <span className="truncate text-[#29251F]">
                      {ev.eventType} · {ev.actorDisplayName ?? 'System'}
                    </span>
                    <span className="text-[11.5px] text-[#5F5F5F]">
                      {formatDateShort(ev.occurredAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      </Col>
    </Row>
  );
}
