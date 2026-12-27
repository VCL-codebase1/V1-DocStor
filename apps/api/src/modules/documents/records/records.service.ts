import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateLegalHoldInput,
  CreateRetentionPolicyInput,
  DisposalActionInput,
  DisposalCertificateFileSnapshot,
  DisposalCertificateItem,
  DispositionAction,
  LegalHoldItem,
  LegalHoldScope,
  RecordsDocumentItem,
  RecordsListQuery,
  RecordsOverviewResponse,
  RetentionPolicyItem,
  RetentionTrigger,
  UpdateRetentionPolicyInput,
} from '@v1-docstor/contracts';
import {
  buildAuthorisedDocumentPredicate,
  dbGetDocumentById,
  dbRecordTenantAuditEvent,
  sql,
  sqlUuidArray,
  type DatabaseClient,
  type DbDocumentRow,
} from '@v1-docstor/database';
import { randomBytes } from 'node:crypto';
import type { AuthenticatedPrincipal } from '../../auth/auth.types.js';
import { enqueueDocumentNotification } from '../../notifications/notification-dispatch.js';
import {
  TenantScopeService,
  type TenantScopedAuthority,
} from '../../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from '../document-access.service.js';
import { cancelStaleReminders } from '../review-expiry/review-reminders.js';
import { toLocalDateString } from '../review-expiry/timezone-dates.js';
import { SupabaseStorageService } from '../supabase-storage.service.js';
import {
  evaluateDocumentRetention,
  resolveRetentionPolicy,
  type RetentionPolicyCandidate,
} from './retention-evaluator.js';

interface PolicyDbRow {
  id: string;
  name: string;
  description: string | null;
  company_id: string | null;
  company_name: string | null;
  category_id: string | null;
  category_code: string | null;
  category_name: string | null;
  retention_years: number;
  retention_months: number;
  trigger_event: string;
  disposition_action: string;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
}

interface HoldDbRow {
  id: string;
  title: string;
  reference_code: string;
  reason: string;
  scope_type: string;
  company_id: string | null;
  company_name: string | null;
  document_id: string | null;
  document_reference: string | null;
  document_title: string | null;
  status: string;
  placed_by_display_name: string;
  placed_at: Date | string;
  released_by_display_name: string | null;
  released_at: Date | string | null;
  release_reason: string | null;
}

interface RecordsDocRow {
  id: string;
  reference: string;
  title: string;
  lifecycle_status: string;
  ownership_scope: 'tenant' | 'company';
  company_id: string | null;
  company_name: string | null;
  category_id: string;
  category_code: string;
  category_name: string;
  classification_code: string;
  classification_label: string;
  owner_membership_id: string;
  owner_display_name: string;
  created_at: Date | string;
  updated_at: Date | string;
  expiry_date: Date | string | null;
  effective_at: Date | string | null;
  file_count: string;
  total_file_bytes: string;
}

