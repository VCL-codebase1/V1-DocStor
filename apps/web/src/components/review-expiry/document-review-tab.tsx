'use client';

import { useState } from 'react';
import { Alert, Button, Descriptions, Space, Table, Tag } from 'antd';
import { CalendarOutlined, CheckOutlined, WarningOutlined } from '@ant-design/icons';
import type { DocumentReviewLogItem } from '@v1-docstor/contracts';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useDocLookupMembers } from '@/hooks/documents/use-document-lookups';
import { useDocumentReview, useReviewExpiryMutations } from '@/hooks/documents/use-review-expiry';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { CompleteReviewModal } from './complete-review-modal';
import { EscalateReviewModal } from './escalate-review-modal';
import {
  ExpiryStatusTag,
  formatReviewLogAction,
  formatReviewOutcome,
  ReviewStatusTag,
} from './review-expiry-badges';
import { ReviewScheduleModal } from './review-schedule-modal';

export function DocumentReviewTab({ documentId }: { documentId: string }) {
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);
  const reviewQ = useDocumentReview(documentId);
  const membersQ = useDocLookupMembers();
  const muts = useReviewExpiryMutations(documentId);

  if (reviewQ.isLoading) return <LoadingState rows={5} />;
  if (reviewQ.isError || !reviewQ.data) {
    return <ErrorState onRetry={() => void reviewQ.refetch()} />;
  }

  const detail = reviewQ.data;
  const members = membersQ.data?.items ?? [];

  return (
    <div className="space-y-4">
      {detail.reviewStatus === 'overdue' ? (
        <Alert
          type="warning"
          showIcon
          title="Periodic review is overdue"
          description="An overdue review does not change the document's effective status. Complete a review or reschedule to clear reminders."
        />
      ) : null}
      {detail.expiryStatus === 'expired' ? (
        <Alert
          type="error"
          showIcon
          title="Document has expired"
          description="Expiry is tracked independently from periodic reviews. Extend or clear the expiry date if the document is renewed."
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ReviewStatusTag status={detail.reviewStatus} daysUntil={detail.daysUntilReview} />
          <ExpiryStatusTag status={detail.expiryStatus} daysUntil={detail.daysUntilExpiry} />
          <Tag>Timezone: {detail.timezone}</Tag>
        </div>
        <Space wrap>
          {detail.canManage ? (
            <Button icon={<CalendarOutlined />} onClick={() => setScheduleOpen(true)}>
              Edit schedule
            </Button>
          ) : null}
          {detail.canCompleteReview ? (
            <Button type="primary" icon={<CheckOutlined />} onClick={() => setCompleteOpen(true)}>
              Complete review
            </Button>
          ) : null}
          {detail.canEscalate ? (
            <Button danger icon={<WarningOutlined />} onClick={() => setEscalateOpen(true)}>
              Escalate
            </Button>
          ) : null}
        </Space>
      </div>

      <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
        <Descriptions.Item label="Next Review Date">
          {detail.reviewLocalDate ?? 'Not scheduled'}
        </Descriptions.Item>
        <Descriptions.Item label="Expiry Date">
          {detail.expiryLocalDate ?? 'No expiry'}
        </Descriptions.Item>
        <Descriptions.Item label="Assigned Reviewer">
          {detail.reviewerDisplayName ?? 'Document owner (default)'}
        </Descriptions.Item>
        <Descriptions.Item label="Escalation Contact">
          {detail.escalationDisplayName ?? 'Owner / executive oversight'}
        </Descriptions.Item>
        <Descriptions.Item label="Review Cycle">
          {detail.reviewCycleDays ?? detail.defaultReviewCycleDays} days
          {detail.reviewCycleDays ? '' : ' (workspace default)'}
        </Descriptions.Item>
        <Descriptions.Item label="Reminders">
          {detail.remindersEnabled ? `${detail.reminderDaysBefore.join(', ')}d before` : 'Paused'}
        </Descriptions.Item>
        <Descriptions.Item label="Escalation Grace">
          {detail.escalationGraceDays} days after overdue
        </Descriptions.Item>
        <Descriptions.Item label="Last Review">
          {detail.lastReviewedAt
            ? `${formatDateShort(detail.lastReviewedAt)} (${formatReviewOutcome(detail.lastReviewOutcome)})`
            : 'Not yet reviewed'}
        </Descriptions.Item>
        {detail.lastReviewNotes ? (
          <Descriptions.Item label="Last Review Notes" span={2}>
            {detail.lastReviewNotes}
          </Descriptions.Item>
        ) : null}
      </Descriptions>

      <div>
        <h3 className="mb-2 text-sm font-semibold text-[#29251F]">Review & Expiry History</h3>
        <Table<DocumentReviewLogItem>
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={detail.logs}
          scroll={{ x: 640 }}
          locale={{ emptyText: 'No review or expiry events recorded yet.' }}
          columns={[
            {
              title: 'Event',
              render: (_, row) => formatReviewLogAction(row.action),
            },
            {
              title: 'Outcome',
              render: (_, row) => formatReviewOutcome(row.outcome),
            },
            {
              title: 'Actor',
              render: (_, row) => row.actorDisplayName ?? 'System',
            },
            {
              title: 'Notes',
              dataIndex: 'notes',
              render: (v: string | null) => v || '—',
            },
            {
              title: 'Date',
              render: (_, row) => formatDateShort(row.createdAt),
            },
          ]}
        />
      </div>

      <ReviewScheduleModal
        open={scheduleOpen}
        target={detail}
        members={members}
        submitting={muts.updateSchedule.isPending}
        onCancel={() => setScheduleOpen(false)}
        onSubmit={async (payload) => {
          await muts.updateSchedule.mutateAsync({ docId: documentId, payload });
          setScheduleOpen(false);
        }}
      />
      <CompleteReviewModal
        open={completeOpen}
        documentRef={detail.reference}
        defaultCycleDays={detail.reviewCycleDays ?? detail.defaultReviewCycleDays}
        submitting={muts.completeReview.isPending}
        onCancel={() => setCompleteOpen(false)}
        onSubmit={async (payload) => {
          await muts.completeReview.mutateAsync({ docId: documentId, payload });
          setCompleteOpen(false);
        }}
      />
      <EscalateReviewModal
        open={escalateOpen}
        documentRef={detail.reference}
        defaultTargetId={detail.escalationMembershipId}
        members={members}
        submitting={muts.escalateReview.isPending}
        onCancel={() => setEscalateOpen(false)}
        onSubmit={async (payload) => {
          await muts.escalateReview.mutateAsync({ docId: documentId, payload });
          setEscalateOpen(false);
        }}
      />
    </div>
  );
}
