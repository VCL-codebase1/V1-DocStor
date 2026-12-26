import { sql, type DatabaseClient } from '@v1-docstor/database';
import { enqueueDocumentNotification } from '../../notifications/notification-dispatch.js';
import {
  daysBetweenLocalDates,
  matchesReminderOffset,
  toLocalDateString,
} from './timezone-dates.js';

export const DEFAULT_REMINDER_DAYS = [30, 14, 7, 1] as const;

export type ReminderDispatchKind =
  'review_upcoming' | 'review_overdue' | 'review_escalation' | 'expiry_upcoming' | 'expiry_expired';

export async function cancelStaleReminders(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
  reason: 'rescheduled' | 'version_superseded' | 'archived' | 'reminders_disabled',
  options?: { bumpGeneration?: boolean; kinds?: ReminderDispatchKind[] },
): Promise<number> {
  if (options?.bumpGeneration !== false) {
    await db.execute(sql`
      UPDATE app.document_review_schedules
      SET schedule_generation = schedule_generation + 1,
          updated_at = now()
      WHERE tenant_id = ${tenantId}::uuid
        AND document_id = ${documentId}::uuid
    `);
  }

  const kindsJson = options?.kinds?.length ? JSON.stringify(options.kinds) : null;
  const cancelledRes = await db.execute(sql`
    UPDATE app.document_reminder_dispatches
    SET status = 'cancelled',
        cancel_reason = ${reason}::text,
        cancelled_at = now()
    WHERE tenant_id = ${tenantId}::uuid
      AND document_id = ${documentId}::uuid
      AND status = 'sent'
      AND (
        ${kindsJson}::jsonb IS NULL
        OR kind IN (SELECT jsonb_array_elements_text(${kindsJson}::jsonb))
      )
    RETURNING notification_id
  `);

  const notificationIds = (
    cancelledRes.rows as unknown as Array<{ notification_id: string | null }>
  )
    .map((r) => r.notification_id)
    .filter((id): id is string => typeof id === 'string' && id.length > 0);

  if (notificationIds.length > 0) {
    await db.execute(sql`
      DELETE FROM app.document_processing_jobs
      WHERE tenant_id = ${tenantId}::uuid
        AND job_type = 'deliver_notification'
        AND status = 'pending'
        AND payload->>'notificationId' IN (
          SELECT jsonb_array_elements_text(${JSON.stringify(notificationIds)}::jsonb)
        )
    `);
  }

  return cancelledRes.rows.length;
}

interface SweepDocRow {
  id: string;
  reference: string;
  title: string;
  lifecycle_status: string;
  effective_version_id: string | null;
  owner_membership_id: string;
  review_date: Date | string | null;
  expiry_date: Date | string | null;
  reviewer_membership_id: string | null;
  escalation_membership_id: string | null;
  reminder_days_before: number[] | null;
  escalation_grace_days: number | null;
  reminders_enabled: boolean | null;
  schedule_generation: number | null;
}

const ZERO_UUID = '00000000-0000-0000-0000-000000000000';

async function recordAndNotify(
  db: DatabaseClient,
  params: {
    tenantId: string;
    documentId: string;
    versionId: string | null;
    generation: number;
    kind: ReminderDispatchKind;
    offsetDays: number;
    targetDate: string;
    recipientMembershipId: string;
    eventType:
      | 'review.reminder'
      | 'review.overdue'
      | 'review.escalated'
      | 'expiry.reminder'
      | 'expiry.expired';
  },
): Promise<boolean> {
  const versionKey = params.versionId ?? ZERO_UUID;
  const existing = await db.execute(sql`
    SELECT 1
    FROM app.document_reminder_dispatches
    WHERE tenant_id = ${params.tenantId}::uuid
      AND document_id = ${params.documentId}::uuid
      AND COALESCE(version_id, ${ZERO_UUID}::uuid) = ${versionKey}::uuid
      AND schedule_generation = ${params.generation}::integer
      AND kind = ${params.kind}::text
      AND offset_days = ${params.offsetDays}::integer
      AND target_date = ${params.targetDate}::date
      AND recipient_membership_id = ${params.recipientMembershipId}::uuid
      AND status = 'sent'
    LIMIT 1
  `);
  if (existing.rows.length > 0) return false;

  const dedupeKey = `rev:${params.documentId}:v:${versionKey}:g:${params.generation}:${params.kind}:o:${params.offsetDays}:d:${params.targetDate}`;
  const notificationId = await enqueueDocumentNotification(db, {
    tenantId: params.tenantId,
    recipientMembershipId: params.recipientMembershipId,
    eventType: params.eventType,
    documentId: params.documentId,
    actionUrl: `/documents/${params.documentId}?tab=review`,
    dedupeKey,
  });

  await db.execute(sql`
    INSERT INTO app.document_reminder_dispatches (
      tenant_id, document_id, version_id, schedule_generation,
      kind, offset_days, target_date, recipient_membership_id,
      status, notification_id
    )
    VALUES (
      ${params.tenantId}::uuid,
      ${params.documentId}::uuid,
      ${params.versionId}::uuid,
      ${params.generation}::integer,
      ${params.kind}::text,
      ${params.offsetDays}::integer,
      ${params.targetDate}::date,
      ${params.recipientMembershipId}::uuid,
      'sent',
      ${notificationId}::uuid
    )
    ON CONFLICT DO NOTHING
  `);
  return true;
}

