import {
  BadRequestException,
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
  dbListDocumentFiles,
  dbListDocumentVersions,
  dbListTenantDocumentAuditEvents,
  dbRecordTenantAuditEvent,
  sql,
  sqlTextArray,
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

  async listDocuments(
    principal: AuthenticatedPrincipal,
    query: DocumentListQuery,
  ): Promise<PaginatedResponse<DocumentSummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
      const hasTenantRead = auth.scoped.tenantPermissions.includes('document:read');
      const allowedCompanyIds = Object.entries(auth.scoped.companyPermissions)
        .filter(([, perms]) => perms.includes('document:read'))
        .map(([cid]) => cid);
      const allowedDepartmentIds = Object.entries(auth.scoped.departmentPermissions)
        .filter(([, perms]) => perms.includes('document:read'))
        .map(([did]) => did);
      const clearance = await this.access.getClearanceMapForActor(db, auth.tenantId, membershipId);

      const rows = await dbListAuthorisedDocuments(db, {
        tenantId: auth.tenantId,
        membershipId,
        hasTenantRead,
        allowedCompanyIds,
        allowedDepartmentIds,
        tenantClearanceRank: clearance.tenantRank,
        companyClearanceRanks: clearance.companyRanks,
        departmentClearanceRanks: clearance.departmentRanks,
        libraryId: query.libraryId,
        folderId: query.folderId,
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
        items: rows.map(mapDocumentRow),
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
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );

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
            ${input.ownershipScope === 'company' ? (input.departmentId ?? null) : null}::uuid,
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

  async getDocumentDetail(
    principal: AuthenticatedPrincipal,
    documentId: string,
  ): Promise<DocumentDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'read', membershipId);
      return this.hydrateDetail(db, auth, doc, membershipId);
    });
  }

  async updateDocument(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: UpdateDocumentInput,
  ): Promise<DocumentDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'update', membershipId);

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

      try {
        await db.execute(sql`
          UPDATE app.documents
          SET title = COALESCE(${input.title ?? null}::text, title),
              description = CASE WHEN ${input.description !== undefined}::boolean THEN ${input.description ?? null}::text ELSE description END,
              folder_id = CASE WHEN ${input.folderId !== undefined}::boolean THEN ${input.folderId ?? null}::uuid ELSE folder_id END,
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
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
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
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'read', membershipId);
      return this.loadVersionsWithFiles(db, auth.tenantId, documentId);
    });
  }

  async createVersion(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: CreateDocumentVersionInput,
  ): Promise<DocumentVersionItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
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
      const membershipId = await this.access.resolveActorMembershipId(
        db,
        auth.tenantId,
        auth.actorUserId,
      );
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
        metadata: row.metadata ?? {},
        beforeState: row.before_state ?? null,
        afterState: row.after_state ?? null,
        occurredAt: new Date(row.occurred_at).toISOString(),
      }));
    });
  }

  private async loadVersionsWithFiles(
    db: Parameters<typeof dbListDocumentVersions>[0],
    tenantId: string,
    documentId: string,
  ): Promise<DocumentVersionItem[]> {
    const versions = await dbListDocumentVersions(db, tenantId, documentId);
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
    auth: Parameters<DocumentAccessService['evaluateDocumentAccess']>[1],
    doc: DbDocumentRow,
    membershipId: string,
  ): Promise<DocumentDetailItem> {
    const summary = mapDocumentRow(doc);
    const versions = await this.loadVersionsWithFiles(db, auth.tenantId, doc.id);
    const evalCap = async (
      action: Parameters<DocumentAccessService['evaluateDocumentAccess']>[3],
    ) => (await this.access.evaluateDocumentAccess(db, auth, doc, action, membershipId)).allowed;

    return {
      ...summary,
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
