import { ForbiddenException } from '@nestjs/common';
import type { DatabaseClient } from '@v1-docstor/database';
import { renderWorkflowNotificationEmail } from '../../email/email-templates.js';
import type { DatabaseService } from '../../database/database.service.js';
import type { TenantScopeService } from '../../tenant-admin/tenant-scope.service.js';
import type { DocumentAccessService } from '../document-access.service.js';
import type { DocumentJobWorkerService } from '../document-job-worker.service.js';
import { cancelStaleReminders, runReviewExpirySweepForTenant } from './review-reminders.js';
import { ReviewExpiryService } from './review-expiry.service.js';

function sqlTextOf(q: { queryChunks?: unknown[] }): string {
  return (q.queryChunks ?? [])
    .map((c) => {
      if (typeof c === 'string') return c;
      if (c && typeof c === 'object' && 'value' in c) {
        const val = (c as { value?: unknown }).value;
        return Array.isArray(val) ? val.join(' ') : String(val ?? '');
      }
      return '';
    })
    .join(' ')
    .replace(/\s+/g, ' ');
}

describe('Review & Expiry reminders, separation, cancellation and auth', () => {
  it('cancels stale reminders and deletes unrun notification delivery jobs on reschedule or superseding', async () => {
    const executed: string[] = [];
    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        executed.push(text);
        if (text.includes('UPDATE app.document_reminder_dispatches')) {
          return { rows: [{ notification_id: '00000000-0000-4000-8000-000000000099' }] };
        }
        return { rows: [] };
      },
    } as unknown as DatabaseClient;

    const cancelled = await cancelStaleReminders(
      db,
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000010',
      'version_superseded',
    );
    expect(cancelled).toBe(1);
    expect(executed.some((s) => s.includes('schedule_generation = schedule_generation + 1'))).toBe(
      true,
    );
    expect(executed.some((s) => s.includes('DELETE FROM app.document_processing_jobs'))).toBe(true);
  });

  it('keeps overdue review documents effective, marks expired documents separately, and deduplicates retries', async () => {
    const sentKeys = new Set<string>();
    const lastChecks: string[] = [];
    const lifecycleUpdates: string[] = [];
    let notifSeq = 0;

    const db = {
      execute: async (q: { queryChunks?: unknown[] }) => {
        const text = sqlTextOf(q);
        if (text.includes('SELECT timezone FROM app.tenants')) {
          return { rows: [{ timezone: 'Africa/Lagos' }] };
        }
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [
              {
                id: 'doc-overdue',
                reference: 'POL-001',
                title: 'HR Policy',
                lifecycle_status: 'effective',
                effective_version_id: 'ver-1',
                owner_membership_id: 'mem-owner',
                review_date: '2026-12-20T12:00:00.000Z',
                expiry_date: null,
                reviewer_membership_id: 'mem-rev',
                escalation_membership_id: 'mem-esc',
                reminder_days_before: [30, 14, 7, 1],
                escalation_grace_days: 5,
                reminders_enabled: true,
                schedule_generation: 1,
              },
              {
                id: 'doc-expired',
                reference: 'LIC-001',
                title: 'Operating Licence',
                lifecycle_status: 'effective',
                effective_version_id: 'ver-2',
                owner_membership_id: 'mem-owner',
                review_date: null,
                expiry_date: '2026-12-25T12:00:00.000Z',
                reviewer_membership_id: null,
                escalation_membership_id: null,
                reminder_days_before: [30, 14, 7, 1],
                escalation_grace_days: 7,
                reminders_enabled: true,
                schedule_generation: 1,
              },
            ],
          };
        }
        if (text.includes("SET lifecycle_status = 'expired'")) {
          lifecycleUpdates.push(text);
          return { rows: [{ id: 'doc-expired' }] };
        }
        if (text.includes('FROM app.document_reminder_dispatches')) {
          if (sentKeys.has(text)) return { rows: [{ ok: 1 }] };
          lastChecks.push(text);
          return { rows: [] };
        }
        if (text.includes('INSERT INTO app.document_reminder_dispatches')) {
          const key = lastChecks.pop();
          if (key) sentKeys.add(key);
          return { rows: [] };
        }
        if (text.includes('SELECT d.reference, d.title, cls.security_rank')) {
          return { rows: [{ reference: 'POL-001', title: 'Secret Policy', security_rank: 4 }] };
        }
        if (text.includes('INSERT INTO app.notifications')) {
          notifSeq += 1;
          return { rows: [{ id: `notif-${notifSeq}` }] };
        }
        return { rows: [] };
      },
    } as unknown as DatabaseClient;

    const now = new Date('2026-12-26T12:00:00.000Z');
    const first = await runReviewExpirySweepForTenant(db, 'tenant-1', now);
    expect(first.expiredCount).toBe(1);
    expect(lifecycleUpdates).toHaveLength(1);
    // Overdue doc: review.overdue -> rev & owner (2) + review.escalated -> esc (1);
    // Expired doc: expiry.expired -> owner (1) => total 4
    expect(first.notificationsSent).toBe(4);

    // Retry with identical state produces zero duplicate notices
    const second = await runReviewExpirySweepForTenant(db, 'tenant-1', now);
    expect(second.notificationsSent).toBe(0);
  });

  it('redacts sensitive titles in review/expiry notification emails', () => {
    const email = renderWorkflowNotificationEmail({
      recipientName: 'Morgan',
      tenantName: 'Meridian Holdings',
      heading: 'Document review overdue',
      summary: 'Periodic review for POL-001 — "Confidential Executive Charter" is overdue.',
      documentReference: 'POL-001',
      actionLabel: 'Open in Docstor',
      actionUrl: 'https://app.docstor.vctl.ng/documents/1?tab=review',
      isSensitive: true,
    });
    expect(email.subject).not.toContain('Confidential Executive Charter');
    expect(email.html).not.toContain('Confidential Executive Charter');
    expect(email.html).toContain('POL-001');
  });

  it('denies unauthorised members from updating review schedules', async () => {
    const auth = {
      tenantId: 'tenant-1',
      membershipId: 'mem-random',
      actorUserId: 'user-random',
      correlationId: 'corr-1',
      scoped: { tenantPermissions: [], companyPermissions: {}, departmentPermissions: {} },
    };
    const service = new ReviewExpiryService(
      {} as DatabaseService,
      {
        runInTenant: async (_p: unknown, fn: (db: unknown, a: typeof auth) => Promise<unknown>) =>
          fn(
            {
              execute: async () => ({
                rows: [
                  {
                    id: 'doc-1',
                    ownership_scope: 'company',
                    company_id: 'comp-1',
                    department_id: null,
                    owner_membership_id: 'mem-owner',
                    lifecycle_status: 'effective',
                    approval_locked: false,
                  },
                ],
              }),
            },
            auth,
          ),
      } as unknown as TenantScopeService,
      {
        assertDocumentAccess: async () => ({ allowed: true }),
        hasScopedDocumentPermission: () => false,
      } as unknown as DocumentAccessService,
      {} as DocumentJobWorkerService,
    );

    await expect(
      service.updateSchedule({} as never, 'doc-1', { remindersEnabled: false }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
