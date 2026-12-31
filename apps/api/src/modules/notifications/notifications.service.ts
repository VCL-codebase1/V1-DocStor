import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  NotificationDeliveryStatus,
  NotificationEventType,
  NotificationItem,
  NotificationListQuery,
  NotificationListResponse,
  NotificationPreferencesItem,
  RegisterPushSubscriptionInput,
  UpdateNotificationPreferencesInput,
} from '@v1-docstor/contracts';
import { dbGetDocumentById, groupPermissions, readTenantAccess, sql } from '@v1-docstor/database';
import type { ApiEnv } from '../../config/env.schema.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { DatabaseService } from '../database/database.service.js';
import { DocumentAccessService } from '../documents/document-access.service.js';
import { EmailService } from '../email/email.service.js';
import { renderWorkflowNotificationEmail } from '../email/email-templates.js';
import { SupabaseAdminService } from '../platform/supabase-admin.service.js';
import { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { WebPushService, isAllowedPushEndpoint } from './web-push.service.js';

interface DbNotificationRow {
  id: string;
  event_type: string;
  title: string;
  body: string;
  action_url: string;
  document_id: string | null;
  approval_request_id: string | null;
  is_sensitive: boolean;
  read_at: Date | string | null;
  email_status: string;
  push_status: string;
  created_at: Date | string;
  total_count?: string;
}

function mapRow(r: DbNotificationRow): NotificationItem {
  return {
    id: r.id,
    eventType: r.event_type as NotificationEventType,
    title: r.title,
    body: r.body,
    actionUrl: r.action_url,
    documentId: r.document_id,
    approvalRequestId: r.approval_request_id,
    isSensitive: Boolean(r.is_sensitive),
    readAt: r.read_at ? new Date(r.read_at).toISOString() : null,
    emailStatus: r.email_status as NotificationDeliveryStatus,
    pushStatus: r.push_status as NotificationDeliveryStatus,
    createdAt: new Date(r.created_at).toISOString(),
  };
}

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(ConfigService) private readonly configService: ConfigService<ApiEnv, true>,
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(TenantScopeService) private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService) private readonly access: DocumentAccessService,
    @Inject(EmailService) private readonly emailService: EmailService,
    @Inject(WebPushService) private readonly webPush: WebPushService,
    @Inject(SupabaseAdminService) private readonly supabaseAdmin: SupabaseAdminService,
  ) {}

  async listNotifications(
    principal: AuthenticatedPrincipal,
    query: NotificationListQuery,
  ): Promise<NotificationListResponse> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const offset = (query.page - 1) * query.pageSize;
      const rowsRes = await db.execute(sql`
        SELECT id, event_type, title, body, action_url, document_id, approval_request_id,
               is_sensitive, read_at, email_status, push_status, created_at,
               count(*) OVER()::text AS total_count
        FROM app.notifications
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND recipient_membership_id = ${auth.membershipId}::uuid
          AND (${!query.unreadOnly}::boolean OR read_at IS NULL)
        ORDER BY created_at DESC
        LIMIT ${query.pageSize}::integer OFFSET ${offset}::integer
      `);
      const unreadRes = await db.execute(sql`
        SELECT count(*)::text AS cnt
        FROM app.notifications
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND recipient_membership_id = ${auth.membershipId}::uuid
          AND read_at IS NULL
      `);
      const rows = rowsRes.rows as unknown as DbNotificationRow[];
      return {
        items: rows.map(mapRow),
        total: Number(rows[0]?.total_count ?? 0),
        unreadCount: Number((unreadRes.rows[0] as { cnt?: string } | undefined)?.cnt ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async markRead(principal: AuthenticatedPrincipal, notificationId: string) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const res = await db.execute(sql`
        UPDATE app.notifications
        SET read_at = COALESCE(read_at, now())
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND recipient_membership_id = ${auth.membershipId}::uuid
          AND id = ${notificationId}::uuid
        RETURNING id, read_at
      `);
      const row = res.rows[0] as { id: string; read_at: Date | string } | undefined;
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Notification not found.' });
      }
      return { id: row.id, readAt: new Date(row.read_at).toISOString() };
    });
  }

  async markAllRead(principal: AuthenticatedPrincipal) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const res = await db.execute(sql`
        UPDATE app.notifications
        SET read_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND recipient_membership_id = ${auth.membershipId}::uuid
          AND read_at IS NULL
        RETURNING id
      `);
      return { updatedCount: res.rows.length };
    });
  }

  async getPreferences(principal: AuthenticatedPrincipal): Promise<NotificationPreferencesItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const prefRes = await db.execute(sql`
        SELECT in_app_enabled, email_enabled, push_enabled, updated_at
        FROM app.notification_preferences
        WHERE tenant_id = ${auth.tenantId}::uuid AND membership_id = ${auth.membershipId}::uuid
        LIMIT 1
      `);
      const subRes = await db.execute(sql`
        SELECT count(*)::text AS cnt
        FROM app.push_subscriptions
        WHERE tenant_id = ${auth.tenantId}::uuid AND membership_id = ${auth.membershipId}::uuid
      `);
      const pref = prefRes.rows[0] as
        | {
            in_app_enabled: boolean;
            email_enabled: boolean;
            push_enabled: boolean;
            updated_at: Date | string;
          }
        | undefined;
      return {
        inAppEnabled: pref?.in_app_enabled ?? true,
        emailEnabled: pref?.email_enabled ?? true,
        pushEnabled: pref?.push_enabled ?? false,
        activePushSubscriptions: Number((subRes.rows[0] as { cnt?: string } | undefined)?.cnt ?? 0),
        webPushConfigured: this.webPush.isConfigured(),
        vapidPublicKey: this.webPush.getPublicKey(),
        updatedAt: pref?.updated_at ? new Date(pref.updated_at).toISOString() : null,
      };
    });
  }

  async updatePreferences(
    principal: AuthenticatedPrincipal,
    input: UpdateNotificationPreferencesInput,
  ): Promise<NotificationPreferencesItem> {
    await this.scope.runInTenant(principal, async (db, auth) => {
      await db.execute(sql`
        INSERT INTO app.notification_preferences (tenant_id, membership_id, in_app_enabled, email_enabled, push_enabled, updated_at)
        VALUES (
          ${auth.tenantId}::uuid,
          ${auth.membershipId}::uuid,
          COALESCE(${input.inAppEnabled ?? null}::boolean, true),
          COALESCE(${input.emailEnabled ?? null}::boolean, true),
          COALESCE(${input.pushEnabled ?? null}::boolean, false),
          now()
        )
        ON CONFLICT (tenant_id, membership_id) DO UPDATE SET
          in_app_enabled = COALESCE(${input.inAppEnabled ?? null}::boolean, app.notification_preferences.in_app_enabled),
          email_enabled = COALESCE(${input.emailEnabled ?? null}::boolean, app.notification_preferences.email_enabled),
          push_enabled = COALESCE(${input.pushEnabled ?? null}::boolean, app.notification_preferences.push_enabled),
          updated_at = now()
      `);
    });
    return this.getPreferences(principal);
  }

  async registerPushSubscription(
    principal: AuthenticatedPrincipal,
    input: RegisterPushSubscriptionInput,
  ) {
    if (!isAllowedPushEndpoint(input.endpoint)) {
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Push subscription endpoint is not permitted.',
      });
    }
    await this.scope.runInTenant(principal, async (db, auth) => {
      await db.execute(sql`
        INSERT INTO app.push_subscriptions (tenant_id, membership_id, user_profile_id, endpoint, p256dh, auth, user_agent)
        VALUES (
          ${auth.tenantId}::uuid,
          ${auth.membershipId}::uuid,
          ${auth.actorUserId}::uuid,
          ${input.endpoint}::text,
          ${input.keys.p256dh}::text,
          ${input.keys.auth}::text,
          ${input.userAgent ?? null}::text
        )
        ON CONFLICT (tenant_id, membership_id, endpoint) DO UPDATE SET
          p256dh = EXCLUDED.p256dh,
          auth = EXCLUDED.auth,
          user_agent = EXCLUDED.user_agent,
          last_used_at = now()
      `);
      await db.execute(sql`
        INSERT INTO app.notification_preferences (tenant_id, membership_id, push_enabled, updated_at)
        VALUES (${auth.tenantId}::uuid, ${auth.membershipId}::uuid, true, now())
        ON CONFLICT (tenant_id, membership_id) DO UPDATE SET push_enabled = true, updated_at = now()
      `);
    });
    return this.getPreferences(principal);
  }

  async unregisterPushSubscription(principal: AuthenticatedPrincipal, endpoint?: string) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      if (endpoint) {
        await db.execute(sql`
          DELETE FROM app.push_subscriptions
          WHERE tenant_id = ${auth.tenantId}::uuid
            AND membership_id = ${auth.membershipId}::uuid
            AND endpoint = ${endpoint}::text
        `);
      } else {
        await db.execute(sql`
          DELETE FROM app.push_subscriptions
          WHERE tenant_id = ${auth.tenantId}::uuid
            AND membership_id = ${auth.membershipId}::uuid
        `);
      }
      return { ok: true };
    });
  }

  async deliverNotificationJob(tenantId: string, notificationId: string): Promise<void> {
    const prepared = await this.databaseService.withTenantContext(tenantId, async (db) => {
      const nRes = await db.execute(sql`
        SELECT n.id, n.recipient_membership_id, n.event_type, n.title, n.body, n.action_url,
               n.document_id, n.is_sensitive, n.email_status, n.push_status,
               tm.status AS membership_status, tm.user_profile_id,
               u.status AS user_status, u.display_name, u.auth_user_id,
               t.display_name AS tenant_name,
               d.reference AS doc_reference,
               COALESCE(np.email_enabled, true) AS email_enabled,
               COALESCE(np.push_enabled, false) AS push_enabled
        FROM app.notifications n
        INNER JOIN app.tenants t ON t.id = n.tenant_id
        INNER JOIN app.tenant_memberships tm ON tm.tenant_id = n.tenant_id AND tm.id = n.recipient_membership_id
        INNER JOIN app.user_profiles u ON u.id = tm.user_profile_id
        LEFT JOIN app.documents d ON d.tenant_id = n.tenant_id AND d.id = n.document_id
        LEFT JOIN app.notification_preferences np ON np.tenant_id = n.tenant_id AND np.membership_id = n.recipient_membership_id
        WHERE n.tenant_id = ${tenantId}::uuid AND n.id = ${notificationId}::uuid
        LIMIT 1
      `);
      const row = nRes.rows[0] as
        | {
            id: string;
            recipient_membership_id: string;
            event_type: string;
            title: string;
            body: string;
            action_url: string;
            document_id: string | null;
            is_sensitive: boolean;
            email_status: string;
            push_status: string;
            membership_status: string;
            user_profile_id: string;
            user_status: string;
            display_name: string;
            auth_user_id: string;
            tenant_name: string;
            doc_reference: string | null;
            email_enabled: boolean;
            push_enabled: boolean;
          }
        | undefined;
      if (!row) return null;

      const subsRes =
        row.membership_status === 'active' && row.user_status === 'active' && row.push_enabled
          ? await db.execute(sql`
              SELECT id, endpoint, p256dh, auth
              FROM app.push_subscriptions
              WHERE tenant_id = ${tenantId}::uuid
                AND membership_id = ${row.recipient_membership_id}::uuid
            `)
          : { rows: [] };

      return {
        row,
        subs: subsRes.rows as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>,
      };
    });

    if (!prepared) return;
    const { row } = prepared;
    let subs = prepared.subs;
    let allowed = row.membership_status === 'active' && row.user_status === 'active';

    // Re-check document access under the recipient's actor context so PostgreSQL
    // app.current_user_id() is populated for pre-publication controlled documents.
    if (allowed && row.document_id) {
      const documentId = row.document_id;
      allowed = await this.databaseService.withTenantContext(
        tenantId,
        async (userDb) => {
          const doc = await dbGetDocumentById(userDb, tenantId, documentId);
          const accessState = await readTenantAccess(userDb, {
            tenantId,
            userProfileId: row.user_profile_id,
          });
          if (!doc || !accessState) {
            return false;
          }
          const scoped = groupPermissions(accessState.grants);
          const recipientAuth = {
            membershipId: row.recipient_membership_id,
            tenantId,
            actorUserId: row.user_profile_id,
            correlationId: `notify-${notificationId}`,
            scoped,
            hasTenantWideOrgRead: false,
            hasTenantWideMemberRead: false,
            authorisedCompanyIds: null,
            authorisedDepartmentIds: null,
          };
          const decision = await this.access
            .forDocument(
              userDb,
              recipientAuth,
              doc,
              row.recipient_membership_id,
            )('read')
            .catch(() => ({ allowed: false }));
          return decision.allowed;
        },
        row.user_profile_id,
      );
      if (!allowed) {
        subs = [];
      }
    }

    let emailStatus: NotificationDeliveryStatus = row.email_status as NotificationDeliveryStatus;
    let emailError: string | null = null;
    let pushStatus: NotificationDeliveryStatus = row.push_status as NotificationDeliveryStatus;
    const goneSubIds: string[] = [];

    if (!allowed) {
      if (emailStatus === 'pending') emailStatus = 'skipped';
      if (pushStatus === 'pending') pushStatus = 'skipped';
    } else {
      if (emailStatus === 'pending') {
        if (!row.email_enabled || !this.emailService.isConfigured()) {
          emailStatus = 'skipped';
        } else {
          const authUsers = await this.supabaseAdmin.listAuthUsersMap().catch(() => new Map());
          const recipientEmail = authUsers.get(row.auth_user_id)?.email ?? null;
          if (!recipientEmail) {
            emailStatus = 'skipped';
          } else {
            const baseUrl = this.configService
              .get('APP_BASE_URL', { infer: true })
              .replace(/\/$/, '');
            const template = renderWorkflowNotificationEmail({
              recipientName: row.display_name,
              tenantName: row.tenant_name,
              heading: row.title,
              summary: row.body,
              documentReference: row.doc_reference,
              actionLabel: 'Open in Docstor',
              actionUrl: `${baseUrl}${row.action_url}`,
              isSensitive: Boolean(row.is_sensitive),
            });
            const sent = await this.emailService.sendEmail({
              to: recipientEmail,
              channel: 'notifications',
              idempotencyKey: `notif-email-${row.id}`,
              template,
            });
            emailStatus =
              sent.status === 'sent'
                ? 'sent'
                : sent.status === 'not_configured'
                  ? 'skipped'
                  : 'failed';
            emailError = sent.status === 'sent' ? null : sent.error;
          }
        }
      }

      if (pushStatus === 'pending') {
        if (!row.push_enabled || !this.webPush.isConfigured() || subs.length === 0) {
          pushStatus = 'skipped';
        } else {
          let anySent = false;
          for (const sub of subs) {
            // Lock-screen safe generic copy — never include confidential titles or comments.
            const res = await this.webPush.sendNotification(sub, {
              title: 'Docstor',
              body: `You have a workflow update in ${row.tenant_name}.`,
              url: row.action_url,
              tag: row.event_type,
            });
            if (res.outcome === 'sent') anySent = true;
            if (res.outcome === 'gone') goneSubIds.push(sub.id);
          }
          pushStatus = anySent ? 'sent' : 'failed';
        }
      }
    }

    await this.databaseService.withTenantContext(tenantId, async (db) => {
      await db.execute(sql`
        UPDATE app.notifications
        SET email_status = ${emailStatus}::text,
            email_sent_at = CASE WHEN ${emailStatus === 'sent'}::boolean THEN COALESCE(email_sent_at, now()) ELSE email_sent_at END,
            email_error = ${emailError}::text,
            push_status = ${pushStatus}::text,
            push_sent_at = CASE WHEN ${pushStatus === 'sent'}::boolean THEN COALESCE(push_sent_at, now()) ELSE push_sent_at END
        WHERE tenant_id = ${tenantId}::uuid AND id = ${notificationId}::uuid
      `);
      for (const subId of goneSubIds) {
        await db.execute(sql`
          DELETE FROM app.push_subscriptions
          WHERE tenant_id = ${tenantId}::uuid AND id = ${subId}::uuid
        `);
      }
    });
  }
}
