import type { NotificationEventType } from '@v1-docstor/contracts';
import { sql, type DatabaseClient } from '@v1-docstor/database';

const COPY: Record<
  NotificationEventType,
  { title: string; body: (ref: string, title: string, sensitive: boolean) => string }
> = {
  'approval.assigned': {
    title: 'Approval task assigned',
    body: (ref, title, s) =>
      s
        ? `Document ${ref} is awaiting your review or approval.`
        : `${ref} — "${title}" has been assigned to you for review or approval.`,
  },
  'approval.forwarded': {
    title: 'Approval forwarded to you',
    body: (ref, title, s) =>
      s
        ? `Document ${ref} was forwarded to you for decision.`
        : `${ref} — "${title}" was forwarded to you for a higher-level decision.`,
  },
  'approval.reassigned': {
    title: 'Approval task reassigned',
    body: (ref, title, s) =>
      s
        ? `Document ${ref} has been reassigned to you.`
        : `${ref} — "${title}" has been reassigned to you for action.`,
  },
  'approval.recommended': {
    title: 'Document recommended for approval',
    body: (ref, title, s) =>
      s
        ? `Document ${ref} received a recommendation and is ready for your decision.`
        : `${ref} — "${title}" was recommended and awaits your approval.`,
  },
  'approval.returned': {
    title: 'Changes requested',
    body: (ref, title, s) =>
      s
        ? `Changes were requested on document ${ref}.`
        : `Changes were requested on ${ref} — "${title}". Open it to revise and resubmit.`,
  },
  'approval.rejected': {
    title: 'Submission rejected',
    body: (ref, title, s) =>
      s
        ? `Submission for document ${ref} was rejected.`
        : `Your submission for ${ref} — "${title}" was rejected. Open it to review the reason.`,
  },
  'approval.approved': {
    title: 'Document approved',
    body: (ref, title, s) =>
      s
        ? `Document ${ref} was approved and is scheduled for publication.`
        : `${ref} — "${title}" was approved and scheduled for publication.`,
  },
  'approval.published': {
    title: 'Document published',
    body: (ref, title, s) =>
      s
        ? `Document ${ref} is now effective.`
        : `${ref} — "${title}" is now effective in the document library.`,
  },
  'approval.withdrawn': {
    title: 'Approval withdrawn',
    body: (ref, title, s) =>
      s
        ? `The approval request for document ${ref} was withdrawn.`
        : `The approval request for ${ref} — "${title}" was withdrawn.`,
  },
};

export async function enqueueApprovalNotification(
  db: DatabaseClient,
  params: {
    tenantId: string;
    recipientMembershipId: string | null | undefined;
    actorMembershipId?: string | null;
    eventType: NotificationEventType;
    documentId: string;
    approvalRequestId: string;
    dedupeKey: string;
  },
): Promise<string | null> {
  if (!params.recipientMembershipId) return null;
  if (params.actorMembershipId && params.recipientMembershipId === params.actorMembershipId) {
    return null;
  }

  const docRes = await db.execute(sql`
    SELECT d.reference, d.title, cls.security_rank
    FROM app.documents d
    INNER JOIN app.document_classifications cls
      ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
    WHERE d.tenant_id = ${params.tenantId}::uuid
      AND d.id = ${params.documentId}::uuid
    LIMIT 1
  `);
  const doc = docRes.rows[0] as
    { reference: string; title: string; security_rank: number } | undefined;
  if (!doc) return null;

  const isSensitive = Number(doc.security_rank) >= 4;
  const spec = COPY[params.eventType];
  const body = spec.body(doc.reference, doc.title, isSensitive);
  const actionUrl = `/documents/${params.documentId}?tab=approval`;

  const inserted = await db.execute(sql`
    INSERT INTO app.notifications (
      tenant_id, recipient_membership_id, event_type, title, body,
      action_url, document_id, approval_request_id, is_sensitive, dedupe_key
    )
    VALUES (
      ${params.tenantId}::uuid,
      ${params.recipientMembershipId}::uuid,
      ${params.eventType}::text,
      ${spec.title}::text,
      ${body}::text,
      ${actionUrl}::text,
      ${params.documentId}::uuid,
      ${params.approvalRequestId}::uuid,
      ${isSensitive}::boolean,
      ${params.dedupeKey}::text
    )
    ON CONFLICT (tenant_id, recipient_membership_id, dedupe_key) DO NOTHING
    RETURNING id
  `);
  const id = (inserted.rows[0] as { id?: string } | undefined)?.id ?? null;
  if (!id) return null;

  await db.execute(sql`
    INSERT INTO app.document_processing_jobs (
      tenant_id, job_type, idempotency_key, payload, run_after
    )
    VALUES (
      ${params.tenantId}::uuid,
      'deliver_notification',
      ${'notify-' + id}::text,
      ${JSON.stringify({ notificationId: id })}::jsonb,
      now()
    )
    ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
  `);

  return id;
}