@Injectable()
export class RecordsService {
  constructor(
    @Inject(TenantScopeService) private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService) private readonly access: DocumentAccessService,
    @Inject(SupabaseStorageService) private readonly storage: SupabaseStorageService,
  ) {}

  private assertAnyRecordManage(auth: TenantScopedAuthority): {
    tenantWide: boolean;
    companyIds: string[] | null;
  } {
    const tenantWide = this.scope.hasTenantPermission(auth, 'record:manage');
    if (tenantWide) return { tenantWide: true, companyIds: null };
    const companyIds = this.scope.getAuthorisedCompanyIdsFor(auth, 'record:manage') ?? [];
    if (companyIds.length === 0) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSION',
        message: 'You do not have permission to manage records, retention policies or legal holds.',
      });
    }
    return { tenantWide: false, companyIds };
  }

  private assertScopedRecordManage(
    auth: TenantScopedAuthority,
    ownershipScope: 'tenant' | 'company',
    companyId: string | null,
  ): void {
    const allowed = this.access.hasScopedDocumentPermission(auth, ownershipScope, companyId, null, [
      'record:manage',
    ]);
    if (!allowed) {
      throw new ForbiddenException({
        code: 'INSUFFICIENT_PERMISSION',
        message: 'You do not have record:manage permission for this scope.',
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

  private async getActiveHoldsForDocument(
    db: DatabaseClient,
    tenantId: string,
    documentId: string,
    companyId: string | null,
  ): Promise<Array<{ id: string; reference_code: string; title: string }>> {
    const res = await db.execute(sql`
      SELECT id, reference_code, title
      FROM app.legal_holds
      WHERE tenant_id = ${tenantId}::uuid
        AND status = 'active'
        AND (
          scope_type = 'tenant'
          OR (scope_type = 'company' AND company_id = ${companyId}::uuid)
          OR (scope_type = 'document' AND document_id = ${documentId}::uuid)
        )
    `);
    return res.rows as unknown as Array<{ id: string; reference_code: string; title: string }>;
  }

  private async getActivePolicyCandidates(
    db: DatabaseClient,
    tenantId: string,
  ): Promise<RetentionPolicyCandidate[]> {
    const res = await db.execute(sql`
      SELECT id, name, company_id, category_id, retention_years, retention_months,
             trigger_event, disposition_action
      FROM app.retention_policies
      WHERE tenant_id = ${tenantId}::uuid AND status = 'active'
    `);
    return (
      res.rows as unknown as Array<{
        id: string;
        name: string;
        company_id: string | null;
        category_id: string | null;
        retention_years: number;
        retention_months: number;
        trigger_event: string;
        disposition_action: string;
      }>
    ).map((r) => ({
      id: r.id,
      name: r.name,
      companyId: r.company_id,
      categoryId: r.category_id,
      retentionYears: Number(r.retention_years),
      retentionMonths: Number(r.retention_months),
      triggerEvent: r.trigger_event as RetentionTrigger,
      dispositionAction: r.disposition_action as DispositionAction,
    }));
  }

  private mapPolicy(r: PolicyDbRow): RetentionPolicyItem {
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      companyId: r.company_id,
      companyName: r.company_name,
      categoryId: r.category_id,
      categoryCode: r.category_code,
      categoryName: r.category_name,
      retentionYears: Number(r.retention_years),
      retentionMonths: Number(r.retention_months),
      triggerEvent: r.trigger_event as RetentionTrigger,
      dispositionAction: r.disposition_action as DispositionAction,
      status: r.status as 'active' | 'archived',
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  private mapHold(r: HoldDbRow): LegalHoldItem {
    return {
      id: r.id,
      title: r.title,
      referenceCode: r.reference_code,
      reason: r.reason,
      scopeType: r.scope_type as LegalHoldScope,
      companyId: r.company_id,
      companyName: r.company_name,
      documentId: r.document_id,
      documentReference: r.document_reference,
      documentTitle: r.document_title,
      status: r.status as 'active' | 'released',
      placedByDisplayName: r.placed_by_display_name,
      placedAt: new Date(r.placed_at).toISOString(),
      releasedByDisplayName: r.released_by_display_name,
      releasedAt: r.released_at ? new Date(r.released_at).toISOString() : null,
      releaseReason: r.release_reason,
    };
  }

  async getOverview(
    principal: AuthenticatedPrincipal,
    query: RecordsListQuery,
  ): Promise<RecordsOverviewResponse> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const manageScope = this.assertAnyRecordManage(auth);
      const tRes = await db.execute(sql`
        SELECT timezone FROM app.tenants WHERE id = ${auth.tenantId}::uuid LIMIT 1
      `);
      const timezone =
        (tRes.rows[0] as { timezone?: string } | undefined)?.timezone?.trim() || 'UTC';
      const todayLocalDate = toLocalDateString(new Date(), timezone);

      const { visibility } = await this.access.buildVisibilityContext(db, auth);
      const visPred = buildAuthorisedDocumentPredicate(visibility, 'd', 'cls');
      const policies = await this.getActivePolicyCandidates(db, auth.tenantId);

      const holdsRes = await db.execute(sql`
        SELECT id, reference_code, title, scope_type, company_id, document_id
        FROM app.legal_holds
        WHERE tenant_id = ${auth.tenantId}::uuid AND status = 'active'
      `);
      const activeHolds = holdsRes.rows as unknown as Array<{
        id: string;
        reference_code: string;
        title: string;
        scope_type: LegalHoldScope;
        company_id: string | null;
        document_id: string | null;
      }>;

      const search = query.search?.trim() ? `%${query.search.trim()}%` : null;
      const scopeCompanyFilter = manageScope.tenantWide
        ? sql`true`
        : sql`(d.company_id = ANY(${sqlUuidArray(manageScope.companyIds ?? [])}))`;

      const docsRes = await db.execute(sql`
        SELECT
          d.id, d.reference, d.title, d.lifecycle_status, d.ownership_scope,
          d.company_id, c.display_name AS company_name,
          d.category_id, cat.code AS category_code, cat.name AS category_name,
          cls.code AS classification_code, cls.label AS classification_label,
          d.owner_membership_id, owner_up.display_name AS owner_display_name,
          d.created_at, d.updated_at, d.expiry_date,
          (
            SELECT v.created_at FROM app.document_versions v
            WHERE v.tenant_id = d.tenant_id AND v.id = d.effective_version_id
            LIMIT 1
          ) AS effective_at,
          (
            SELECT count(*)::text FROM app.document_files f
            WHERE f.tenant_id = d.tenant_id AND f.document_id = d.id
          ) AS file_count,
          (
            SELECT COALESCE(SUM(COALESCE(f.actual_size_bytes, f.declared_size_bytes)), 0)::text
            FROM app.document_files f
            WHERE f.tenant_id = d.tenant_id AND f.document_id = d.id
          ) AS total_file_bytes
        FROM app.documents d
        JOIN app.document_categories cat ON cat.tenant_id = d.tenant_id AND cat.id = d.category_id
        JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        JOIN app.tenant_memberships owner_tm ON owner_tm.tenant_id = d.tenant_id AND owner_tm.id = d.owner_membership_id
        JOIN app.user_profiles owner_up ON owner_up.id = owner_tm.user_profile_id
        LEFT JOIN app.companies c ON c.tenant_id = d.tenant_id AND c.id = d.company_id
        WHERE d.tenant_id = ${auth.tenantId}::uuid
          AND ${visPred}
          AND ${scopeCompanyFilter}
          AND (${query.companyId ?? null}::uuid IS NULL OR d.company_id = ${query.companyId ?? null}::uuid)
          AND (${search}::text IS NULL OR d.title ILIKE ${search}::text OR d.reference ILIKE ${search}::text)
        ORDER BY d.updated_at DESC, d.reference ASC
      `);

      const allItems: RecordsDocumentItem[] = (docsRes.rows as unknown as RecordsDocRow[]).map(
        (row) => {
          const matchingHolds = activeHolds.filter(
            (h) =>
              h.scope_type === 'tenant' ||
              (h.scope_type === 'company' && h.company_id === row.company_id) ||
              (h.scope_type === 'document' && h.document_id === row.id),
          );
          const evalRes = evaluateDocumentRetention(
            {
              lifecycleStatus: row.lifecycle_status,
              companyId: row.company_id,
              categoryId: row.category_id,
              createdAt: row.created_at,
              effectiveAt: row.effective_at,
              expiryDate: row.expiry_date,
              updatedAt: row.updated_at,
              activeHoldCount: matchingHolds.length,
            },
            policies,
            timezone,
            todayLocalDate,
          );
          const hasHold = matchingHolds.length > 0;
          const canManageDoc = this.access.hasScopedDocumentPermission(
            auth,
            row.ownership_scope,
            row.company_id,
            null,
            ['record:manage'],
          );
          return {
            documentId: row.id,
            reference: row.reference,
            title: row.title,
            lifecycleStatus: row.lifecycle_status,
            ownershipScope: row.ownership_scope,
            companyId: row.company_id,
            companyName: row.company_name,
            categoryCode: row.category_code,
            categoryName: row.category_name,
            classificationCode: row.classification_code,
            classificationLabel: row.classification_label,
            ownerDisplayName: row.owner_display_name,
            ...evalRes,
            activeHoldCount: matchingHolds.length,
            activeHoldLabels: matchingHolds.map((h) => `${h.reference_code}: ${h.title}`),
            totalFileBytes: Number(row.total_file_bytes ?? 0),
            fileCount: Number(row.file_count ?? 0),
            canQueueDisposal:
              canManageDoc && !hasHold && ['archived', 'expired'].includes(row.lifecycle_status),
            canCancelDisposal: canManageDoc && row.lifecycle_status === 'pending_disposal',
            canExecuteDisposal:
              canManageDoc && !hasHold && row.lifecycle_status === 'pending_disposal',
            canApplyHold: canManageDoc && row.lifecycle_status !== 'disposed',
          };
        },
      );

      const summary = {
        archivedCount: allItems.filter((i) => i.lifecycleStatus === 'archived').length,
        eligibleForDisposalCount: allItems.filter((i) => i.isEligibleForDisposal).length,
        pendingDisposalCount: allItems.filter((i) => i.lifecycleStatus === 'pending_disposal')
          .length,
        onHoldCount: allItems.filter((i) => i.activeHoldCount > 0).length,
        disposedCount: allItems.filter((i) => i.lifecycleStatus === 'disposed').length,
        activePoliciesCount: policies.length,
        activeHoldsCount: activeHolds.length,
      };

      const filtered = allItems.filter((item) => {
        if (query.tab === 'archived') return item.lifecycleStatus === 'archived';
        if (query.tab === 'eligible_for_disposal') return item.isEligibleForDisposal;
        if (query.tab === 'pending_disposal') return item.lifecycleStatus === 'pending_disposal';
        if (query.tab === 'on_hold') return item.activeHoldCount > 0;
        if (query.tab === 'disposed') return item.lifecycleStatus === 'disposed';
        return (
          ['archived', 'expired', 'pending_disposal', 'disposed'].includes(item.lifecycleStatus) ||
          item.activeHoldCount > 0
        );
      });

      const offset = (query.page - 1) * query.pageSize;
      return {
        timezone,
        todayLocalDate,
        summary,
        items: filtered.slice(offset, offset + query.pageSize),
        total: filtered.length,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async listRetentionPolicies(principal: AuthenticatedPrincipal): Promise<RetentionPolicyItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const manageScope = this.assertAnyRecordManage(auth);
      const filter = manageScope.tenantWide
        ? sql`true`
        : sql`(rp.company_id IS NULL OR rp.company_id = ANY(${sqlUuidArray(manageScope.companyIds ?? [])}))`;
      const res = await db.execute(sql`
        SELECT rp.*, c.display_name AS company_name, cat.code AS category_code, cat.name AS category_name
        FROM app.retention_policies rp
        LEFT JOIN app.companies c ON c.tenant_id = rp.tenant_id AND c.id = rp.company_id
        LEFT JOIN app.document_categories cat ON cat.tenant_id = rp.tenant_id AND cat.id = rp.category_id
        WHERE rp.tenant_id = ${auth.tenantId}::uuid
          AND ${filter}
        ORDER BY rp.status ASC, (rp.company_id IS NOT NULL) DESC, (rp.category_id IS NOT NULL) DESC, rp.name ASC
      `);
      return (res.rows as unknown as PolicyDbRow[]).map((r) => this.mapPolicy(r));
    });
  }

  async createRetentionPolicy(
    principal: AuthenticatedPrincipal,
    input: CreateRetentionPolicyInput,
  ): Promise<RetentionPolicyItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      this.assertScopedRecordManage(
        auth,
        input.companyId ? 'company' : 'tenant',
        input.companyId ?? null,
      );

      const dup = await db.execute(sql`
        SELECT 1 FROM app.retention_policies
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND status = 'active'
          AND company_id IS NOT DISTINCT FROM ${input.companyId ?? null}::uuid
          AND category_id IS NOT DISTINCT FROM ${input.categoryId ?? null}::uuid
        LIMIT 1
      `);
      if (dup.rows.length > 0) {
        throw new ConflictException({
          code: 'DUPLICATE_POLICY',
          message: 'An active retention policy already exists for this company and category scope.',
        });
      }

      const ins = await db.execute(sql`
        INSERT INTO app.retention_policies (
          tenant_id, name, description, company_id, category_id,
          retention_years, retention_months, trigger_event, disposition_action,
          created_by_user_id, updated_by_user_id
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${input.name}::text,
          ${input.description ?? null}::text,
          ${input.companyId ?? null}::uuid,
          ${input.categoryId ?? null}::uuid,
          ${input.retentionYears}::integer,
          ${input.retentionMonths}::integer,
          ${input.triggerEvent}::text,
          ${input.dispositionAction}::text,
          ${auth.actorUserId}::uuid,
          ${auth.actorUserId}::uuid
        )
        RETURNING id
      `);
      const id = String((ins.rows[0] as { id: string }).id);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.policy.created',
        targetEntityType: 'retention_policy',
        targetEntityId: id,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { name: input.name, company_id: input.companyId, category_id: input.categoryId },
      });

      const res = await db.execute(sql`
        SELECT rp.*, c.display_name AS company_name, cat.code AS category_code, cat.name AS category_name
        FROM app.retention_policies rp
        LEFT JOIN app.companies c ON c.tenant_id = rp.tenant_id AND c.id = rp.company_id
        LEFT JOIN app.document_categories cat ON cat.tenant_id = rp.tenant_id AND cat.id = rp.category_id
        WHERE rp.tenant_id = ${auth.tenantId}::uuid AND rp.id = ${id}::uuid
        LIMIT 1
      `);
      return this.mapPolicy(res.rows[0] as unknown as PolicyDbRow);
    });
  }

  async updateRetentionPolicy(
    principal: AuthenticatedPrincipal,
    policyId: string,
    input: UpdateRetentionPolicyInput,
  ): Promise<RetentionPolicyItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const existingRes = await db.execute(sql`
        SELECT id, company_id, status FROM app.retention_policies
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${policyId}::uuid
        LIMIT 1
      `);
      const existing = existingRes.rows[0] as
        { id: string; company_id: string | null; status: string } | undefined;
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Retention policy not found.' });
      }
      this.assertScopedRecordManage(
        auth,
        existing.company_id ? 'company' : 'tenant',
        existing.company_id,
      );

      await db.execute(sql`
        UPDATE app.retention_policies
        SET name = COALESCE(${input.name ?? null}::text, name),
            description = CASE WHEN ${input.description !== undefined}::boolean THEN ${input.description ?? null}::text ELSE description END,
            retention_years = COALESCE(${input.retentionYears ?? null}::integer, retention_years),
            retention_months = COALESCE(${input.retentionMonths ?? null}::integer, retention_months),
            trigger_event = COALESCE(${input.triggerEvent ?? null}::text, trigger_event),
            disposition_action = COALESCE(${input.dispositionAction ?? null}::text, disposition_action),
            updated_by_user_id = ${auth.actorUserId}::uuid,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${policyId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.policy.updated',
        targetEntityType: 'retention_policy',
        targetEntityId: policyId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { ...input },
      });

      const res = await db.execute(sql`
        SELECT rp.*, c.display_name AS company_name, cat.code AS category_code, cat.name AS category_name
        FROM app.retention_policies rp
        LEFT JOIN app.companies c ON c.tenant_id = rp.tenant_id AND c.id = rp.company_id
        LEFT JOIN app.document_categories cat ON cat.tenant_id = rp.tenant_id AND cat.id = rp.category_id
        WHERE rp.tenant_id = ${auth.tenantId}::uuid AND rp.id = ${policyId}::uuid
        LIMIT 1
      `);
      return this.mapPolicy(res.rows[0] as unknown as PolicyDbRow);
    });
  }

  async archiveRetentionPolicy(
    principal: AuthenticatedPrincipal,
    policyId: string,
    reason: string,
  ): Promise<{ ok: true }> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const existingRes = await db.execute(sql`
        SELECT id, company_id FROM app.retention_policies
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${policyId}::uuid
        LIMIT 1
      `);
      const existing = existingRes.rows[0] as { id: string; company_id: string | null } | undefined;
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Retention policy not found.' });
      }
      this.assertScopedRecordManage(
        auth,
        existing.company_id ? 'company' : 'tenant',
        existing.company_id,
      );

      await db.execute(sql`
        UPDATE app.retention_policies
        SET status = 'archived', updated_by_user_id = ${auth.actorUserId}::uuid, updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${policyId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.policy.archived',
        targetEntityType: 'retention_policy',
        targetEntityId: policyId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason },
      });
      return { ok: true };
    });
  }

  async listLegalHolds(principal: AuthenticatedPrincipal): Promise<LegalHoldItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const manageScope = this.assertAnyRecordManage(auth);
      const filter = manageScope.tenantWide
        ? sql`true`
        : sql`(lh.scope_type = 'tenant' OR lh.company_id = ANY(${sqlUuidArray(manageScope.companyIds ?? [])}))`;
      const res = await db.execute(sql`
        SELECT lh.*,
               c.display_name AS company_name,
               d.reference AS document_reference,
               d.title AS document_title,
               placed_up.display_name AS placed_by_display_name,
               rel_up.display_name AS released_by_display_name
        FROM app.legal_holds lh
        JOIN app.user_profiles placed_up ON placed_up.id = lh.placed_by_user_id
        LEFT JOIN app.user_profiles rel_up ON rel_up.id = lh.released_by_user_id
        LEFT JOIN app.companies c ON c.tenant_id = lh.tenant_id AND c.id = lh.company_id
        LEFT JOIN app.documents d ON d.tenant_id = lh.tenant_id AND d.id = lh.document_id
        WHERE lh.tenant_id = ${auth.tenantId}::uuid
          AND ${filter}
        ORDER BY lh.status ASC, lh.placed_at DESC
      `);
      return (res.rows as unknown as HoldDbRow[]).map((r) => this.mapHold(r));
    });
  }

  async createLegalHold(
    principal: AuthenticatedPrincipal,
    input: CreateLegalHoldInput,
  ): Promise<LegalHoldItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      this.assertAnyRecordManage(auth);
      // Resolve the target in this tenant before authorising it. The requester cannot
      // substitute their own company for the company that owns a document.
      const result = await db.execute(sql`
        SELECT 'tenant'::text AS scope_type, NULL::uuid AS company_id, NULL::uuid AS document_id
        WHERE ${input.scopeType}::text = 'tenant'
          AND ${input.companyId ?? null}::uuid IS NULL AND ${input.documentId ?? null}::uuid IS NULL
        UNION ALL
        SELECT 'company', c.id, NULL::uuid
        FROM app.companies c
        WHERE c.tenant_id = ${auth.tenantId}::uuid AND c.id = ${input.companyId ?? null}::uuid
          AND ${input.scopeType}::text = 'company' AND ${input.documentId ?? null}::uuid IS NULL
        UNION ALL
        SELECT 'document', d.company_id, d.id
        FROM app.documents d
        WHERE d.tenant_id = ${auth.tenantId}::uuid AND d.id = ${input.documentId ?? null}::uuid
          AND ${input.scopeType}::text = 'document'
          AND (${input.companyId ?? null}::uuid IS NULL OR d.company_id = ${input.companyId ?? null}::uuid)
      `);
      const target = result.rows[0] as
        Pick<HoldDbRow, 'scope_type' | 'company_id' | 'document_id'> | undefined;
      if (!target) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Legal hold target not found.' });
      }
      this.assertScopedRecordManage(
        auth,
        target.company_id ? 'company' : 'tenant',
        target.company_id,
      );
      const doc = target.document_id
        ? await this.loadAuthorisedDoc(db, auth, target.document_id)
        : null;
      const targetDocOwnerMembershipId = doc?.owner_membership_id;

      const dup = await db.execute(sql`
        SELECT 1 FROM app.legal_holds
        WHERE tenant_id = ${auth.tenantId}::uuid AND reference_code = ${input.referenceCode}::text
        LIMIT 1
      `);
      if (dup.rows.length > 0) {
        throw new ConflictException({
          code: 'DUPLICATE_HOLD_REFERENCE',
          message: 'A legal hold with this reference code already exists.',
        });
      }

      const ins = await db.execute(sql`
        INSERT INTO app.legal_holds (
          tenant_id, title, reference_code, reason, scope_type, company_id, document_id,
          placed_by_user_id
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${input.title}::text,
          ${input.referenceCode}::text,
          ${input.reason}::text,
          ${target.scope_type}::text,
          ${target.scope_type === 'company' ? target.company_id : null}::uuid,
          ${target.document_id}::uuid,
          ${auth.actorUserId}::uuid
        )
        RETURNING id
      `);
      const id = String((ins.rows[0] as { id: string }).id);

      if (target.document_id && targetDocOwnerMembershipId) {
        await enqueueDocumentNotification(db, {
          tenantId: auth.tenantId,
          recipientMembershipId: targetDocOwnerMembershipId,
          actorMembershipId: auth.membershipId,
          eventType: 'records.hold_applied',
          documentId: target.document_id,
          actionUrl: `/documents/${target.document_id}`,
          dedupeKey: `hold:apply:${id}:${targetDocOwnerMembershipId}`,
        });
      }

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.hold.applied',
        targetEntityType: target.scope_type === 'document' ? 'document' : 'legal_hold',
        targetEntityId: target.document_id ?? id,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          hold_id: id,
          reference_code: input.referenceCode,
          scope_type: target.scope_type,
          company_id: target.company_id,
          reason: input.reason,
        },
      });

      const res = await db.execute(sql`
        SELECT lh.*,
               c.display_name AS company_name,
               d.reference AS document_reference,
               d.title AS document_title,
               placed_up.display_name AS placed_by_display_name,
               rel_up.display_name AS released_by_display_name
        FROM app.legal_holds lh
        JOIN app.user_profiles placed_up ON placed_up.id = lh.placed_by_user_id
        LEFT JOIN app.user_profiles rel_up ON rel_up.id = lh.released_by_user_id
        LEFT JOIN app.companies c ON c.tenant_id = lh.tenant_id AND c.id = lh.company_id
        LEFT JOIN app.documents d ON d.tenant_id = lh.tenant_id AND d.id = lh.document_id
        WHERE lh.tenant_id = ${auth.tenantId}::uuid AND lh.id = ${id}::uuid
        LIMIT 1
      `);
      return this.mapHold(res.rows[0] as unknown as HoldDbRow);
    });
  }

  async releaseLegalHold(
    principal: AuthenticatedPrincipal,
    holdId: string,
    releaseReason: string,
  ): Promise<LegalHoldItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const existingRes = await db.execute(sql`
        SELECT id, scope_type, company_id, document_id, status, reference_code
        FROM app.legal_holds
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${holdId}::uuid
        LIMIT 1
      `);
      const existing = existingRes.rows[0] as
        | {
            id: string;
            scope_type: LegalHoldScope;
            company_id: string | null;
            document_id: string | null;
            status: string;
            reference_code: string;
          }
        | undefined;
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Legal hold not found.' });
      }
      if (existing.status !== 'active') {
        throw new ConflictException({
          code: 'HOLD_ALREADY_RELEASED',
          message: 'This legal hold has already been released.',
        });
      }

      if (existing.scope_type === 'tenant') {
        this.assertScopedRecordManage(auth, 'tenant', null);
      } else if (existing.scope_type === 'company') {
        this.assertScopedRecordManage(auth, 'company', existing.company_id);
      } else if (existing.document_id) {
        const doc = await this.loadAuthorisedDoc(db, auth, existing.document_id);
        this.assertScopedRecordManage(auth, doc.ownership_scope, doc.company_id);
        await enqueueDocumentNotification(db, {
          tenantId: auth.tenantId,
          recipientMembershipId: doc.owner_membership_id,
          actorMembershipId: auth.membershipId,
          eventType: 'records.hold_released',
          documentId: existing.document_id,
          actionUrl: `/documents/${existing.document_id}`,
          dedupeKey: `hold:release:${holdId}:${doc.owner_membership_id}`,
        });
      }

      await db.execute(sql`
        UPDATE app.legal_holds
        SET status = 'released',
            released_by_user_id = ${auth.actorUserId}::uuid,
            released_at = now(),
            release_reason = ${releaseReason}::text
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${holdId}::uuid
      `);

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.hold.released',
        targetEntityType: existing.document_id ? 'document' : 'legal_hold',
        targetEntityId: existing.document_id ?? holdId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { hold_id: holdId, reference_code: existing.reference_code, releaseReason },
      });

      const res = await db.execute(sql`
        SELECT lh.*,
               c.display_name AS company_name,
               d.reference AS document_reference,
               d.title AS document_title,
               placed_up.display_name AS placed_by_display_name,
               rel_up.display_name AS released_by_display_name
        FROM app.legal_holds lh
        JOIN app.user_profiles placed_up ON placed_up.id = lh.placed_by_user_id
        LEFT JOIN app.user_profiles rel_up ON rel_up.id = lh.released_by_user_id
        LEFT JOIN app.companies c ON c.tenant_id = lh.tenant_id AND c.id = lh.company_id
        LEFT JOIN app.documents d ON d.tenant_id = lh.tenant_id AND d.id = lh.document_id
        WHERE lh.tenant_id = ${auth.tenantId}::uuid AND lh.id = ${holdId}::uuid
        LIMIT 1
      `);
      return this.mapHold(res.rows[0] as unknown as HoldDbRow);
    });
  }

  async queueForDisposal(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: DisposalActionInput,
  ): Promise<{ documentId: string; lifecycleStatus: 'pending_disposal' }> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      this.assertScopedRecordManage(auth, doc.ownership_scope, doc.company_id);

      if (!['archived', 'expired'].includes(doc.lifecycle_status)) {
        throw new BadRequestException({
          code: 'INVALID_LIFECYCLE',
          message: 'Only archived or expired documents can be queued for disposal.',
        });
      }

      const holds = await this.getActiveHoldsForDocument(
        db,
        auth.tenantId,
        documentId,
        doc.company_id,
      );
      if (holds.length > 0) {
        throw new ConflictException({
          code: 'LEGAL_HOLD_ACTIVE',
          message: `Document is protected by active legal hold (${holds[0]!.reference_code}). Release the hold before disposal.`,
        });
      }

      await db.execute(sql`
        UPDATE app.documents
        SET lifecycle_status = 'pending_disposal',
            updated_by_user_id = ${auth.actorUserId}::uuid,
            version = version + 1,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
      `);

      await enqueueDocumentNotification(db, {
        tenantId: auth.tenantId,
        recipientMembershipId: doc.owner_membership_id,
        actorMembershipId: auth.membershipId,
        eventType: 'records.disposal_queued',
        documentId,
        actionUrl: `/governance/records`,
        dedupeKey: `disp:queue:${documentId}:${Date.now()}`,
      });

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.disposal.queued',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason: input.reason, previous_status: doc.lifecycle_status },
      });
      return { documentId, lifecycleStatus: 'pending_disposal' };
    });
  }

  async cancelDisposal(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: DisposalActionInput,
  ): Promise<{ documentId: string; lifecycleStatus: 'archived' }> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      this.assertScopedRecordManage(auth, doc.ownership_scope, doc.company_id);

      if (doc.lifecycle_status !== 'pending_disposal') {
        throw new BadRequestException({
          code: 'INVALID_LIFECYCLE',
          message: 'Only records pending disposal can be returned to archive.',
        });
      }

      await db.execute(sql`
        UPDATE app.documents
        SET lifecycle_status = 'archived',
            updated_by_user_id = ${auth.actorUserId}::uuid,
            version = version + 1,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.disposal.cancelled',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason: input.reason },
      });
      return { documentId, lifecycleStatus: 'archived' };
    });
  }

  async executeDisposal(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: DisposalActionInput,
  ): Promise<DisposalCertificateItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const doc = await this.loadAuthorisedDoc(db, auth, documentId);
      this.assertScopedRecordManage(auth, doc.ownership_scope, doc.company_id);

      if (doc.lifecycle_status !== 'pending_disposal') {
        throw new BadRequestException({
          code: 'INVALID_LIFECYCLE',
          message: 'Queue the record for disposal before executing final destruction.',
        });
      }

      const holds = await this.getActiveHoldsForDocument(
        db,
        auth.tenantId,
        documentId,
        doc.company_id,
      );
      if (holds.length > 0) {
        throw new ConflictException({
          code: 'LEGAL_HOLD_ACTIVE',
          message: `Cannot dispose: document is protected by active legal hold (${holds[0]!.reference_code}).`,
        });
      }

      const policies = await this.getActivePolicyCandidates(db, auth.tenantId);
      const matchedPolicy = resolveRetentionPolicy(policies, doc.company_id, doc.category_id);

      const filesRes = await db.execute(sql`
        SELECT id, bucket_name, object_key, original_filename, sha256_checksum,
               COALESCE(actual_size_bytes, declared_size_bytes)::text AS size_bytes
        FROM app.document_files
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
      `);
      const files = filesRes.rows as unknown as Array<{
        id: string;
        bucket_name: string;
        object_key: string;
        original_filename: string;
        sha256_checksum: string | null;
        size_bytes: string;
      }>;

      const fileChecksums: DisposalCertificateFileSnapshot[] = [];
      let bytesFreed = 0;

      for (const f of files) {
        const size = Number(f.size_bytes ?? 0);
        bytesFreed += size;
        fileChecksums.push({
          fileId: f.id,
          originalFilename: f.original_filename,
          sha256Checksum: f.sha256_checksum,
          sizeBytes: size,
        });
        if (this.storage.isConfigured()) {
          await this.storage.deleteObject(f.bucket_name, f.object_key);
        }
      }

      const year = new Date().getUTCFullYear();
      const certNumber = `CERT-${year}-${randomBytes(3).toString('hex').toUpperCase()}`;

      await db.execute(sql`
        UPDATE app.documents
        SET lifecycle_status = 'disposed',
            updated_by_user_id = ${auth.actorUserId}::uuid,
            version = version + 1,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
      `);

      if (bytesFreed > 0) {
        await db.execute(sql`
          UPDATE app.tenant_storage_usage
          SET used_bytes = GREATEST(0, used_bytes - ${bytesFreed}::bigint),
              updated_at = now()
          WHERE tenant_id = ${auth.tenantId}::uuid
        `);
      }

      await cancelStaleReminders(db, auth.tenantId, documentId, 'archived');
      await db.execute(sql`
        DELETE FROM app.document_content_chunks
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
      `);
      await db.execute(sql`
        DELETE FROM app.document_ai_artifacts
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
      `);

      const certIns = await db.execute(sql`
        INSERT INTO app.disposal_certificates (
          tenant_id, certificate_number, document_id, document_reference, document_title,
          company_id, policy_id, policy_name, disposed_by_user_id, disposal_reason,
          files_deleted_count, bytes_freed, file_checksums
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${certNumber}::text,
          ${documentId}::uuid,
          ${doc.reference}::text,
          ${doc.title}::text,
          ${doc.company_id}::uuid,
          ${matchedPolicy?.id ?? null}::uuid,
          ${matchedPolicy?.name ?? null}::text,
          ${auth.actorUserId}::uuid,
          ${input.reason}::text,
          ${files.length}::integer,
          ${bytesFreed}::bigint,
          ${JSON.stringify(fileChecksums)}::jsonb
        )
        RETURNING id, disposed_at
      `);
      const certRow = certIns.rows[0] as { id: string; disposed_at: Date | string };

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'records.document.disposed',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          certificate_number: certNumber,
          files_deleted_count: files.length,
          bytes_freed: bytesFreed,
          reason: input.reason,
        },
      });

      return {
        id: certRow.id,
        certificateNumber: certNumber,
        documentId,
        documentReference: doc.reference,
        documentTitle: doc.title,
        companyId: doc.company_id,
        companyName: doc.company_name,
        policyName: matchedPolicy?.name ?? null,
        disposedByDisplayName: principal.identity.displayName,
        disposalReason: input.reason,
        filesDeletedCount: files.length,
        bytesFreed,
        fileChecksums,
        disposedAt: new Date(certRow.disposed_at).toISOString(),
      };
    });
  }

  async listDisposalCertificates(
    principal: AuthenticatedPrincipal,
  ): Promise<DisposalCertificateItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const manageScope = this.assertAnyRecordManage(auth);
      const filter = manageScope.tenantWide
        ? sql`true`
        : sql`(dc.company_id = ANY(${sqlUuidArray(manageScope.companyIds ?? [])}))`;
      const res = await db.execute(sql`
        SELECT dc.*, c.display_name AS company_name, up.display_name AS disposed_by_display_name
        FROM app.disposal_certificates dc
        JOIN app.user_profiles up ON up.id = dc.disposed_by_user_id
        LEFT JOIN app.companies c ON c.tenant_id = dc.tenant_id AND c.id = dc.company_id
        WHERE dc.tenant_id = ${auth.tenantId}::uuid
          AND ${filter}
        ORDER BY dc.disposed_at DESC
      `);
      return (
        res.rows as unknown as Array<{
          id: string;
          certificate_number: string;
          document_id: string;
          document_reference: string;
          document_title: string;
          company_id: string | null;
          company_name: string | null;
          policy_name: string | null;
          disposed_by_display_name: string;
          disposal_reason: string;
          files_deleted_count: number;
          bytes_freed: string;
          file_checksums: DisposalCertificateFileSnapshot[];
          disposed_at: Date | string;
        }>
      ).map((r) => ({
        id: r.id,
        certificateNumber: r.certificate_number,
        documentId: r.document_id,
        documentReference: r.document_reference,
        documentTitle: r.document_title,
        companyId: r.company_id,
        companyName: r.company_name,
        policyName: r.policy_name,
        disposedByDisplayName: r.disposed_by_display_name,
        disposalReason: r.disposal_reason,
        filesDeletedCount: Number(r.files_deleted_count),
        bytesFreed: Number(r.bytes_freed),
        fileChecksums: r.file_checksums ?? [],
        disposedAt: new Date(r.disposed_at).toISOString(),
      }));
    });
  }
}
