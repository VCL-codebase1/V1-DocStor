import type { ConfigService } from '@nestjs/config';
import type { ApiEnv } from '../../config/env.schema.js';
import type { DatabaseService } from '../database/database.service.js';
import type { DocumentAccessService } from '../documents/document-access.service.js';
import type { EmailService } from '../email/email.service.js';
import type { SupabaseAdminService } from '../platform/supabase-admin.service.js';
import type { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { renderWorkflowNotificationEmail } from '../email/email-templates.js';
import { NotificationsService } from './notifications.service.js';
import type { WebPushService } from './web-push.service.js';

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

describe('NotificationsService delivery & confidentiality', () => {
  it('redacts sensitive document titles and details in workflow notification emails', () => {
    const sensitive = renderWorkflowNotificationEmail({
      recipientName: 'Alex',
      tenantName: 'Meridian Holdings',
      heading: 'Approval task assigned',
      summary: 'FIN-0001 — "Secret Merger Term Sheet" is awaiting approval.',
      documentReference: 'FIN-0001',
      actionLabel: 'Open in Docstor',
      actionUrl: 'https://app.docstor.vctl.ng/documents/123?tab=approval',
      isSensitive: true,
    });
    expect(sensitive.subject).not.toContain('Secret Merger Term Sheet');
    expect(sensitive.html).not.toContain('Secret Merger Term Sheet');
    expect(sensitive.text).not.toContain('Secret Merger Term Sheet');
    expect(sensitive.html).toContain('FIN-0001');
  });

  it('skips email and push delivery when recipient membership is suspended', async () => {
    let emailCalls = 0;
    let pushCalls = 0;
    let updatedStatus = '';
    const selectChain = {
      from: () => selectChain,
      innerJoin: () => selectChain,
      where: () => selectChain,
    };
    const db = {
      select: () => selectChain,
      execute: async (q: { queryChunks?: Array<{ value?: string[] }> }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.notifications n')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000090',
                recipient_membership_id: '00000000-0000-4000-8000-000000000050',
                event_type: 'approval.assigned',
                title: 'Approval task assigned',
                body: 'DOC-1',
                action_url: '/documents/123?tab=approval',
                document_id: null,
                is_sensitive: false,
                email_status: 'pending',
                push_status: 'pending',
                membership_status: 'suspended',
                user_profile_id: '00000000-0000-4000-8000-000000000060',
                user_status: 'active',
                display_name: 'Suspended User',
                auth_user_id: '00000000-0000-4000-8000-000000000070',
                tenant_name: 'Meridian Holdings',
                doc_reference: null,
                email_enabled: true,
                push_enabled: true,
              },
            ],
          };
        }
        if (text.includes('UPDATE app.notifications')) {
          updatedStatus = text;
        }
        return { rows: [] };
      },
    };
    const service = new NotificationsService(
      { get: () => 'http://localhost:3000' } as unknown as ConfigService<ApiEnv, true>,
      {
        withTenantContext: async (_t: string, fn: (c: typeof db) => Promise<unknown>) => fn(db),
      } as unknown as DatabaseService,
      {} as TenantScopeService,
      {} as DocumentAccessService,
      {
        isConfigured: () => true,
        sendEmail: async () => {
          emailCalls += 1;
          return { status: 'sent', providerRef: 'x', retryable: false };
        },
      } as unknown as EmailService,
      {
        isConfigured: () => true,
        sendNotification: async () => {
          pushCalls += 1;
          return { outcome: 'sent', statusCode: 201 };
        },
      } as unknown as WebPushService,
      {
        listAuthUsersMap: async () => new Map(),
      } as unknown as SupabaseAdminService,
    );

    await service.deliverNotificationJob(
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000090',
    );
    expect(emailCalls).toBe(0);
    expect(pushCalls).toBe(0);
    expect(updatedStatus).toContain('skipped');
  });

  it('sends generic lock-screen push copy and deletes 410 Gone push subscriptions', async () => {
    const pushPayloads: Array<{ title: string; body: string; url: string }> = [];
    const deletedSql: string[] = [];
    const selectChain = {
      from: () => selectChain,
      innerJoin: () => selectChain,
      where: () => selectChain,
    };
    const db = {
      select: () => selectChain,
      execute: async (q: { queryChunks?: Array<{ value?: string[] }> }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.notifications n')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000091',
                recipient_membership_id: '00000000-0000-4000-8000-000000000050',
                event_type: 'approval.assigned',
                title: 'Approval task assigned',
                body: 'Confidential Board Minutes',
                action_url: '/documents/123?tab=approval',
                document_id: null,
                is_sensitive: true,
                email_status: 'skipped',
                push_status: 'pending',
                membership_status: 'active',
                user_profile_id: '00000000-0000-4000-8000-000000000060',
                user_status: 'active',
                display_name: 'Director',
                auth_user_id: '00000000-0000-4000-8000-000000000070',
                tenant_name: 'Meridian Holdings',
                doc_reference: 'BRD-0001',
                email_enabled: false,
                push_enabled: true,
              },
            ],
          };
        }
        if (text.includes('DELETE FROM app.push_subscriptions')) {
          deletedSql.push(text);
          return { rows: [] };
        }
        if (text.includes('FROM app.push_subscriptions')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000081',
                endpoint: 'https://fcm.googleapis.com/fcm/send/gone-sub',
                p256dh: 'pub',
                auth: 'auth',
              },
            ],
          };
        }
        return { rows: [] };
      },
    };
    const service = new NotificationsService(
      { get: () => 'http://localhost:3000' } as unknown as ConfigService<ApiEnv, true>,
      {
        withTenantContext: async (_t: string, fn: (c: typeof db) => Promise<unknown>) => fn(db),
      } as unknown as DatabaseService,
      {} as TenantScopeService,
      {} as DocumentAccessService,
      { isConfigured: () => false } as unknown as EmailService,
      {
        isConfigured: () => true,
        sendNotification: async (
          _sub: unknown,
          payload: { title: string; body: string; url: string },
        ) => {
          pushPayloads.push(payload);
          return { outcome: 'gone', statusCode: 410 };
        },
      } as unknown as WebPushService,
      { listAuthUsersMap: async () => new Map() } as unknown as SupabaseAdminService,
    );

    await service.deliverNotificationJob(
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000091',
    );
    expect(pushPayloads).toHaveLength(1);
    expect(pushPayloads[0]?.body).not.toContain('Confidential Board Minutes');
    expect(pushPayloads[0]?.body).toContain('Meridian Holdings');
    expect(deletedSql).toHaveLength(1);
  });

  it('re-checks document access under recipient user_profile_id so pre-publication approval emails send', async () => {
    const contextActors: Array<string | undefined> = [];
    let emailCalls = 0;
    let updatedStatus = '';
    const recipientProfileId = '00000000-0000-4000-8000-000000000060';
    const recipientAuthId = '00000000-0000-4000-8000-000000000070';
    const selectChain = {
      from: () => selectChain,
      innerJoin: () => selectChain,
      where: () => selectChain,
    };
    const db = {
      select: () => selectChain,
      execute: async (q: { queryChunks?: Array<{ value?: string[] }> }) => {
        const text = sqlTextOf(q);
        if (text.includes('FROM app.notifications n')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000092',
                recipient_membership_id: '00000000-0000-4000-8000-000000000050',
                event_type: 'approval.assigned',
                title: 'Approval task assigned',
                body: 'POL-0002 awaiting your approval.',
                action_url: '/documents/doc-2?tab=approval',
                document_id: '00000000-0000-4000-8000-000000000088',
                is_sensitive: false,
                email_status: 'pending',
                push_status: 'skipped',
                membership_status: 'active',
                user_profile_id: recipientProfileId,
                user_status: 'active',
                display_name: 'Approver User',
                auth_user_id: recipientAuthId,
                tenant_name: 'Meridian Holdings',
                doc_reference: 'POL-0002',
                email_enabled: true,
                push_enabled: false,
              },
            ],
          };
        }
        if (text.includes('FROM app.documents d')) {
          return {
            rows: [
              {
                id: '00000000-0000-4000-8000-000000000088',
                ownership_scope: 'company',
                company_id: '00000000-0000-4000-8000-000000000011',
                department_id: '00000000-0000-4000-8000-000000000022',
                classification_rank: 1,
                lifecycle_status: 'pending_approval',
                approval_locked: true,
              },
            ],
          };
        }
        if (text.includes('FROM app.tenant_memberships tm')) {
          return {
            rows: [
              {
                membership_id: '00000000-0000-4000-8000-000000000050',
                mfa_required: false,
                grants: [
                  {
                    permissionCode: 'document:read',
                    scopeType: 'department',
                    companyId: '00000000-0000-4000-8000-000000000011',
                    departmentId: '00000000-0000-4000-8000-000000000022',
                  },
                ],
              },
            ],
          };
        }
        if (text.includes('UPDATE app.notifications')) {
          updatedStatus = text;
        }
        return { rows: [] };
      },
    };
    const service = new NotificationsService(
      { get: () => 'http://localhost:3000' } as unknown as ConfigService<ApiEnv, true>,
      {
        withTenantContext: async (
          _t: string,
          fn: (c: typeof db) => Promise<unknown>,
          userId?: string,
        ) => {
          contextActors.push(userId);
          return fn(db);
        },
      } as unknown as DatabaseService,
      {} as TenantScopeService,
      {
        forDocument: () => async () => ({ allowed: true }),
      } as unknown as DocumentAccessService,
      {
        isConfigured: () => true,
        sendEmail: async () => {
          emailCalls += 1;
          return { status: 'sent', providerRef: 'msg-1', retryable: false };
        },
      } as unknown as EmailService,
      { isConfigured: () => false } as unknown as WebPushService,
      {
        listAuthUsersMap: async () =>
          new Map([[recipientAuthId, { id: recipientAuthId, email: 'approver@example.com' }]]),
      } as unknown as SupabaseAdminService,
    );

    await service.deliverNotificationJob(
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000092',
    );
    expect(contextActors).toEqual([undefined, recipientProfileId, undefined]);
    expect(emailCalls).toBe(1);
    expect(updatedStatus).toContain('email_status =');
  });
});
