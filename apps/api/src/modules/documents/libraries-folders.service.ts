import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateFolderInput,
  CreateLibraryInput,
  DocumentLibraryItem,
  FolderItem,
  FolderListQuery,
  LibraryListQuery,
  MoveFolderInput,
  PaginatedResponse,
  UpdateFolderInput,
  UpdateLibraryInput,
} from '@v1-docstor/contracts';
import {
  dbGetLibraryById,
  dbListFolders,
  dbListLibraries,
  dbRecordTenantAuditEvent,
  sql,
  type DbFolderRow,
  type DbLibraryRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { mapFolderRow, mapLibraryRow, translateDocumentDbError } from './document-mappers.js';

@Injectable()
export class LibrariesFoldersService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
  ) {}

  async listLibraries(
    principal: AuthenticatedPrincipal,
    query: LibraryListQuery,
  ): Promise<PaginatedResponse<DocumentLibraryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const hasTenantWide = this.scope.hasTenantPermission(auth, 'library:read', 'library:create');
      const allowedCompanies = hasTenantWide
        ? null
        : (this.scope.getAuthorisedCompanyIdsFor(auth, 'library:read', 'library:create') ?? []);
      if (allowedCompanies !== null && allowedCompanies.length === 0) {
        const hasAnyDept = Object.values(auth.scoped.departmentPermissions).some((p) =>
          p.includes('library:read'),
        );
        if (!hasAnyDept) {
          throw new ForbiddenException({
            code: 'INSUFFICIENT_PERMISSION',
            message: 'You do not have permission to view document libraries.',
          });
        }
      }

      const rows = await dbListLibraries(db, {
        tenantId: auth.tenantId,
        includeTenantOwned: hasTenantWide,
        allowedCompanyIds: allowedCompanies,
        ownershipScope: query.ownershipScope,
        companyId: query.companyId,
        status: query.status,
        search: query.search,
        limit: query.pageSize,
        offset: (query.page - 1) * query.pageSize,
      });
      const total = Number(rows[0]?.total_count ?? 0);
      return {
        items: rows.map(mapLibraryRow),
        total,
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getLibrary(
    principal: AuthenticatedPrincipal,
    libraryId: string,
  ): Promise<DocumentLibraryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const row = await dbGetLibraryById(db, auth.tenantId, libraryId);
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document library not found.' });
      }
      const permitted =
        row.ownership_scope === 'tenant'
          ? this.scope.hasTenantPermission(auth, 'library:read', 'library:update', 'library:create')
          : row.company_id
            ? this.scope.hasCompanyPermission(
                auth,
                row.company_id,
                'library:read',
                'library:update',
                'library:create',
              )
            : false;
      if (!permitted) {
        throw new ForbiddenException({
          code: 'SCOPE_FORBIDDEN',
          message: 'You are not authorised to view this document library.',
        });
      }
      return mapLibraryRow(row);
    });
  }

  async createLibrary(
    principal: AuthenticatedPrincipal,
    input: CreateLibraryInput,
  ): Promise<DocumentLibraryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      if (input.ownershipScope === 'tenant') {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'document_library',
          null,
          'library:create',
        );
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          input.companyId!,
          'document_library',
          null,
          'library:create',
        );
      }

      try {
        const res = await db.execute(sql`
          INSERT INTO app.document_libraries (
            tenant_id, ownership_scope, company_id, name, description, created_by_user_id
          )
          VALUES (
            ${auth.tenantId}::uuid,
            ${input.ownershipScope}::text,
            ${input.ownershipScope === 'company' ? input.companyId! : null}::uuid,
            ${input.name}::text,
            ${input.description ?? null}::text,
            ${auth.actorUserId}::uuid
          )
          RETURNING id
        `);
        const id = (res.rows[0] as { id: string }).id;
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'library.created',
          targetEntityType: 'document_library',
          targetEntityId: id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            ownership_scope: input.ownershipScope,
            company_id: input.companyId ?? null,
            name: input.name,
          },
        });
        const created = await dbGetLibraryById(db, auth.tenantId, id);
        return mapLibraryRow(created as DbLibraryRow);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to create document library.');
      }
    });
  }

  async updateLibrary(
    principal: AuthenticatedPrincipal,
    libraryId: string,
    input: UpdateLibraryInput,
  ): Promise<DocumentLibraryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const existing = await dbGetLibraryById(db, auth.tenantId, libraryId);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document library not found.' });
      }
      if (existing.ownership_scope === 'tenant') {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'document_library',
          libraryId,
          'library:update',
        );
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          existing.company_id!,
          'document_library',
          libraryId,
          'library:update',
        );
      }

      await db.execute(sql`
        UPDATE app.document_libraries
        SET name = COALESCE(${input.name ?? null}::text, name),
            description = CASE WHEN ${input.description !== undefined}::boolean THEN ${input.description ?? null}::text ELSE description END,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${libraryId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'library.updated',
        targetEntityType: 'document_library',
        targetEntityId: libraryId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { name: input.name ?? existing.name },
      });
      const updated = await dbGetLibraryById(db, auth.tenantId, libraryId);
      return mapLibraryRow(updated as DbLibraryRow);
    });
  }

  async archiveLibrary(
    principal: AuthenticatedPrincipal,
    libraryId: string,
    reason: string,
  ): Promise<DocumentLibraryItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const existing = await dbGetLibraryById(db, auth.tenantId, libraryId);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document library not found.' });
      }
      if (existing.ownership_scope === 'tenant') {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'document_library',
          libraryId,
          'library:archive',
        );
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          existing.company_id!,
          'document_library',
          libraryId,
          'library:archive',
        );
      }
      await db.execute(sql`
        UPDATE app.document_libraries
        SET status = 'archived', updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${libraryId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'library.archived',
        targetEntityType: 'document_library',
        targetEntityId: libraryId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason },
      });
      const updated = await dbGetLibraryById(db, auth.tenantId, libraryId);
      return mapLibraryRow(updated as DbLibraryRow);
    });
  }

  async listFolders(
    principal: AuthenticatedPrincipal,
    libraryId: string,
    query: FolderListQuery,
  ): Promise<FolderItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const lib = await dbGetLibraryById(db, auth.tenantId, libraryId);
      if (!lib) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document library not found.' });
      }
      const permitted =
        lib.ownership_scope === 'tenant'
          ? this.scope.hasTenantPermission(auth, 'folder:read', 'library:read')
          : lib.company_id
            ? this.scope.hasCompanyPermission(auth, lib.company_id, 'folder:read', 'library:read')
            : false;
      if (!permitted) {
        throw new ForbiddenException({
          code: 'SCOPE_FORBIDDEN',
          message: 'You are not authorised to browse folders in this library.',
        });
      }

      const rows = await dbListFolders(db, {
        tenantId: auth.tenantId,
        libraryId,
        parentFolderId: query.parentFolderId ?? null,
        filterByParent: query.parentFolderId !== undefined,
        search: query.search,
        includeArchived: query.includeArchived,
      });
      return rows.map(mapFolderRow);
    });
  }

  async createFolder(
    principal: AuthenticatedPrincipal,
    libraryId: string,
    input: CreateFolderInput,
  ): Promise<FolderItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const lib = await dbGetLibraryById(db, auth.tenantId, libraryId);
      if (!lib) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document library not found.' });
      }
      if (lib.status === 'archived') {
        throw new BadRequestException({
          code: 'INVALID_LIFECYCLE_TRANSITION',
          message: 'Cannot create folders inside an archived library.',
        });
      }
      if (lib.ownership_scope === 'tenant') {
        await this.scope.assertTenantPermission(db, auth, 'folder', libraryId, 'folder:create');
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          lib.company_id!,
          'folder',
          libraryId,
          'folder:create',
        );
      }

      try {
        const res = await db.execute(sql`
          INSERT INTO app.folders (tenant_id, library_id, parent_folder_id, name, description, created_by_user_id)
          VALUES (
            ${auth.tenantId}::uuid,
            ${libraryId}::uuid,
            ${input.parentFolderId ?? null}::uuid,
            ${input.name}::text,
            ${input.description ?? null}::text,
            ${auth.actorUserId}::uuid
          )
          RETURNING *, '0'::text AS child_folder_count, '0'::text AS document_count
        `);
        const row = res.rows[0] as unknown as DbFolderRow;
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'folder.created',
          targetEntityType: 'folder',
          targetEntityId: row.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            library_id: libraryId,
            parent_folder_id: input.parentFolderId ?? null,
            name: input.name,
          },
        });
        return mapFolderRow(row);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to create folder.');
      }
    });
  }

  async updateFolder(
    principal: AuthenticatedPrincipal,
    folderId: string,
    input: UpdateFolderInput,
  ): Promise<FolderItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const fRes = await db.execute(sql`
        SELECT f.*, dl.ownership_scope, dl.company_id
        FROM app.folders f
        INNER JOIN app.document_libraries dl ON dl.tenant_id = f.tenant_id AND dl.id = f.library_id
        WHERE f.tenant_id = ${auth.tenantId}::uuid AND f.id = ${folderId}::uuid
        LIMIT 1
      `);
      const folder = fRes.rows[0] as
        | (DbFolderRow & { ownership_scope: 'tenant' | 'company'; company_id: string | null })
        | undefined;
      if (!folder) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folder not found.' });
      }
      if (folder.ownership_scope === 'tenant') {
        await this.scope.assertTenantPermission(db, auth, 'folder', folderId, 'folder:update');
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          folder.company_id!,
          'folder',
          folderId,
          'folder:update',
        );
      }
      await db.execute(sql`
        UPDATE app.folders
        SET name = COALESCE(${input.name ?? null}::text, name),
            description = CASE WHEN ${input.description !== undefined}::boolean THEN ${input.description ?? null}::text ELSE description END,
            updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${folderId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'folder.updated',
        targetEntityType: 'folder',
        targetEntityId: folderId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { name: input.name ?? folder.name },
      });
      const updatedRes = await db.execute(sql`
        SELECT f.*,
          (SELECT count(*) FROM app.folders cf WHERE cf.tenant_id = f.tenant_id AND cf.parent_folder_id = f.id AND cf.status = 'active')::text AS child_folder_count,
          (SELECT count(*) FROM app.documents d WHERE d.tenant_id = f.tenant_id AND d.folder_id = f.id AND d.lifecycle_status <> 'archived')::text AS document_count
        FROM app.folders f
        WHERE f.tenant_id = ${auth.tenantId}::uuid AND f.id = ${folderId}::uuid
      `);
      return mapFolderRow(updatedRes.rows[0] as unknown as DbFolderRow);
    });
  }

  async moveFolder(
    principal: AuthenticatedPrincipal,
    folderId: string,
    input: MoveFolderInput,
  ): Promise<FolderItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const fRes = await db.execute(sql`
        SELECT f.*, dl.ownership_scope, dl.company_id
        FROM app.folders f
        INNER JOIN app.document_libraries dl ON dl.tenant_id = f.tenant_id AND dl.id = f.library_id
        WHERE f.tenant_id = ${auth.tenantId}::uuid AND f.id = ${folderId}::uuid
        LIMIT 1
      `);
      const folder = fRes.rows[0] as
        | (DbFolderRow & { ownership_scope: 'tenant' | 'company'; company_id: string | null })
        | undefined;
      if (!folder) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folder not found.' });
      }
      if (folder.ownership_scope === 'tenant') {
        await this.scope.assertTenantPermission(db, auth, 'folder', folderId, 'folder:move');
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          folder.company_id!,
          'folder',
          folderId,
          'folder:move',
        );
      }

      try {
        await db.execute(sql`
          UPDATE app.folders
          SET parent_folder_id = ${input.targetParentFolderId ?? null}::uuid,
              updated_at = now()
          WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${folderId}::uuid
        `);
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'folder.moved',
          targetEntityType: 'folder',
          targetEntityId: folderId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            library_id: folder.library_id,
            previous_parent_id: folder.parent_folder_id,
            target_parent_id: input.targetParentFolderId ?? null,
          },
        });
        const updatedRes = await db.execute(sql`
          SELECT f.*,
            (SELECT count(*) FROM app.folders cf WHERE cf.tenant_id = f.tenant_id AND cf.parent_folder_id = f.id AND cf.status = 'active')::text AS child_folder_count,
            (SELECT count(*) FROM app.documents d WHERE d.tenant_id = f.tenant_id AND d.folder_id = f.id AND d.lifecycle_status <> 'archived')::text AS document_count
          FROM app.folders f
          WHERE f.tenant_id = ${auth.tenantId}::uuid AND f.id = ${folderId}::uuid
        `);
        return mapFolderRow(updatedRes.rows[0] as unknown as DbFolderRow);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to move folder.');
      }
    });
  }

  async archiveFolder(
    principal: AuthenticatedPrincipal,
    folderId: string,
    reason: string,
  ): Promise<FolderItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const fRes = await db.execute(sql`
        SELECT f.*, dl.ownership_scope, dl.company_id
        FROM app.folders f
        INNER JOIN app.document_libraries dl ON dl.tenant_id = f.tenant_id AND dl.id = f.library_id
        WHERE f.tenant_id = ${auth.tenantId}::uuid AND f.id = ${folderId}::uuid
        LIMIT 1
      `);
      const folder = fRes.rows[0] as
        | (DbFolderRow & { ownership_scope: 'tenant' | 'company'; company_id: string | null })
        | undefined;
      if (!folder) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Folder not found.' });
      }
      if (folder.ownership_scope === 'tenant') {
        await this.scope.assertTenantPermission(db, auth, 'folder', folderId, 'folder:archive');
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          folder.company_id!,
          'folder',
          folderId,
          'folder:archive',
        );
      }

      // Non-cascading archive: preserves all contained documents and files.
      await db.execute(sql`
        UPDATE app.folders
        SET status = 'archived', updated_at = now()
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${folderId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'folder.archived',
        targetEntityType: 'folder',
        targetEntityId: folderId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { reason, non_cascading: true },
      });
      const updatedRes = await db.execute(sql`
        SELECT f.*,
          (SELECT count(*) FROM app.folders cf WHERE cf.tenant_id = f.tenant_id AND cf.parent_folder_id = f.id AND cf.status = 'active')::text AS child_folder_count,
          (SELECT count(*) FROM app.documents d WHERE d.tenant_id = f.tenant_id AND d.folder_id = f.id AND d.lifecycle_status <> 'archived')::text AS document_count
        FROM app.folders f
        WHERE f.tenant_id = ${auth.tenantId}::uuid AND f.id = ${folderId}::uuid
      `);
      return mapFolderRow(updatedRes.rows[0] as unknown as DbFolderRow);
    });
  }
}
