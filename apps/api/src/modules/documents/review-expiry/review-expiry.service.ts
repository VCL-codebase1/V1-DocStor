import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import type {
  CompleteReviewInput,
  DocumentReviewDetail,
  DocumentReviewLogItem,
  EscalateReviewInput,
  ReviewExpiryListItem,
  ReviewExpiryListQuery,
  ReviewExpiryListResponse,
  ReviewLogAction,
  ReviewOutcome,
  UpdateReviewScheduleInput,
} from '@v1-docstor/contracts';
import {
  buildAuthorisedDocumentPredicate,
  dbGetDocumentById,
  dbListTenantsForReviewExpirySweep,
  dbRecordTenantAuditEvent,
  sql,
  type DatabaseClient,
  type DbDocumentRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../../auth/auth.types.js';
import { DatabaseService } from '../../database/database.service.js';
import { enqueueDocumentNotification } from '../../notifications/notification-dispatch.js';
import {
  TenantScopeService,
  type TenantScopedAuthority,
} from '../../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from '../document-access.service.js';
import { DocumentJobWorkerService } from '../document-job-worker.service.js';
import {
  cancelStaleReminders,
  DEFAULT_REMINDER_DAYS,
  runReviewExpirySweepForTenant,
} from './review-reminders.js';
import {
  addDaysToLocalDateIso,
  classifyExpiryStatus,
  classifyReviewStatus,
  daysBetweenLocalDates,
  toLocalDateString,
} from './timezone-dates.js';

interface ReviewRow {
  id: string;
  reference: string;
  title: string;
  lifecycle_status: string;
  ownership_scope: 'tenant' | 'company';
  company_id: string | null;
  company_name: string | null;
  department_id: string | null;
  category_code: string;
  category_name: string;
  classification_code: string;
  classification_label: string;
  owner_membership_id: string;
  owner_display_name: string;
  reviewer_membership_id: string | null;
  reviewer_display_name: string | null;
  escalation_membership_id: string | null;
  escalation_display_name: string | null;
  review_date: Date | string | null;
  expiry_date: Date | string | null;
  review_cycle_days: number | null;
  reminder_days_before: number[] | null;
  escalation_grace_days: number | null;
  reminders_enabled: boolean | null;
  last_reviewed_at: Date | string | null;
  last_review_outcome: string | null;
  last_escalated_at: Date | string | null;
  approval_locked: boolean;
}

@Injectable()
export class ReviewExpiryService implements OnModuleInit {
  private readonly logger = new Logger(ReviewExpiryService.name);

  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(TenantScopeService) private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService) private readonly access: DocumentAccessService,
    @Inject(DocumentJobWorkerService) private readonly worker: DocumentJobWorkerService,
  ) {}

  onModuleInit(): void {
    this.worker.registerPeriodicSweep('review_expiry', () => this.runGlobalSweep());
  }

  async runGlobalSweep(limit = 50): Promise<{ tenants: number; expired: number; sent: number }> {
    if (!this.databaseService.isConfigured()) {
      return { tenants: 0, expired: 0, sent: 0 };
    }
    const tenantIds = await this.databaseService.withTransaction((db) =>
      dbListTenantsForReviewExpirySweep(db, limit),
    );
    let expired = 0;
    let sent = 0;
    for (const tenantId of tenantIds) {
      try {
        const res = await this.databaseService.withTenantContext(tenantId, (db) =>
          runReviewExpirySweepForTenant(db, tenantId),
        );
        expired += res.expiredCount;
        sent += res.notificationsSent;
      } catch (error) {
        this.logger.warn(
          `Review/expiry sweep failed for tenant ${tenantId}: ${(error as Error).message}`,
        );
      }
    }
    return { tenants: tenantIds.length, expired, sent };
  }

  private async getTenantCalendar(
    db: DatabaseClient,
    tenantId: string,
  ): Promise<{ timezone: string; defaultReviewCycleDays: number; todayLocalDate: string }> {
    const res = await db.execute(sql`
      SELECT t.timezone, COALESCE(ts.default_review_cycle_days, 365) AS default_review_cycle_days
      FROM app.tenants t
      LEFT JOIN app.tenant_settings ts ON ts.tenant_id = t.id
      WHERE t.id = ${tenantId}::uuid
      LIMIT 1
    `);
    const row = res.rows[0] as
      { timezone?: string; default_review_cycle_days?: number } | undefined;
    const timezone = row?.timezone?.trim() || 'UTC';
    return {
      timezone,
      defaultReviewCycleDays: Number(row?.default_review_cycle_days ?? 365),
      todayLocalDate: toLocalDateString(new Date(), timezone),
    };
  }

  private canManageDoc(
    auth: TenantScopedAuthority,
    doc: {
      ownership_scope: 'tenant' | 'company';
      company_id: string | null;
      department_id: string | null;
      owner_membership_id: string;
    },
  ): boolean {
    if (doc.owner_membership_id === auth.membershipId) return true;
    return this.access.hasScopedDocumentPermission(
      auth,
      doc.ownership_scope,
      doc.company_id,
      doc.department_id,
      ['governance:review'],
    );
  }

  private async assertActiveMember(
    db: DatabaseClient,
    tenantId: string,
    membershipId: string,
    label: string,
  ): Promise<void> {
    const res = await db.execute(sql`
      SELECT 1
      FROM app.tenant_memberships tm
      JOIN app.user_profiles up ON up.id = tm.user_profile_id
      WHERE tm.tenant_id = ${tenantId}::uuid
        AND tm.id = ${membershipId}::uuid
        AND tm.status = 'active'
        AND up.status = 'active'
      LIMIT 1
    `);
    if (res.rows.length === 0) {
      throw new BadRequestException({
        code: 'INVALID_MEMBER',
        message: `Selected ${label} must be an active member of this workspace.`,
      });
    }
  }

  private async loadAuthorisedDoc(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    documentId: string,
  ): Promise<DbDocumentRow> {
    const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
    if (!doc) {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
    }
    await this.access.assertDocumentAccess(db, auth, doc, 'read', auth.membershipId);
    return doc;
  }

  async listOverview(
    principal: AuthenticatedPrincipal,
    query: ReviewExpiryListQuery,
  ): Promise<ReviewExpiryListResponse> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const cal = await this.getTenantCalendar(db, auth.tenantId);
      const { visibility } = await this.access.buildVisibilityContext(db, auth);
      const visPred = buildAuthorisedDocumentPredicate(visibility, 'd', 'cls');
      const search = query.search?.trim() ? `%${query.search.trim()}%` : null;

      const rowsRes = await db.execute(sql`
        SELECT
          d.id, d.reference, d.title, d.lifecycle_status, d.ownership_scope,
          d.company_id, c.display_name AS company_name, d.department_id,
          cat.code AS category_code, cat.name AS category_name,
          cls.code AS classification_code, cls.label AS classification_label,
          d.owner_membership_id, owner_up.display_name AS owner_display_name,
          s.reviewer_membership_id, rev_up.display_name AS reviewer_display_name,
          s.escalation_membership_id, esc_up.display_name AS escalation_display_name,
          d.review_date, d.expiry_date,
          s.review_cycle_days, s.reminder_days_before, s.escalation_grace_days,
          s.reminders_enabled, s.last_reviewed_at, s.last_review_outcome,
          s.last_escalated_at,
          EXISTS (
            SELECT 1 FROM app.approval_requests ar
            WHERE ar.tenant_id = d.tenant_id AND ar.document_id = d.id
              AND ar.state IN ('pending_approval', 'under_review', 'approved')
          ) AS approval_locked
        FROM app.documents d
        JOIN app.document_categories cat ON cat.tenant_id = d.tenant_id AND cat.id = d.category_id
        JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        JOIN app.tenant_memberships owner_tm ON owner_tm.tenant_id = d.tenant_id AND owner_tm.id = d.owner_membership_id
        JOIN app.user_profiles owner_up ON owner_up.id = owner_tm.user_profile_id
        LEFT JOIN app.companies c ON c.tenant_id = d.tenant_id AND c.id = d.company_id
        LEFT JOIN app.document_review_schedules s ON s.tenant_id = d.tenant_id AND s.document_id = d.id
        LEFT JOIN app.tenant_memberships rev_tm ON rev_tm.tenant_id = d.tenant_id AND rev_tm.id = s.reviewer_membership_id
        LEFT JOIN app.user_profiles rev_up ON rev_up.id = rev_tm.user_profile_id
        LEFT JOIN app.tenant_memberships esc_tm ON esc_tm.tenant_id = d.tenant_id AND esc_tm.id = s.escalation_membership_id
        LEFT JOIN app.user_profiles esc_up ON esc_up.id = esc_tm.user_profile_id
        WHERE d.tenant_id = ${auth.tenantId}::uuid
          AND ${visPred}
          AND d.lifecycle_status NOT IN ('archived', 'withdrawn', 'disposed', 'superseded')
          AND (${query.companyId ?? null}::uuid IS NULL OR d.company_id = ${query.companyId ?? null}::uuid)
          AND (${search}::text IS NULL OR d.title ILIKE ${search}::text OR d.reference ILIKE ${search}::text)
        ORDER BY COALESCE(d.expiry_date, d.review_date) ASC NULLS LAST, d.reference ASC
      `);

      const allItems: ReviewExpiryListItem[] = (rowsRes.rows as unknown as ReviewRow[]).map((r) => {
        const reviewLocalDate = r.review_date
          ? toLocalDateString(r.review_date, cal.timezone)
          : null;
        const expiryLocalDate = r.expiry_date
          ? toLocalDateString(r.expiry_date, cal.timezone)
          : null;
        const daysUntilReview = reviewLocalDate
          ? daysBetweenLocalDates(cal.todayLocalDate, reviewLocalDate)
          : null;
        const daysUntilExpiry = expiryLocalDate
          ? daysBetweenLocalDates(cal.todayLocalDate, expiryLocalDate)
          : null;
        const reviewStatus = classifyReviewStatus(
          daysUntilReview,
          query.windowDays,
          r.lifecycle_status,
        );
        const expiryStatus = classifyExpiryStatus(
          daysUntilExpiry,
          query.windowDays,
          r.lifecycle_status,
        );
        const canManage = this.canManageDoc(auth, r);
        const isReviewer = r.reviewer_membership_id === auth.membershipId;
        return {
          documentId: r.id,
          reference: r.reference,
          title: r.title,
          lifecycleStatus: r.lifecycle_status,
          ownershipScope: r.ownership_scope,
          companyId: r.company_id,
          companyName: r.company_name,
          categoryCode: r.category_code,
          categoryName: r.category_name,
          classificationCode: r.classification_code,
          classificationLabel: r.classification_label,
          ownerMembershipId: r.owner_membership_id,
          ownerDisplayName: r.owner_display_name,
          reviewerMembershipId: r.reviewer_membership_id,
          reviewerDisplayName: r.reviewer_display_name,
          escalationMembershipId: r.escalation_membership_id,
          escalationDisplayName: r.escalation_display_name,
          reviewDate: r.review_date ? new Date(r.review_date).toISOString() : null,
          expiryDate: r.expiry_date ? new Date(r.expiry_date).toISOString() : null,
          reviewLocalDate,
          expiryLocalDate,
          reviewStatus,
          expiryStatus,
          daysUntilReview,
          daysUntilExpiry,
          remindersEnabled: r.reminders_enabled ?? true,
          reminderDaysBefore: r.reminder_days_before?.length
            ? r.reminder_days_before
            : [...DEFAULT_REMINDER_DAYS],
          escalationGraceDays: Number(r.escalation_grace_days ?? 7),
          reviewCycleDays: r.review_cycle_days ? Number(r.review_cycle_days) : null,
          lastReviewedAt: r.last_reviewed_at ? new Date(r.last_reviewed_at).toISOString() : null,
          lastReviewOutcome: (r.last_review_outcome as ReviewOutcome | null) ?? null,
          lastEscalatedAt: r.last_escalated_at ? new Date(r.last_escalated_at).toISOString() : null,
          approvalLocked: Boolean(r.approval_locked),
          canManage,
          canCompleteReview: (canManage || isReviewer) && r.lifecycle_status !== 'archived',
          canEscalate: canManage && reviewStatus === 'overdue',
        };
      });

      const summary = {
        overdueReviews: allItems.filter((i) => i.reviewStatus === 'overdue').length,
        upcomingReviews: allItems.filter((i) => i.reviewStatus === 'due_soon').length,
        expiringSoon: allItems.filter((i) => i.expiryStatus === 'expiring_soon').length,
        expiredDocuments: allItems.filter((i) => i.expiryStatus === 'expired').length,
        assignedToMe: allItems.filter((i) => i.reviewerMembershipId === auth.membershipId).length,
      };

      const filtered = allItems.filter((item) => {
        if (query.tab === 'overdue_reviews') return item.reviewStatus === 'overdue';
        if (query.tab === 'upcoming_reviews') return item.reviewStatus === 'due_soon';
        if (query.tab === 'expiring_soon') return item.expiryStatus === 'expiring_soon';
        if (query.tab === 'expired') return item.expiryStatus === 'expired';
        if (query.tab === 'assigned_to_me') return item.reviewerMembershipId === auth.membershipId;
        return item.reviewStatus !== 'none' || item.expiryStatus !== 'none';
      });

      const offset = (query.page - 1) * query.pageSize;
      return {
        timezone: cal.timezone,
        todayLocalDate: cal.todayLocalDate,
        windowDays: query.windowDays,
        defaultReviewCycleDays: cal.defaultReviewCycleDays,
        summary,
        items: filtered.slice(offset, offset + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getDocumentReview(
    principal: AuthenticatedPrincipal,
    documentId: string,
  ): Promise<DocumentReviewDetail> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      const cal = await this.getTenantCalendar(db, auth.tenantId);

      const schedRes = await db.execute(sql`
        SELECT s.*,
               rev_up.display_name AS reviewer_display_name,
               esc_up.display_name AS escalation_display_name,
               last_up.display_name AS last_reviewed_by_display_name
        FROM app.document_review_schedules s
        LEFT JOIN app.tenant_memberships rev_tm ON rev_tm.tenant_id = s.tenant_id AND rev_tm.id = s.reviewer_membership_id
        LEFT JOIN app.user_profiles rev_up ON rev_up.id = rev_tm.user_profile_id
        LEFT JOIN app.tenant_memberships esc_tm ON esc_tm.tenant_id = s.tenant_id AND esc_tm.id = s.escalation_membership_id
        LEFT JOIN app.user_profiles esc_up ON esc_up.id = esc_tm.user_profile_id
        LEFT JOIN app.tenant_memberships last_tm ON last_tm.tenant_id = s.tenant_id AND last_tm.id = s.last_reviewed_by_membership_id
        LEFT JOIN app.user_profiles last_up ON last_up.id = last_tm.user_profile_id
        WHERE s.tenant_id = ${auth.tenantId}::uuid AND s.document_id = ${documentId}::uuid
        LIMIT 1
      `);
      const s = schedRes.rows[0] as
        | {
            reviewer_membership_id: string | null;
            reviewer_display_name: string | null;
            escalation_membership_id: string | null;
            escalation_display_name: string | null;
            review_cycle_days: number | null;
            reminder_days_before: number[] | null;
            escalation_grace_days: number | null;
            reminders_enabled: boolean | null;
            schedule_generation: number | null;
            last_reviewed_at: Date | string | null;
            last_reviewed_by_display_name: string | null;
            last_review_outcome: string | null;
            last_review_notes: string | null;
            last_escalated_at: Date | string | null;
          }
        | undefined;

      const logsRes = await db.execute(sql`
        SELECT l.id, l.action, l.outcome, l.previous_review_date, l.next_review_date,
               l.notes, l.created_at,
               actor_up.display_name AS actor_display_name,
               target_up.display_name AS target_display_name
        FROM app.document_review_logs l
        LEFT JOIN app.tenant_memberships actor_tm ON actor_tm.tenant_id = l.tenant_id AND actor_tm.id = l.actor_membership_id
        LEFT JOIN app.user_profiles actor_up ON actor_up.id = actor_tm.user_profile_id
        LEFT JOIN app.tenant_memberships target_tm ON target_tm.tenant_id = l.tenant_id AND target_tm.id = l.target_membership_id
        LEFT JOIN app.user_profiles target_up ON target_up.id = target_tm.user_profile_id
        WHERE l.tenant_id = ${auth.tenantId}::uuid AND l.document_id = ${documentId}::uuid
        ORDER BY l.created_at DESC
        LIMIT 50
      `);

      const reviewLocalDate = doc.review_date
        ? toLocalDateString(doc.review_date, cal.timezone)
        : null;
      const expiryLocalDate = doc.expiry_date
        ? toLocalDateString(doc.expiry_date, cal.timezone)
        : null;
      const daysUntilReview = reviewLocalDate
        ? daysBetweenLocalDates(cal.todayLocalDate, reviewLocalDate)
        : null;
      const daysUntilExpiry = expiryLocalDate
        ? daysBetweenLocalDates(cal.todayLocalDate, expiryLocalDate)
        : null;
      const reviewStatus = classifyReviewStatus(daysUntilReview, 30, doc.lifecycle_status);
      const expiryStatus = classifyExpiryStatus(daysUntilExpiry, 30, doc.lifecycle_status);
      const canManage = this.canManageDoc(auth, doc);
      const isReviewer = s?.reviewer_membership_id === auth.membershipId;

      return {
        timezone: cal.timezone,
        todayLocalDate: cal.todayLocalDate,
        defaultReviewCycleDays: cal.defaultReviewCycleDays,
        documentId: doc.id,
        reference: doc.reference,
        title: doc.title,
        lifecycleStatus: doc.lifecycle_status,
        approvalLocked: Boolean(doc.approval_locked),
        reviewDate: doc.review_date ? new Date(doc.review_date).toISOString() : null,
        expiryDate: doc.expiry_date ? new Date(doc.expiry_date).toISOString() : null,
        reviewLocalDate,
        expiryLocalDate,
        reviewStatus,
        expiryStatus,
        daysUntilReview,
        daysUntilExpiry,
        reviewerMembershipId: s?.reviewer_membership_id ?? null,
        reviewerDisplayName: s?.reviewer_display_name ?? null,
        escalationMembershipId: s?.escalation_membership_id ?? null,
        escalationDisplayName: s?.escalation_display_name ?? null,
        reviewCycleDays: s?.review_cycle_days ? Number(s.review_cycle_days) : null,
        reminderDaysBefore: s?.reminder_days_before?.length
          ? s.reminder_days_before
          : [...DEFAULT_REMINDER_DAYS],
        escalationGraceDays: Number(s?.escalation_grace_days ?? 7),
        remindersEnabled: s?.reminders_enabled ?? true,
        scheduleGeneration: Number(s?.schedule_generation ?? 1),
        lastReviewedAt: s?.last_reviewed_at ? new Date(s.last_reviewed_at).toISOString() : null,
        lastReviewedByDisplayName: s?.last_reviewed_by_display_name ?? null,
        lastReviewOutcome: (s?.last_review_outcome as ReviewOutcome | null) ?? null,
        lastReviewNotes: s?.last_review_notes ?? null,
        lastEscalatedAt: s?.last_escalated_at ? new Date(s.last_escalated_at).toISOString() : null,
        canManage,
        canCompleteReview:
          (canManage || isReviewer) &&
          !['archived', 'withdrawn', 'disposed'].includes(doc.lifecycle_status),
        canEscalate:
          canManage &&
          (reviewStatus === 'overdue' || (daysUntilReview !== null && daysUntilReview <= 7)),
        logs: (
          logsRes.rows as unknown as Array<{
            id: string;
            action: string;
            outcome: string | null;
            actor_display_name: string | null;
            target_display_name: string | null;
            previous_review_date: Date | string | null;
            next_review_date: Date | string | null;
            notes: string | null;
            created_at: Date | string;
          }>
        ).map((l): DocumentReviewLogItem => ({
          id: l.id,
          action: l.action as ReviewLogAction,
          outcome: (l.outcome as ReviewOutcome | null) ?? null,
          actorDisplayName: l.actor_display_name,
          targetDisplayName: l.target_display_name,
          previousReviewDate: l.previous_review_date
            ? new Date(l.previous_review_date).toISOString()
            : null,
          nextReviewDate: l.next_review_date ? new Date(l.next_review_date).toISOString() : null,
          notes: l.notes,
          createdAt: new Date(l.created_at).toISOString(),
        })),
      };
    });
  }

  async updateSchedule(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: UpdateReviewScheduleInput,
  ): Promise<DocumentReviewDetail> {
    await this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      if (!this.canManageDoc(auth, doc)) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSION',
          message: 'You do not have permission to configure the review schedule for this document.',
        });
      }
      if (['archived', 'withdrawn', 'disposed'].includes(doc.lifecycle_status)) {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived or withdrawn documents cannot be rescheduled.',
        });
      }
      if (
        doc.approval_locked &&
        (input.reviewDate !== undefined || input.expiryDate !== undefined)
      ) {
        throw new ConflictException({
          code: 'APPROVAL_OPEN',
          message: 'Resolve or withdraw the open approval before changing review or expiry dates.',
        });
      }
      if (input.reviewerMembershipId) {
        await this.assertActiveMember(db, auth.tenantId, input.reviewerMembershipId, 'reviewer');
      }
      if (input.escalationMembershipId) {
        await this.assertActiveMember(
          db,
          auth.tenantId,
          input.escalationMembershipId,
          'escalation contact',
        );
      }

      const cal = await this.getTenantCalendar(db, auth.tenantId);
      const prevRes = await db.execute(sql`
        SELECT reviewer_membership_id, reminders_enabled
        FROM app.document_review_schedules
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
        LIMIT 1
      `);
      const prevSched = prevRes.rows[0] as
        { reviewer_membership_id: string | null; reminders_enabled: boolean } | undefined;

      const remindersJson =
        input.reminderDaysBefore !== undefined
          ? JSON.stringify(Array.from(new Set(input.reminderDaysBefore)).sort((a, b) => b - a))
          : null;

      await db.execute(sql`
        INSERT INTO app.document_review_schedules (
          tenant_id, document_id, reviewer_membership_id, escalation_membership_id,
          review_cycle_days, reminder_days_before, escalation_grace_days,
          reminders_enabled, updated_by_user_id, updated_at
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${documentId}::uuid,
          ${input.reviewerMembershipId ?? null}::uuid,
          ${input.escalationMembershipId ?? null}::uuid,
          ${input.reviewCycleDays ?? null}::integer,
          COALESCE(
            CASE WHEN ${remindersJson}::jsonb IS NOT NULL
              THEN ARRAY(SELECT (x)::integer FROM jsonb_array_elements_text(${remindersJson}::jsonb) AS x)
            END,
            ARRAY[30, 14, 7, 1]::integer[]
          ),
          ${input.escalationGraceDays ?? 7}::integer,
          ${input.remindersEnabled ?? true}::boolean,
          ${auth.actorUserId}::uuid,
          now()
        )
        ON CONFLICT (tenant_id, document_id) DO UPDATE SET
          reviewer_membership_id = CASE WHEN ${input.reviewerMembershipId !== undefined}::boolean THEN ${input.reviewerMembershipId ?? null}::uuid ELSE app.document_review_schedules.reviewer_membership_id END,
          escalation_membership_id = CASE WHEN ${input.escalationMembershipId !== undefined}::boolean THEN ${input.escalationMembershipId ?? null}::uuid ELSE app.document_review_schedules.escalation_membership_id END,
          review_cycle_days = CASE WHEN ${input.reviewCycleDays !== undefined}::boolean THEN ${input.reviewCycleDays ?? null}::integer ELSE app.document_review_schedules.review_cycle_days END,
          reminder_days_before = CASE WHEN ${remindersJson}::jsonb IS NOT NULL
            THEN ARRAY(SELECT (x)::integer FROM jsonb_array_elements_text(${remindersJson}::jsonb) AS x)
            ELSE app.document_review_schedules.reminder_days_before END,
          escalation_grace_days = COALESCE(${input.escalationGraceDays ?? null}::integer, app.document_review_schedules.escalation_grace_days),
          reminders_enabled = COALESCE(${input.remindersEnabled ?? null}::boolean, app.document_review_schedules.reminders_enabled),
          updated_by_user_id = ${auth.actorUserId}::uuid,
          updated_at = now()
      `);

      let restoredFromExpired = false;
      if (input.reviewDate !== undefined || input.expiryDate !== undefined) {
        const nextExpiryLocal =
          input.expiryDate !== undefined && input.expiryDate !== null
            ? toLocalDateString(input.expiryDate, cal.timezone)
            : null;
        const shouldRestore =
          doc.lifecycle_status === 'expired' &&
          input.expiryDate !== undefined &&
          (input.expiryDate === null ||
            (nextExpiryLocal !== null &&
              daysBetweenLocalDates(cal.todayLocalDate, nextExpiryLocal) >= 0));

        await db.execute(sql`
          UPDATE app.documents
          SET review_date = CASE WHEN ${input.reviewDate !== undefined}::boolean THEN ${input.reviewDate ?? null}::timestamptz ELSE review_date END,
              expiry_date = CASE WHEN ${input.expiryDate !== undefined}::boolean THEN ${input.expiryDate ?? null}::timestamptz ELSE expiry_date END,
              lifecycle_status = CASE WHEN ${shouldRestore}::boolean THEN 'effective' ELSE lifecycle_status END,
              updated_by_user_id = ${auth.actorUserId}::uuid,
              version = version + 1,
              updated_at = now()
          WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
        `);
        restoredFromExpired = shouldRestore;
      }

      if (restoredFromExpired) {
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.expiry.restored',
          targetEntityType: 'document',
          targetEntityId: documentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { next_expiry_date: input.expiryDate ?? null },
        });
      }

      const cancelReason = input.remindersEnabled === false ? 'reminders_disabled' : 'rescheduled';
      await cancelStaleReminders(db, auth.tenantId, documentId, cancelReason);

      const reviewerChanged =
        input.reviewerMembershipId !== undefined &&
        input.reviewerMembershipId !== (prevSched?.reviewer_membership_id ?? null);

      await db.execute(sql`
        INSERT INTO app.document_review_logs (
          tenant_id, document_id, action, actor_membership_id, target_membership_id,
          previous_review_date, next_review_date, notes
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${documentId}::uuid,
          ${reviewerChanged && input.reviewerMembershipId ? 'reviewer_assigned' : 'schedule_updated'}::text,
          ${auth.membershipId}::uuid,
          ${input.reviewerMembershipId ?? null}::uuid,
          ${doc.review_date ? new Date(doc.review_date).toISOString() : null}::timestamptz,
          ${input.reviewDate !== undefined ? input.reviewDate : doc.review_date ? new Date(doc.review_date).toISOString() : null}::timestamptz,
          ${input.notes ?? null}::text
        )
      `);

      if (reviewerChanged && input.reviewerMembershipId) {
        await enqueueDocumentNotification(db, {
          tenantId: auth.tenantId,
          recipientMembershipId: input.reviewerMembershipId,
          actorMembershipId: auth.membershipId,
          eventType: 'review.assigned',
          documentId,
          actionUrl: `/documents/${documentId}?tab=review`,
          dedupeKey: `rev:assign:${documentId}:${input.reviewerMembershipId}:${Date.now()}`,
        });
      }

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.review.schedule_updated',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          reviewer_membership_id: input.reviewerMembershipId,
          reminders_enabled: input.remindersEnabled,
          review_date: input.reviewDate,
          expiry_date: input.expiryDate,
        },
      });
    });

    return this.getDocumentReview(principal, documentId);
  }

  async completeReview(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: CompleteReviewInput,
  ): Promise<DocumentReviewDetail> {
    await this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      if (['archived', 'withdrawn', 'disposed'].includes(doc.lifecycle_status)) {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Cannot record a review for an archived or withdrawn document.',
        });
      }
      const schedRes = await db.execute(sql`
        SELECT reviewer_membership_id, review_cycle_days
        FROM app.document_review_schedules
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
        LIMIT 1
      `);
      const sched = schedRes.rows[0] as
        { reviewer_membership_id: string | null; review_cycle_days: number | null } | undefined;
      const canManage = this.canManageDoc(auth, doc);
      const isReviewer = sched?.reviewer_membership_id === auth.membershipId;
      if (!canManage && !isReviewer) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSION',
          message:
            'Only the owner, assigned reviewer or governance officer can complete this review.',
        });
      }

      const cal = await this.getTenantCalendar(db, auth.tenantId);
      const cycleDays = Number(sched?.review_cycle_days ?? cal.defaultReviewCycleDays);
      const nextReviewDate =
        input.nextReviewDate !== undefined
          ? input.nextReviewDate
          : input.useDefaultCycle && input.outcome !== 'marked_for_retirement'
            ? addDaysToLocalDateIso(cal.todayLocalDate, cycleDays)
            : null;

      await db.execute(sql`
        INSERT INTO app.document_review_schedules (
          tenant_id, document_id, last_reviewed_at, last_reviewed_by_membership_id,
          last_review_outcome, last_review_notes, updated_by_user_id, updated_at
        )
        VALUES (
          ${auth.tenantId}::uuid, ${documentId}::uuid, now(), ${auth.membershipId}::uuid,
          ${input.outcome}::text, ${input.notes}::text, ${auth.actorUserId}::uuid, now()
        )
        ON CONFLICT (tenant_id, document_id) DO UPDATE SET
          last_reviewed_at = now(),
          last_reviewed_by_membership_id = ${auth.membershipId}::uuid,
          last_review_outcome = ${input.outcome}::text,
          last_review_notes = ${input.notes}::text,
          updated_by_user_id = ${auth.actorUserId}::uuid,
          updated_at = now()
      `);

      // Never alter lifecycle_status during a periodic review; effective documents stay effective.
      if (!doc.approval_locked && nextReviewDate !== null) {
        await db.execute(sql`
          UPDATE app.documents
          SET review_date = ${nextReviewDate}::timestamptz,
              updated_by_user_id = ${auth.actorUserId}::uuid,
              version = version + 1,
              updated_at = now()
          WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
        `);
      }

      await cancelStaleReminders(db, auth.tenantId, documentId, 'rescheduled', {
        kinds: ['review_upcoming', 'review_overdue', 'review_escalation'],
      });

      await db.execute(sql`
        INSERT INTO app.document_review_logs (
          tenant_id, document_id, action, outcome, actor_membership_id,
          previous_review_date, next_review_date, notes
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${documentId}::uuid,
          'review_completed',
          ${input.outcome}::text,
          ${auth.membershipId}::uuid,
          ${doc.review_date ? new Date(doc.review_date).toISOString() : null}::timestamptz,
          ${nextReviewDate}::timestamptz,
          ${input.notes}::text
        )
      `);

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.review.completed',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { outcome: input.outcome, next_review_date: nextReviewDate },
      });
    });

    return this.getDocumentReview(principal, documentId);
  }

  async escalateReview(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: EscalateReviewInput,
  ): Promise<DocumentReviewDetail> {
    await this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      if (!this.canManageDoc(auth, doc)) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSION',
          message: 'You do not have permission to escalate this review.',
        });
      }
      const schedRes = await db.execute(sql`
        SELECT escalation_membership_id, schedule_generation
        FROM app.document_review_schedules
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
        LIMIT 1
      `);
      const sched = schedRes.rows[0] as
        { escalation_membership_id: string | null; schedule_generation: number } | undefined;

      let targetId = input.targetMembershipId ?? sched?.escalation_membership_id ?? null;
      if (!targetId) {
        const oversight = await db.execute(sql`
          SELECT a.membership_id
          FROM app.approval_authorities a
          JOIN app.tenant_memberships tm
            ON tm.tenant_id = a.tenant_id AND tm.id = a.membership_id AND tm.status = 'active'
          WHERE a.tenant_id = ${auth.tenantId}::uuid AND a.active AND a.oversight
          LIMIT 1
        `);
        targetId =
          (oversight.rows[0] as { membership_id?: string } | undefined)?.membership_id ?? null;
      }
      if (!targetId) {
        throw new BadRequestException({
          code: 'ESCALATION_TARGET_REQUIRED',
          message: 'Select an active escalation recipient.',
        });
      }
      await this.assertActiveMember(db, auth.tenantId, targetId, 'escalation recipient');

      await db.execute(sql`
        INSERT INTO app.document_review_schedules (
          tenant_id, document_id, last_escalated_at, updated_by_user_id, updated_at
        )
        VALUES (${auth.tenantId}::uuid, ${documentId}::uuid, now(), ${auth.actorUserId}::uuid, now())
        ON CONFLICT (tenant_id, document_id) DO UPDATE SET
          last_escalated_at = now(),
          updated_by_user_id = ${auth.actorUserId}::uuid,
          updated_at = now()
      `);

      await db.execute(sql`
        INSERT INTO app.document_review_logs (
          tenant_id, document_id, action, actor_membership_id, target_membership_id, notes
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${documentId}::uuid,
          'escalated',
          ${auth.membershipId}::uuid,
          ${targetId}::uuid,
          ${input.reason}::text
        )
      `);

      await enqueueDocumentNotification(db, {
        tenantId: auth.tenantId,
        recipientMembershipId: targetId,
        actorMembershipId: auth.membershipId,
        eventType: 'review.escalated',
        documentId,
        actionUrl: `/documents/${documentId}?tab=review`,
        dedupeKey: `rev:esc:${documentId}:${targetId}:${Date.now()}`,
      });

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.review.escalated',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { target_membership_id: targetId, reason: input.reason },
      });
    });

    return this.getDocumentReview(principal, documentId);
  }
}
