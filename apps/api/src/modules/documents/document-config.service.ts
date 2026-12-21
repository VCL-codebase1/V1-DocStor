import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  CreateDocumentCategoryInput,
  DocumentCategoryItem,
  DocumentClassificationItem,
  DocumentNumberingConfigItem,
  UpdateDocumentCategoryInput,
  UpdateDocumentNumberingInput,
} from '@v1-docstor/contracts';
import {
  dbGetDocumentNumberingConfig,
  dbListDocumentCategories,
  dbListDocumentClassifications,
  dbRecordTenantAuditEvent,
  dbSeedTenantDocumentDefaults,
  sql,
  type DbDocumentCategoryRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from './document-access.service.js';
import {
  mapCategoryRow,
  mapClassificationRow,
  mapNumberingRow,
  translateDocumentDbError,
} from './document-mappers.js';

@Injectable()
export class DocumentConfigService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService)
    private readonly access: DocumentAccessService,
  ) {}

  async listCategories(
    principal: AuthenticatedPrincipal,
    includeArchived = true,
  ): Promise<DocumentCategoryItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const { visibility } = await this.access.buildVisibilityContext(db, auth);
      const rows = await dbListDocumentCategories(db, auth.tenantId, includeArchived, visibility);
      return rows.map(mapCategoryRow);
    });
  }

  async createCategory(
    principal: AuthenticatedPrincipal,
    input: CreateDocumentCategoryInput,
  ): Promise<DocumentCategoryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'document_category',
        null,
        'document_category:manage',
      );
      try {
        const res = await db.execute(sql`
          INSERT INTO app.document_categories (
            tenant_id, code, name, description, default_document_type, is_system_template, created_by_user_id
          )
          VALUES (
            ${auth.tenantId}::uuid,
            ${input.code}::text,
            ${input.name}::text,
            ${input.description ?? null}::text,
            ${input.defaultDocumentType}::text,
            false,
            ${auth.actorUserId}::uuid
          )
          RETURNING *, '0'::text AS document_count
        `);
        const row = res.rows[0] as unknown as DbDocumentCategoryRow;
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.category.created',
          targetEntityType: 'document_category',
          targetEntityId: row.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { code: input.code, name: input.name },
        });
        return mapCategoryRow(row);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to create document category.');
      }
    });
  }

  async updateCategory(
    principal: AuthenticatedPrincipal,
    categoryId: string,
    input: UpdateDocumentCategoryInput,
  ): Promise<DocumentCategoryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'document_category',
        categoryId,
        'document_category:manage',
      );
      const res = await db.execute(sql`
        UPDATE app.document_categories
        SET name = COALESCE(${input.name ?? null}::text, name),
            description = CASE WHEN ${input.description !== undefined}::boolean THEN ${input.description ?? null}::text ELSE description END,
            default_document_type = COALESCE(${input.defaultDocumentType ?? null}::text, default_document_type),
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${categoryId}::uuid
        RETURNING *, (SELECT count(*) FROM app.documents d WHERE d.tenant_id = app.document_categories.tenant_id AND d.category_id = app.document_categories.id)::text AS document_count
      `);
      const row = res.rows[0] as unknown as DbDocumentCategoryRow | undefined;
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document category not found.' });
      }
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.category.updated',
        targetEntityType: 'document_category',
        targetEntityId: categoryId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { name: row.name, code: row.code },
      });
      return mapCategoryRow(row);
    });
  }

  async archiveCategory(
    principal: AuthenticatedPrincipal,
    categoryId: string,
    reason: string,
  ): Promise<DocumentCategoryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'document_category',
        categoryId,
        'document_category:manage',
      );
      const res = await db.execute(sql`
        UPDATE app.document_categories
        SET status = 'archived', updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${categoryId}::uuid
        RETURNING *, (SELECT count(*) FROM app.documents d WHERE d.tenant_id = app.document_categories.tenant_id AND d.category_id = app.document_categories.id)::text AS document_count
      `);
      const row = res.rows[0] as unknown as DbDocumentCategoryRow | undefined;
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document category not found.' });
      }
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.category.archived',
        targetEntityType: 'document_category',
        targetEntityId: categoryId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { code: row.code, reason },
      });
      return mapCategoryRow(row);
    });
  }

  async listClassifications(
    principal: AuthenticatedPrincipal,
  ): Promise<DocumentClassificationItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      let rows = await dbListDocumentClassifications(db, auth.tenantId);
      if (rows.length === 0) {
        await dbSeedTenantDocumentDefaults(db, auth.tenantId);
        rows = await dbListDocumentClassifications(db, auth.tenantId);
      }
      return rows.map(mapClassificationRow);
    });
  }

  async getNumberingConfig(
    principal: AuthenticatedPrincipal,
  ): Promise<DocumentNumberingConfigItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      let row = await dbGetDocumentNumberingConfig(db, auth.tenantId);
      if (!row) {
        await dbSeedTenantDocumentDefaults(db, auth.tenantId);
        row = await dbGetDocumentNumberingConfig(db, auth.tenantId);
      }
      if (!row) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Document numbering configuration not found.',
        });
      }
      return mapNumberingRow(row);
    });
  }

  async updateNumberingConfig(
    principal: AuthenticatedPrincipal,
    input: UpdateDocumentNumberingInput,
  ): Promise<DocumentNumberingConfigItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'document_numbering',
        null,
        'document_numbering:manage',
      );
      const before = await dbGetDocumentNumberingConfig(db, auth.tenantId);
      if (!before) {
        await dbSeedTenantDocumentDefaults(db, auth.tenantId);
      }
      await db.execute(sql`
        UPDATE app.document_numbering_configs
        SET pattern_template = COALESCE(${input.patternTemplate ?? null}::text, pattern_template),
            tenant_prefix = COALESCE(${input.tenantPrefix ?? null}::text, tenant_prefix),
            include_department_component = COALESCE(${input.includeDepartmentComponent ?? null}::boolean, include_department_component),
            sequence_length = COALESCE(${input.sequenceLength ?? null}::integer, sequence_length),
            sequence_scope = COALESCE(${input.sequenceScope ?? null}::text, sequence_scope),
            allow_manual_legacy_reference = COALESCE(${input.allowManualLegacyReference ?? null}::boolean, allow_manual_legacy_reference),
            updated_by_user_id = ${auth.actorUserId}::uuid,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid
      `);
      const after = await dbGetDocumentNumberingConfig(db, auth.tenantId);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.numbering.updated',
        targetEntityType: 'document_numbering_config',
        targetEntityId: after?.id ?? null,
        outcome: 'success',
        correlationId: auth.correlationId,
        beforeState: before
          ? { pattern_template: before.pattern_template, sequence_scope: before.sequence_scope }
          : null,
        afterState: after
          ? { pattern_template: after.pattern_template, sequence_scope: after.sequence_scope }
          : null,
      });
      return mapNumberingRow(after!);
    });
  }
}
