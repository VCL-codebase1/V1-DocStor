'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button, Card, Input, Select, Space, Statistic, Table, Tabs, Tag } from 'antd';
import { CalendarOutlined, CheckOutlined, WarningOutlined } from '@ant-design/icons';
import type {
  DocumentLifecycleStatus,
  ReviewExpiryListItem,
  ReviewExpiryTab,
} from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleStatusBadge } from '@/components/documents/shared/document-badges';
import { useDocLookupCompanies, useDocLookupMembers } from '@/hooks/documents/use-document-lookups';
import { useReviewExpiryList, useReviewExpiryMutations } from '@/hooks/documents/use-review-expiry';
import { CompleteReviewModal } from './complete-review-modal';
import { EscalateReviewModal } from './escalate-review-modal';
import { ExpiryStatusTag, ReviewStatusTag } from './review-expiry-badges';
import { ReviewScheduleModal } from './review-schedule-modal';

export function ReviewExpiryView() {
  const [tab, setTab] = useState<ReviewExpiryTab>('all');
  const [companyId, setCompanyId] = useState<string | undefined>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [scheduleTarget, setScheduleTarget] = useState<ReviewExpiryListItem | null>(null);
  const [completeTarget, setCompleteTarget] = useState<ReviewExpiryListItem | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<ReviewExpiryListItem | null>(null);

  const listQ = useReviewExpiryList({
    tab,
    companyId,
    search: search.trim() || undefined,
    page,
    pageSize: 20,
    windowDays: 30,
  });
  const companiesQ = useDocLookupCompanies();
  const membersQ = useDocLookupMembers();
  const muts = useReviewExpiryMutations();

  const data = listQ.data;
  const members = membersQ.data?.items ?? [];

  return (
    <div className="space-y-4 pb-10">
      <PageHeader
        title="Review & Expiry"
        description={
          data
            ? `Periodic review schedules and expiry tracking (${data.timezone} · today ${data.todayLocalDate}).`
            : 'Periodic document review schedules, overdue alerts and expiry tracking.'
        }
        refresh={[listQ]}
      />

      {listQ.isError ? (
        <ErrorState onRetry={() => void listQ.refetch()} />
      ) : !data ? (
        <LoadingState rows={6} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Card size="small">
              <Statistic
                title="Overdue reviews"
                value={data.summary.overdueReviews}
                styles={{
                  content: { color: data.summary.overdueReviews > 0 ? '#CF1322' : undefined },
                }}
              />
            </Card>
            <Card size="small">
              <Statistic title="Due in 30 days" value={data.summary.upcomingReviews} />
            </Card>
            <Card size="small">
              <Statistic title="Expiring in 30 days" value={data.summary.expiringSoon} />
            </Card>
            <Card size="small">
              <Statistic
                title="Expired"
                value={data.summary.expiredDocuments}
                styles={{
                  content: { color: data.summary.expiredDocuments > 0 ? '#CF1322' : undefined },
                }}
              />
            </Card>
            <Card size="small">
              <Statistic title="Assigned to me" value={data.summary.assignedToMe} />
            </Card>
          </div>

          <Card>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <Input.Search
                allowClear
                placeholder="Search title or reference"
                className="w-full sm:w-72"
                onSearch={(v) => {
                  setSearch(v);
                  setPage(1);
                }}
              />
              <Space wrap>
                <Select
                  allowClear
                  className="w-52"
                  placeholder="All companies"
                  value={companyId}
                  onChange={(v) => {
                    setCompanyId(v);
                    setPage(1);
                  }}
                  options={(companiesQ.data?.items ?? []).map((c) => ({
                    value: c.id,
                    label: c.displayName,
                  }))}
                />
                <Tag>Window: {data.windowDays} days</Tag>
              </Space>
            </div>

            <Tabs
              activeKey={tab}
              onChange={(key) => {
                setTab(key as ReviewExpiryTab);
                setPage(1);
              }}
              items={[
                { key: 'all', label: 'All scheduled' },
                { key: 'overdue_reviews', label: `Overdue (${data.summary.overdueReviews})` },
                { key: 'upcoming_reviews', label: `Upcoming (${data.summary.upcomingReviews})` },
                { key: 'expiring_soon', label: `Expiring soon (${data.summary.expiringSoon})` },
                { key: 'expired', label: `Expired (${data.summary.expiredDocuments})` },
                { key: 'assigned_to_me', label: `Assigned to me (${data.summary.assignedToMe})` },
              ]}
            />

            <Table<ReviewExpiryListItem>
              size="small"
              rowKey="documentId"
              loading={listQ.isFetching}
              dataSource={data.items}
              scroll={{ x: 1000 }}
              locale={{ emptyText: 'No documents match this review or expiry filter.' }}
              pagination={{
                current: data.page,
                pageSize: data.pageSize,
                total: data.total,
                onChange: setPage,
              }}
              columns={[
                {
                  title: 'Document',
                  render: (_, row) => (
                    <Link href={`/documents/${row.documentId}?tab=review`}>
                      <strong>{row.title}</strong>
                      <br />
                      <span className="font-mono text-xs text-[#5F5F5F]">{row.reference}</span>
                    </Link>
                  ),
                },
                {
                  title: 'Lifecycle',
                  render: (_, row) => (
                    <LifecycleStatusBadge status={row.lifecycleStatus as DocumentLifecycleStatus} />
                  ),
                },
                {
                  title: 'Review Status',
                  render: (_, row) => (
                    <div>
                      <ReviewStatusTag status={row.reviewStatus} daysUntil={row.daysUntilReview} />
                      <div className="text-xs text-[#5F5F5F]">{row.reviewLocalDate ?? '—'}</div>
                    </div>
                  ),
                },
                {
                  title: 'Expiry Status',
                  render: (_, row) => (
                    <div>
                      <ExpiryStatusTag status={row.expiryStatus} daysUntil={row.daysUntilExpiry} />
                      <div className="text-xs text-[#5F5F5F]">{row.expiryLocalDate ?? '—'}</div>
                    </div>
                  ),
                },
                {
                  title: 'Reviewer',
                  render: (_, row) => row.reviewerDisplayName ?? row.ownerDisplayName,
                },
                {
                  title: 'Actions',
                  render: (_, row) => (
                    <Space size="small">
                      {row.canManage ? (
                        <Button
                          size="small"
                          icon={<CalendarOutlined />}
                          onClick={() => setScheduleTarget(row)}
                        >
                          Schedule
                        </Button>
                      ) : null}
                      {row.canCompleteReview ? (
                        <Button
                          size="small"
                          type="primary"
                          ghost
                          icon={<CheckOutlined />}
                          onClick={() => setCompleteTarget(row)}
                        >
                          Review
                        </Button>
                      ) : null}
                      {row.canEscalate ? (
                        <Button
                          size="small"
                          danger
                          icon={<WarningOutlined />}
                          onClick={() => setEscalateTarget(row)}
                        >
                          Escalate
                        </Button>
                      ) : null}
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </>
      )}

      <ReviewScheduleModal
        open={Boolean(scheduleTarget)}
        target={scheduleTarget}
        members={members}
        submitting={muts.updateSchedule.isPending}
        onCancel={() => setScheduleTarget(null)}
        onSubmit={async (payload) => {
          if (!scheduleTarget) return;
          await muts.updateSchedule.mutateAsync({ docId: scheduleTarget.documentId, payload });
          setScheduleTarget(null);
        }}
      />
      <CompleteReviewModal
        open={Boolean(completeTarget)}
        documentRef={completeTarget?.reference ?? ''}
        defaultCycleDays={completeTarget?.reviewCycleDays ?? data?.defaultReviewCycleDays ?? 365}
        submitting={muts.completeReview.isPending}
        onCancel={() => setCompleteTarget(null)}
        onSubmit={async (payload) => {
          if (!completeTarget) return;
          await muts.completeReview.mutateAsync({ docId: completeTarget.documentId, payload });
          setCompleteTarget(null);
        }}
      />
      <EscalateReviewModal
        open={Boolean(escalateTarget)}
        documentRef={escalateTarget?.reference ?? ''}
        defaultTargetId={escalateTarget?.escalationMembershipId ?? null}
        members={members}
        submitting={muts.escalateReview.isPending}
        onCancel={() => setEscalateTarget(null)}
        onSubmit={async (payload) => {
          if (!escalateTarget) return;
          await muts.escalateReview.mutateAsync({ docId: escalateTarget.documentId, payload });
          setEscalateTarget(null);
        }}
      />
    </div>
  );
}
