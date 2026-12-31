import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CreateDocumentVersionInput,
  DocumentDetailItem,
  DocumentListQuery,
  MoveDocumentsInput,
  ArchiveDocumentsInput,
  ShareDocumentsInput,
  DocumentMemberOption,
  DocumentSummaryItem,
  DocumentVersionItem,
  PaginatedResponse,
  RegisterDocumentInput,
  UpdateDocumentInput,
} from '@v1-docstor/contracts';
import {
  dbAllocateDocumentNumber,
  dbGetDocumentById,
  dbGetDocumentNumberingConfig,
  dbGetLibraryById,
  dbGetMemberEffectiveClearanceRank,
  dbListAuthorisedDocuments,
  dbTouchPersonalDocument,
  dbListDocumentFiles,
  dbListDocumentVersions,
  dbListTenantDocumentAuditEvents,
  dbRecordTenantAuditEvent,
  sql,
  sqlTextArray,
  sqlUuidArray,
  type DbAuditEventRow,
  type DbDocumentRow,
} from '@v1-docstor/database';
import type { ApiEnv } from '../../config/env.schema.js';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from './document-access.service.js';
import {
  mapDocumentFileRow,
  mapDocumentRow,
  translateDocumentDbError,
} from './document-mappers.js';

import { documentActions, applyBatch } from './document-batches.js';
import { canBrowseLocation, canMoveDocument, moveInTransaction } from './document-moves.js';
import { cancelStaleReminders } from './review-expiry/review-reminders.js';
@Injectable()
export class DocumentsService {
  private readonly stepUpMaxAgeMs: number;

  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService)
    private readonly access: DocumentAccessService,
    @Inject(ConfigService)
    configService: ConfigService<ApiEnv, true>,
  ) {
    this.stepUpMaxAgeMs = configService.get('STEP_UP_MAX_AGE_MINUTES', { infer: true }) * 60 * 1000;
  }

  async listDocumentMemberOptions(
    principal: AuthenticatedPrincipal,
    query: { companyId?: string; search?: string } = {},
  ): Promise<DocumentMemberOption[]> {
    const LOOKUP_PERMS = [
      'document:create',
      'document:update',
      'document:access_grant',
      'document:access_revoke',
      'document:clearance_manage',
      'document:clearance_read',
      'membership:read',
    ];
    return this.scope.runInTenant(principal, async (db, auth) => {
      const hasTenantScope = this.scope.hasTenantPermission(auth, ...LOOKUP_PERMS);
      let allowedCompanyIds: string[] | null = null;

      if (!hasTenantScope) {
        const companyIds = new Set<string>(
          this.scope.getAuthorisedCompanyIdsFor(auth, ...LOOKUP_PERMS) ?? [],
        );
        const deptIds = Object.entries(auth.scoped.departmentPermissions)
          .filter(([, perms]) => perms.some((p) => LOOKUP_PERMS.includes(p)))
          .map(([did]) => did);
        if (deptIds.length > 0) {
          const deptRes = await db.execute(sql`
            SELECT DISTINCT company_id FROM app.departments
            WHERE tenant_id = ${auth.tenantId}::uuid
              AND company_id IS NOT NULL AND id = ANY(${sqlUuidArray(deptIds)})
          `);
          for (const row of deptRes.rows as unknown as Array<{ company_id: string }>) {
            companyIds.add(row.company_id);
          }
        }
        if (companyIds.size === 0) {
          throw new ForbiddenException({
            code: 'INSUFFICIENT_PERMISSION',
            message: 'You do not have permission to list eligible document members.',
          });
        }
        allowedCompanyIds = Array.from(companyIds);
      }

      const pattern = query.search ? `%${query.search}%` : null;
      const scopeFilter =
        allowedCompanyIds === null
          ? sql`true`
          : sql`(
              tm.user_profile_id = ${auth.actorUserId}::uuid
              OR EXISTS (
                SELECT 1 FROM app.company_memberships cm
                WHERE cm.tenant_id = tm.tenant_id
                  AND cm.tenant_membership_id = tm.id
                  AND cm.status = 'active'
                  AND cm.company_id = ANY(${sqlUuidArray(allowedCompanyIds)})
              )
            )`;

      const res = await db.execute(sql`
        SELECT
          tm.id,
          up.display_name,
          tm.job_title
        FROM app.tenant_memberships tm
        INNER JOIN app.user_profiles up ON up.id = tm.user_profile_id
        WHERE tm.tenant_id = ${auth.tenantId}::uuid
          AND tm.status = 'active'
          AND up.status = 'active'
          AND ${scopeFilter}
          AND (
            ${query.companyId ?? null}::uuid IS NULL
            OR EXISTS (
              SELECT 1 FROM app.company_memberships cm2
              WHERE cm2.tenant_id = tm.tenant_id
                AND cm2.tenant_membership_id = tm.id
                AND cm2.company_id = ${query.companyId ?? null}::uuid
                AND cm2.status = 'active'
            )
          )
          AND (
            ${pattern}::text IS NULL
            OR up.display_name ILIKE ${pattern}::text
            OR COALESCE(tm.job_title, '') ILIKE ${pattern}::text
          )
        ORDER BY up.display_name ASC
        LIMIT 200
      `);

      return (
        res.rows as unknown as Array<{
          id: string;
          display_name: string;
          job_title: string | null;
        }>
      ).map((row) => ({
        id: row.id,
        displayName: row.display_name,
        jobTitle: row.job_title,
        status: 'active' as const,
      }));
    });
  }

  async shareDocuments(principal: AuthenticatedPrincipal, input: ShareDocumentsInput) {
    return this.scope.runInTenant(principal, (db, auth) =>
      applyBatch(db, auth, this.access, input),
    );
  }
  async archiveDocuments(principal: AuthenticatedPrincipal, input: ArchiveDocumentsInput) {
    return this.scope.runInTenant(principal, (db, auth) =>
      applyBatch(db, auth, this.access, input),
    );
  }
  async moveDocuments(principal: AuthenticatedPrincipal, input: MoveDocumentsInput) {
    return this.scope.runInTenant(principal, (db, auth) =>
      moveInTransaction(db, auth, this.access, input),
    );
  }
  async listDocuments(
    principal: AuthenticatedPrincipal,
    query: DocumentListQuery,
  ): Promise<PaginatedResponse<DocumentSummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const { membershipId, visibility } = await this.access.buildVisibilityContext(db, auth);

      const reportScope = query.report ? await this.scope.reportScope(db, auth) : undefined;
      const rows = await dbListAuthorisedDocuments(db, {
        ...query,
        reportScope,
        tenantId: auth.tenantId,
        membershipId,
        hasTenantRead: visibility.hasTenantRead,
        allowedCompanyIds: visibility.allowedCompanyIds,
        allowedDepartmentIds: visibility.allowedDepartmentIds,
        canUseExplicitGrants: visibility.canUseExplicitGrants,
        tenantClearanceRank: visibility.tenantClearanceRank,
        companyClearanceRanks: visibility.companyClearanceRanks,
        departmentClearanceRanks: visibility.departmentClearanceRanks,
        libraryId: query.libraryId,
        folderId: query.folderId,
        rootOnly: query.rootOnly,
        companyId: query.companyId,
        categoryId: query.categoryId,
        classificationId: query.classificationId,
        lifecycleStatus: query.lifecycleStatus,
        processingStatus: query.processingStatus,
        includeArchived: query.includeArchived,
        search: query.search,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });

      const total = Number(rows[0]?.total_count ?? 0);
      return {
        items: rows.map((row) => ({
          ...mapDocumentRow(row),
          canMove: canMoveDocument(this.access, auth, row),
          ...documentActions(this.access, auth, row),
        })),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async registerDocument(
    principal: AuthenticatedPrincipal,
    input: RegisterDocumentInput,
  ): Promise<DocumentDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;

      if (input.ownershipScope === 'tenant') {
        await this.scope.assertTenantPermission(db, auth, 'document', null, 'document:create');
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          input.companyId!,
          'document',
          null,
          'document:create',
        );
      }

      const lib = await dbGetLibraryById(db, auth.tenantId, input.libraryId);
      if (!lib || lib.status !== 'active') {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Selected document library does not exist or is archived.',
        });
      }
      if (
        lib.ownership_scope !== input.ownershipScope ||
        (input.ownershipScope === 'company' && lib.company_id !== input.companyId)
      ) {
        throw new BadRequestException({
          code: 'SCOPE_FORBIDDEN',
          message: 'Document ownership scope must match the selected library ownership.',
        });
      }

      if (input.departmentId) {
        const match = await db.execute(sql`SELECT 1 FROM app.departments d
          WHERE d.tenant_id=${auth.tenantId}::uuid AND d.id=${input.departmentId}::uuid AND d.status='active'
          AND (d.company_id IS NOT DISTINCT FROM ${input.companyId ?? null}::uuid
            OR d.coverage='all' OR (d.coverage='selected' AND EXISTS (
              SELECT 1 FROM app.department_coverage dc WHERE dc.tenant_id=d.tenant_id AND dc.department_id=d.id AND dc.company_id=${input.companyId ?? null}::uuid)))
          FOR SHARE`);
        if (!match.rows.length)
          throw new BadRequestException('Select an active department serving the document owner.');
      }
      // Check classification rank against actor's effective clearance (cannot register above own clearance).
      const clsRes = await db.execute(sql`
        SELECT id, code, label, security_rank FROM app.document_classifications
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.classificationId}::uuid
        LIMIT 1
      `);
      const cls = clsRes.rows[0] as
        { id: string; code: string; label: string; security_rank: number } | undefined;
      if (!cls) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Invalid classification.',
        });
      }
      const actorClearance = await dbGetMemberEffectiveClearanceRank(db, {
        tenantId: auth.tenantId,
        membershipId,
        ownershipScope: input.ownershipScope,
        companyId: input.ownershipScope === 'company' ? input.companyId! : null,
        departmentId: input.departmentId ?? null,
      });
      if (actorClearance < Number(cls.security_rank)) {
        throw new ForbiddenException({
          code: 'CLEARANCE_INSUFFICIENT',
          message:
            'You cannot register a document classified above your confidentiality clearance.',
        });
      }

      const catRes = await db.execute(sql`
        SELECT id, code, status FROM app.document_categories
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.categoryId}::uuid
        LIMIT 1
      `);
      const cat = catRes.rows[0] as { id: string; code: string; status: string } | undefined;
      if (!cat || cat.status !== 'active') {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Selected document category does not exist or is archived.',
        });
      }

      const ownerRes = await db.execute(sql`
        SELECT id FROM app.tenant_memberships
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.ownerMembershipId}::uuid AND status = 'active'
        LIMIT 1
      `);
      if (!ownerRes.rows[0]) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Selected accountable document owner membership is not active in this tenant.',
        });
      }

      // Generate atomic tenant-unique document reference (never COUNT(*)+1).
      const cfg = await dbGetDocumentNumberingConfig(db, auth.tenantId);
      let reference: string;
      let isLegacyReference = false;
      if (input.legacyReference) {
        if (!cfg?.allow_manual_legacy_reference) {
          throw new ForbiddenException({
            code: 'INSUFFICIENT_PERMISSION',
            message: 'Manual legacy document references are disabled by tenant numbering policy.',
          });
        }
        reference = input.legacyReference.toUpperCase();
        isLegacyReference = true;
      } else {
        let companyCode = cfg?.tenant_prefix ?? 'DOC';
        if (input.ownershipScope === 'company' && input.companyId) {
          const cRes = await db.execute(
            sql`SELECT company_code FROM app.companies WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.companyId}::uuid LIMIT 1`,
          );
          companyCode =
            (cRes.rows[0] as { company_code: string } | undefined)?.company_code ?? companyCode;
        }
        let deptCode = '';
        if (input.departmentId && cfg?.include_department_component) {
          const dRes = await db.execute(
            sql`SELECT code FROM app.departments WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.departmentId}::uuid LIMIT 1`,
          );
          deptCode = (dRes.rows[0] as { code: string } | undefined)?.code ?? '';
        }
        const scopeKey =
          cfg?.sequence_scope === 'tenant'
            ? 'TENANT'
            : cfg?.sequence_scope === 'company'
              ? `CO:${companyCode}`
              : `CO:${companyCode}:CAT:${cat.code}`;
        const seq = await dbAllocateDocumentNumber(db, auth.tenantId, scopeKey);
        const padded = String(seq).padStart(Number(cfg?.sequence_length ?? 4), '0');
        reference = (cfg?.pattern_template ?? '{PREFIX}-{CATEGORY}-{SEQUENCE}')
          .replace('{PREFIX}', companyCode)
          .replace('{COMPANY}', companyCode)
          .replace('{DEPARTMENT}', deptCode)
          .replace('{CATEGORY}', cat.code)
          .replace('{SEQUENCE}', padded)
          .replace(/--+/g, '-')
          .replace(/^-|-$/g, '');
      }

      try {
        const docRes = await db.execute(sql`
          INSERT INTO app.documents (
            tenant_id, ownership_scope, company_id, department_id, branch_id,
            library_id, folder_id, category_id, classification_id, owner_membership_id,
            reference, is_legacy_reference, title, description, document_type,
            lifecycle_status, keywords, review_date, expiry_date,
            created_by_user_id, updated_by_user_id
          )
          VALUES (
            ${auth.tenantId}::uuid,
            ${input.ownershipScope}::text,
            ${input.ownershipScope === 'company' ? input.companyId! : null}::uuid,
            ${input.departmentId ?? null}::uuid,
            ${input.ownershipScope === 'company' ? (input.branchId ?? null) : null}::uuid,
            ${input.libraryId}::uuid,
            ${input.folderId ?? null}::uuid,
            ${input.categoryId}::uuid,
            ${input.classificationId}::uuid,
            ${input.ownerMembershipId}::uuid,
            ${reference}::text,
            ${isLegacyReference}::boolean,
            ${input.title}::text,
            ${input.description ?? null}::text,
            ${input.documentType}::text,
            'draft',
            ${sqlTextArray(input.keywords)},
            ${input.reviewDate ?? null}::timestamptz,
            ${input.expiryDate ?? null}::timestamptz,
            ${auth.actorUserId}::uuid,
            ${auth.actorUserId}::uuid
          )
          RETURNING id
        `);
        const documentId = (docRes.rows[0] as { id: string }).id;

        const major = input.documentType === 'controlled' ? 0 : 1;
        const minor = input.documentType === 'controlled' ? 1 : 0;
        await db.execute(sql`
          INSERT INTO app.document_versions (
            tenant_id, document_id, major_version, minor_version, revision_reason, status, created_by_user_id
          )
          VALUES (
            ${auth.tenantId}::uuid,
            ${documentId}::uuid,
            ${major}::int,
            ${minor}::int,
            ${input.revisionReason}::text,
            'draft',
            ${auth.actorUserId}::uuid
          )
        `);

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.registered',
          targetEntityType: 'document',
          targetEntityId: documentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            reference,
            ownership_scope: input.ownershipScope,
            document_type: input.documentType,
            classification_code: cls.code,
          },
        });

        const docRow = (await dbGetDocumentById(db, auth.tenantId, documentId)) as DbDocumentRow;
        return this.hydrateDetail(db, auth, docRow, membershipId);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to register document.');
      }
    });
  }

  async setFavourite(principal: AuthenticatedPrincipal, documentId: string, favourite: boolean) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const { membershipId, visibility } = await this.access.buildVisibilityContext(db, auth);
      const rows = await dbListAuthorisedDocuments(db, {
        ...visibility,
        tenantId: auth.tenantId,
        documentId,
        includeArchived: true,
        limit: 1,
        offset: 0,
      });
      if (!rows.length) throw new NotFoundException('Document not found.');
      return {
        favourite: await dbTouchPersonalDocument(
          db,
          auth.tenantId,
          membershipId,
          documentId,
          favourite,
        ),
      };
    });
  }
  async getDocumentDetail(
    principal: AuthenticatedPrincipal,
    documentId: string,
  ): Promise<DocumentDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      const evaluate = await this.access.assertDocumentAccess(db, auth, doc, 'read', membershipId);
      doc.favourite = await dbTouchPersonalDocument(db, auth.tenantId, membershipId, documentId);
      return this.hydrateDetail(db, auth, doc, membershipId, evaluate);
    });
  }

  async updateDocument(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: UpdateDocumentInput,
  ): Promise<DocumentDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'update', membershipId);

      if (input.folderId !== undefined && input.folderId !== doc.folder_id) {
        await moveInTransaction(db, auth, this.access, {
          documents: [{ documentId: doc.id, libraryId: doc.library_id, folderId: doc.folder_id }],
          targetLibraryId: doc.library_id,
          targetFolderId: input.folderId?.toLowerCase() ?? null,
        });
      }
      if (input.folderId !== undefined && Object.keys(input).length === 1) {
        const updated = await dbGetDocumentById(db, auth.tenantId, documentId);
        return this.hydrateDetail(db, auth, updated ?? doc, membershipId);
      }
      if (input.classificationId && input.classificationId !== doc.classification_id) {
        await this.access.assertDocumentAccess(
          db,
          auth,
          doc,
          'manage_classification',
          membershipId,
        );
        const targetClsRes = await db.execute(sql`
          SELECT id, code, label, security_rank FROM app.document_classifications
          WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.classificationId}::uuid
          LIMIT 1
        `);
        const targetCls = targetClsRes.rows[0] as
          { id: string; code: string; label: string; security_rank: number } | undefined;
        if (!targetCls) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Invalid classification.',
          });
        }

        const isDowngrade = Number(targetCls.security_rank) < Number(doc.classification_rank);
        if (isDowngrade) {
          // Enforce fresh step-up MFA for confidentiality downgrades.
          const mfaVerifiedAtSec = principal.claims.mfaVerifiedAt ?? 0;
          const mfaAgeMs = Date.now() - mfaVerifiedAtSec * 1000;
          if (
            principal.claims.aal !== 'aal2' ||
            !mfaVerifiedAtSec ||
            mfaAgeMs > this.stepUpMaxAgeMs
          ) {
            throw new ForbiddenException({
              code: 'STEP_UP_MFA_REQUIRED',
              message:
                'Fresh MFA verification is required before downgrading document classification.',
            });
          }
          if (!input.classificationReason) {
            throw new BadRequestException({
              code: 'VALIDATION_FAILED',
              message: 'Provide a clear reason when downgrading document classification.',
            });
          }
        }

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.classification.changed',
          targetEntityType: 'document',
          targetEntityId: documentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          beforeState: {
            classification_code: doc.classification_code,
            rank: doc.classification_rank,
          },
          afterState: { classification_code: targetCls.code, rank: targetCls.security_rank },
          metadata: { downgrade: isDowngrade, reason: input.classificationReason ?? null },
        });
      }

      const typeChanging =
        input.documentType !== undefined && input.documentType !== doc.document_type;
      let nextLifecycleStatus: string | null = null;
      let updateEffectiveVersion = false;
      let nextEffectiveVersionId: string | null = null;
      let autoPublishVersionId: string | null = null;
      let resetLatestVersionToDraftId: string | null = null;

      if (typeChanging) {
        if (['archived', 'withdrawn', 'expired'].includes(doc.lifecycle_status)) {
          throw new ConflictException({
            code: 'INVALID_LIFECYCLE',
            message: 'Document type cannot be changed for archived, withdrawn, or expired records.',
          });
        }
        const historyRes = await db.execute(sql`
          SELECT 1 FROM app.approval_requests
          WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
          LIMIT 1
        `);
        if (historyRes.rows.length > 0) {
          throw new ConflictException({
            code: 'APPROVAL_HISTORY_EXISTS',
            message: 'Document type cannot be changed once approval workflow history exists.',
          });
        }

        const latestRes = await db.execute(sql`
          SELECT id,
            (
              SELECT count(*) > 0 AND bool_and(f.is_promoted AND f.scan_status = 'clean' AND f.processing_status = 'available')
              FROM app.document_files f
              WHERE f.tenant_id = v.tenant_id AND f.version_id = v.id
            ) AS all_ready
          FROM app.document_versions v
          WHERE v.tenant_id = ${auth.tenantId}::uuid AND v.document_id = ${documentId}::uuid
          ORDER BY v.major_version DESC, v.minor_version DESC
          LIMIT 1
        `);
        const latestVer = latestRes.rows[0] as { id: string; all_ready: boolean } | undefined;

        if (input.documentType === 'general') {
          if (doc.lifecycle_status !== 'draft') {
            throw new ConflictException({
              code: 'INVALID_LIFECYCLE',
              message: 'Only draft controlled documents can be switched to general.',
            });
          }
          if (latestVer?.all_ready) {
            nextLifecycleStatus = 'effective';
            updateEffectiveVersion = true;
            nextEffectiveVersionId = latestVer.id;
            autoPublishVersionId = latestVer.id;
          }
        } else if (input.documentType === 'controlled') {
          if (!['draft', 'effective'].includes(doc.lifecycle_status)) {
            throw new ConflictException({
              code: 'INVALID_LIFECYCLE',
              message: 'Only draft or unsubmitted general documents can be switched to controlled.',
            });
          }
          nextLifecycleStatus = 'draft';
          updateEffectiveVersion = true;
          nextEffectiveVersionId = null;
          if (latestVer) {
            resetLatestVersionToDraftId = latestVer.id;
          }
        }
      }

      try {
        await db.execute(sql`
          UPDATE app.documents
          SET title = COALESCE(${input.title ?? null}::text, title),
              description = CASE WHEN ${input.description !== undefined}::boolean THEN ${input.description ?? null}::text ELSE description END,
              document_type = COALESCE(${input.documentType ?? null}::text, document_type),
              lifecycle_status = COALESCE(${nextLifecycleStatus}::text, lifecycle_status),
              effective_version_id = CASE WHEN ${updateEffectiveVersion}::boolean THEN ${nextEffectiveVersionId}::uuid ELSE effective_version_id END,
              category_id = COALESCE(${input.categoryId ?? null}::uuid, category_id),
              classification_id = COALESCE(${input.classificationId ?? null}::uuid, classification_id),
              owner_membership_id = COALESCE(${input.ownerMembershipId ?? null}::uuid, owner_membership_id),
              keywords = CASE WHEN ${input.keywords !== undefined}::boolean THEN ${sqlTextArray(input.keywords ?? [])} ELSE keywords END,
              review_date = CASE WHEN ${input.reviewDate !== undefined}::boolean THEN ${input.reviewDate ?? null}::timestamptz ELSE review_date END,
              expiry_date = CASE WHEN ${input.expiryDate !== undefined}::boolean THEN ${input.expiryDate ?? null}::timestamptz ELSE expiry_date END,
              updated_by_user_id = ${auth.actorUserId}::uuid,
              version = version + 1,
              updated_at = now()
          WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
        `);
        if (autoPublishVersionId) {
          await db.execute(sql`
            UPDATE app.document_versions
            SET status = 'effective'
            WHERE tenant_id = ${auth.tenantId}::uuid
              AND document_id = ${documentId}::uuid
              AND id = ${autoPublishVersionId}::uuid
          `);
          await dbRecordTenantAuditEvent(db, {
            tenantId: auth.tenantId,
            actorUserId: auth.actorUserId,
            eventType: 'document.general.published',
            targetEntityType: 'document',
            targetEntityId: documentId,
            outcome: 'success',
            correlationId: auth.correlationId,
            metadata: { version_id: autoPublishVersionId, auto_published: true },
          });
        }
        if (resetLatestVersionToDraftId) {
          await db.execute(sql`
            UPDATE app.document_versions
            SET status = 'draft'
            WHERE tenant_id = ${auth.tenantId}::uuid
              AND document_id = ${documentId}::uuid
              AND id = ${resetLatestVersionToDraftId}::uuid
          `);
        }
        if (typeChanging) {
          await dbRecordTenantAuditEvent(db, {
            tenantId: auth.tenantId,
            actorUserId: auth.actorUserId,
            eventType: 'document.type.changed',
            targetEntityType: 'document',
            targetEntityId: documentId,
            outcome: 'success',
            correlationId: auth.correlationId,
            beforeState: {
              document_type: doc.document_type,
              lifecycle_status: doc.lifecycle_status,
            },
            afterState: {
              document_type: input.documentType,
              lifecycle_status: nextLifecycleStatus ?? doc.lifecycle_status,
            },
          });
        }
        if (input.reviewDate !== undefined || input.expiryDate !== undefined) {
          await cancelStaleReminders(db, auth.tenantId, documentId, 'rescheduled');
        }
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.metadata.updated',
          targetEntityType: 'document',
          targetEntityId: documentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { title: input.title ?? doc.title },
        });
        const updated = (await dbGetDocumentById(db, auth.tenantId, documentId)) as DbDocumentRow;
        return this.hydrateDetail(db, auth, updated, membershipId);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to update document.');
      }
    });
  }

  async archiveDocument(
    principal: AuthenticatedPrincipal,
    documentId: string,
    reason: string,
  ): Promise<DocumentDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'archive', membershipId);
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
        eventType: 'document.archived',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason, previous_status: doc.lifecycle_status },
      });
      const updated = (await dbGetDocumentById(db, auth.tenantId, documentId)) as DbDocumentRow;
      return this.hydrateDetail(db, auth, updated, membershipId);
    });
  }

  async listVersions(
    principal: AuthenticatedPrincipal,
    documentId: string,
  ): Promise<DocumentVersionItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'read', membershipId);
      return this.loadVersionsWithFiles(db, auth.tenantId, documentId, membershipId);
    });
  }

  async createVersion(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: CreateDocumentVersionInput,
  ): Promise<DocumentVersionItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'create_version', membershipId);

      const latestRes = await db.execute(sql`
        SELECT major_version, minor_version FROM app.document_versions
        WHERE tenant_id = ${auth.tenantId}::uuid AND document_id = ${documentId}::uuid
        ORDER BY major_version DESC, minor_version DESC
        LIMIT 1
      `);
      const latest = latestRes.rows[0] as
        { major_version: number; minor_version: number } | undefined;
      const major = input.majorIncrement
        ? Number(latest?.major_version ?? 0) + 1
        : Number(latest?.major_version ?? 0);
      const minor = input.majorIncrement ? 0 : Number(latest?.minor_version ?? 0) + 1;

      const ins = await db.execute(sql`
        INSERT INTO app.document_versions (
          tenant_id, document_id, major_version, minor_version, revision_reason, status, created_by_user_id
        )
        VALUES (
          ${auth.tenantId}::uuid,
          ${documentId}::uuid,
          ${major}::int,
          ${minor}::int,
          ${input.revisionReason}::text,
          'draft',
          ${auth.actorUserId}::uuid
        )
        RETURNING id, created_at
      `);
      const row = ins.rows[0] as { id: string; created_at: Date | string };
      await db.execute(sql`
        UPDATE app.documents SET updated_at = now(), updated_by_user_id = ${auth.actorUserId}::uuid
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${documentId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.version.created',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { version_id: row.id, major, minor, reason: input.revisionReason },
      });

      return {
        id: row.id,
        documentId,
        majorVersion: major,
        minorVersion: minor,
        versionLabel: `v${major}.${minor}`,
        revisionReason: input.revisionReason,
        status: 'draft',
        createdByDisplayName: principal.identity.displayName,
        createdAt: new Date(row.created_at).toISOString(),
        files: [],
      };
    });
  }

  async listActivity(principal: AuthenticatedPrincipal, documentId: string) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'audit_read', membershipId);
      const rows = (await dbListTenantDocumentAuditEvents(
        db,
        auth.tenantId,
        documentId,
        50,
      )) as unknown as DbAuditEventRow[];
      return rows.map((row) => ({
        id: row.id,
        tenantId: row.tenant_id,
        actorUserId: row.actor_user_id,
        actorDisplayName: row.actor_display_name,
        actorType: row.actor_type,
        eventType: row.event_type,
        targetEntityType: row.target_entity_type,
        targetEntityId: row.target_entity_id,
        outcome: row.outcome,
        correlationId: row.correlation_id,
        metadata:
          row.event_type === 'document.moved' && canBrowseLocation(this.access, auth, doc)
            ? (row.metadata ?? {})
            : {},
        beforeState: null,
        afterState: null,
        occurredAt: new Date(row.occurred_at).toISOString(),
      }));
    });
  }

  private async loadVersionsWithFiles(
    db: Parameters<typeof dbListDocumentVersions>[0],
    tenantId: string,
    documentId: string,
    membershipId: string,
  ): Promise<DocumentVersionItem[]> {
    const versions = await dbListDocumentVersions(db, tenantId, documentId, membershipId);
    const files = await dbListDocumentFiles(db, tenantId, documentId);
    return versions.map((v) => ({
      id: v.id,
      documentId: v.document_id,
      majorVersion: Number(v.major_version),
      minorVersion: Number(v.minor_version),
      versionLabel: `v${v.major_version}.${v.minor_version}`,
      revisionReason: v.revision_reason,
      status: v.status as DocumentVersionItem['status'],
      createdByDisplayName: v.created_by_display_name,
      createdAt: new Date(v.created_at).toISOString(),
      files: files.filter((f) => f.version_id === v.id).map(mapDocumentFileRow),
    }));
  }

  private async hydrateDetail(
    db: Parameters<typeof dbListDocumentVersions>[0],
    auth: Parameters<DocumentAccessService['forDocument']>[1],
    doc: DbDocumentRow,
    membershipId: string,
    evaluate = this.access.forDocument(db, auth, doc, membershipId),
  ): Promise<DocumentDetailItem> {
    const summary = mapDocumentRow(doc);
    const versions = await this.loadVersionsWithFiles(db, auth.tenantId, doc.id, membershipId);
    const evalCap = async (action: Parameters<typeof evaluate>[0]) =>
      (await evaluate(action)).allowed;
    return {
      ...summary,
      canMove: canMoveDocument(this.access, auth, doc),
      isLegacyReference: doc.is_legacy_reference,
      createdByDisplayName: doc.created_by_display_name,
      versions,
      capabilities: {
        canUpdate: await evalCap('update'),
        canUpload: await evalCap('upload'),
        canPreview: await evalCap('preview'),
        canDownload: await evalCap('download'),
        canCreateVersion: await evalCap('create_version'),
        canManageAccess: await evalCap('manage_access'),
        canManageClassification: await evalCap('manage_classification'),
        canArchive: await evalCap('archive'),
        canViewAudit: await evalCap('audit_read'),
      },
    };
  }
}