export async function runReviewExpirySweepForTenant(
  db: DatabaseClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<{ expiredCount: number; notificationsSent: number }> {
  const tenantRes = await db.execute(sql`
    SELECT timezone FROM app.tenants WHERE id = ${tenantId}::uuid LIMIT 1
  `);
  const timezone =
    (tenantRes.rows[0] as { timezone?: string } | undefined)?.timezone?.trim() || 'UTC';
  const todayLocal = toLocalDateString(now, timezone);

  const docsRes = await db.execute(sql`
    SELECT d.id, d.reference, d.title, d.lifecycle_status, d.effective_version_id,
           d.owner_membership_id, d.review_date, d.expiry_date,
           s.reviewer_membership_id, s.escalation_membership_id,
           s.reminder_days_before, s.escalation_grace_days,
           s.reminders_enabled, s.schedule_generation
    FROM app.documents d
    LEFT JOIN app.document_review_schedules s
      ON s.tenant_id = d.tenant_id AND s.document_id = d.id
    WHERE d.tenant_id = ${tenantId}::uuid
      AND d.lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded')
      AND (d.review_date IS NOT NULL OR d.expiry_date IS NOT NULL)
  `);
  const docs = docsRes.rows as unknown as SweepDocRow[];

  let oversightFallback: string | null | undefined;
  const getOversightMember = async (): Promise<string | null> => {
    if (oversightFallback !== undefined) return oversightFallback;
    const res = await db.execute(sql`
      SELECT a.membership_id
      FROM app.approval_authorities a
      JOIN app.tenant_memberships tm
        ON tm.tenant_id = a.tenant_id AND tm.id = a.membership_id AND tm.status = 'active'
      WHERE a.tenant_id = ${tenantId}::uuid AND a.active AND a.oversight
      LIMIT 1
    `);
    oversightFallback =
      (res.rows[0] as { membership_id?: string } | undefined)?.membership_id ?? null;
    return oversightFallback;
  };

  let expiredCount = 0;
  let notificationsSent = 0;

  for (const doc of docs) {
    const generation = Number(doc.schedule_generation ?? 1);
    const remindersEnabled = doc.reminders_enabled ?? true;
    const reminderDays = doc.reminder_days_before?.length
      ? doc.reminder_days_before
      : [...DEFAULT_REMINDER_DAYS];
    const graceDays = Number(doc.escalation_grace_days ?? 7);
    const primaryReviewRecipients = Array.from(
      new Set(
        [doc.reviewer_membership_id ?? doc.owner_membership_id, doc.owner_membership_id].filter(
          (id): id is string => Boolean(id),
        ),
      ),
    );

    // 1. Expiry tracking (tracked independently from overdue reviews)
    if (doc.expiry_date) {
      const expiryLocal = toLocalDateString(doc.expiry_date, timezone);
      const daysUntilExpiry = daysBetweenLocalDates(todayLocal, expiryLocal);

      if (daysUntilExpiry < 0 && ['effective', 'approved'].includes(doc.lifecycle_status)) {
        const updated = await db.execute(sql`
          UPDATE app.documents
          SET lifecycle_status = 'expired',
              version = version + 1,
              updated_at = now()
          WHERE tenant_id = ${tenantId}::uuid
            AND id = ${doc.id}::uuid
            AND lifecycle_status IN ('effective', 'approved')
          RETURNING id
        `);
        if (updated.rows.length > 0) {
          expiredCount += 1;
          await db.execute(sql`
            INSERT INTO app.document_review_logs (
              tenant_id, document_id, version_id, action, notes
            )
            VALUES (
              ${tenantId}::uuid,
              ${doc.id}::uuid,
              ${doc.effective_version_id}::uuid,
              'expired_marked',
              ${`Document reached expiry date (${expiryLocal}, ${timezone}).`}::text
            )
          `);
          await db.execute(sql`
            INSERT INTO audit.events (
              tenant_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, metadata
            )
            VALUES (
              ${tenantId}::uuid,
              'system',
              'document.expired',
              'document',
              ${doc.id}::uuid,
              'success',
              ${JSON.stringify({ expiry_local_date: expiryLocal, timezone })}::jsonb
            )
          `);
        }
        for (const recipientId of primaryReviewRecipients) {
          const sent = await recordAndNotify(db, {
            tenantId,
            documentId: doc.id,
            versionId: doc.effective_version_id,
            generation,
            kind: 'expiry_expired',
            offsetDays: 0,
            targetDate: expiryLocal,
            recipientMembershipId: recipientId,
            eventType: 'expiry.expired',
          });
          if (sent) notificationsSent += 1;
        }
      } else if (
        remindersEnabled &&
        doc.lifecycle_status !== 'expired' &&
        matchesReminderOffset(daysUntilExpiry, reminderDays)
      ) {
        for (const recipientId of primaryReviewRecipients) {
          const sent = await recordAndNotify(db, {
            tenantId,
            documentId: doc.id,
            versionId: doc.effective_version_id,
            generation,
            kind: 'expiry_upcoming',
            offsetDays: daysUntilExpiry,
            targetDate: expiryLocal,
            recipientMembershipId: recipientId,
            eventType: 'expiry.reminder',
          });
          if (sent) notificationsSent += 1;
        }
      }
    }

    // 2. Periodic review reminders & overdue escalations (never alters effective lifecycle_status)
    if (doc.review_date && doc.lifecycle_status !== 'expired') {
      const reviewLocal = toLocalDateString(doc.review_date, timezone);
      const daysUntilReview = daysBetweenLocalDates(todayLocal, reviewLocal);

      if (remindersEnabled && matchesReminderOffset(daysUntilReview, reminderDays)) {
        for (const recipientId of primaryReviewRecipients) {
          const sent = await recordAndNotify(db, {
            tenantId,
            documentId: doc.id,
            versionId: doc.effective_version_id,
            generation,
            kind: 'review_upcoming',
            offsetDays: daysUntilReview,
            targetDate: reviewLocal,
            recipientMembershipId: recipientId,
            eventType: 'review.reminder',
          });
          if (sent) notificationsSent += 1;
        }
      } else if (daysUntilReview < 0 && remindersEnabled) {
        for (const recipientId of primaryReviewRecipients) {
          const sent = await recordAndNotify(db, {
            tenantId,
            documentId: doc.id,
            versionId: doc.effective_version_id,
            generation,
            kind: 'review_overdue',
            offsetDays: 0,
            targetDate: reviewLocal,
            recipientMembershipId: recipientId,
            eventType: 'review.overdue',
          });
          if (sent) notificationsSent += 1;
        }

        const overdueDays = Math.abs(daysUntilReview);
        if (overdueDays >= graceDays) {
          const targetId =
            doc.escalation_membership_id ??
            (doc.reviewer_membership_id && doc.reviewer_membership_id !== doc.owner_membership_id
              ? doc.owner_membership_id
              : await getOversightMember());
          if (targetId) {
            const sent = await recordAndNotify(db, {
              tenantId,
              documentId: doc.id,
              versionId: doc.effective_version_id,
              generation,
              kind: 'review_escalation',
              offsetDays: graceDays,
              targetDate: reviewLocal,
              recipientMembershipId: targetId,
              eventType: 'review.escalated',
            });
            if (sent) {
              notificationsSent += 1;
              await db.execute(sql`
                UPDATE app.document_review_schedules
                SET last_escalated_at = now(), updated_at = now()
                WHERE tenant_id = ${tenantId}::uuid AND document_id = ${doc.id}::uuid
              `);
              await db.execute(sql`
                INSERT INTO app.document_review_logs (
                  tenant_id, document_id, version_id, action, target_membership_id, notes
                )
                VALUES (
                  ${tenantId}::uuid,
                  ${doc.id}::uuid,
                  ${doc.effective_version_id}::uuid,
                  'escalated',
                  ${targetId}::uuid,
                  ${`Automatic escalation after ${overdueDays} day(s) overdue (${timezone}).`}::text
                )
              `);
              await db.execute(sql`
                INSERT INTO audit.events (
                  tenant_id, actor_type, event_type, target_entity_type, target_entity_id, outcome, metadata
                )
                VALUES (
                  ${tenantId}::uuid,
                  'system',
                  'document.review.escalated',
                  'document',
                  ${doc.id}::uuid,
                  'success',
                  ${JSON.stringify({ overdue_days: overdueDays, target_membership_id: targetId, timezone })}::jsonb
                )
              `);
            }
          }
        }
      }
    }
  }

  return { expiredCount, notificationsSent };
}
