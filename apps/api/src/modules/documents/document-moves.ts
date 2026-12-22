import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { MoveDocumentsInput } from '@v1-docstor/contracts';
import {
  dbApplyDocumentMove,
  dbLockDocumentSelection,
  dbLockMoveTarget,
  type DbDocumentRow,
} from '@v1-docstor/database';
import type { TenantScopedAuthority } from '../tenant-admin/tenant-scope.service.js';
import type { DocumentAccessService } from './document-access.service.js';

type Owner = Pick<DbDocumentRow, 'company_id' | 'ownership_scope'>;
export function canBrowseLocation(
  access: DocumentAccessService,
  auth: TenantScopedAuthority,
  doc: Owner,
) {
  return access.hasScopedDocumentPermission(auth, doc.ownership_scope, doc.company_id, null, [
    'library:read',
  ]);
}

export function canMoveDocument(
  access: DocumentAccessService,
  auth: TenantScopedAuthority,
  doc: Owner & Pick<DbDocumentRow, 'department_id' | 'lifecycle_status'>,
) {
  return (
    doc.lifecycle_status !== 'archived' &&
    canBrowseLocation(access, auth, doc) &&
    access.hasScopedDocumentPermission(
      auth,
      doc.ownership_scope,
      doc.company_id,
      doc.department_id,
      ['document:update'],
    )
  );
}

export async function moveInTransaction(
  db: Parameters<typeof dbLockDocumentSelection>[0],
  auth: TenantScopedAuthority,
  access: DocumentAccessService,
  input: MoveDocumentsInput,
) {
  const { targetLibraryId: libraryId, targetFolderId: folderId, documents } = input;
  const { visibility } = await access.buildVisibilityContext(db, auth);
  const expected = new Map(documents.map((doc) => [doc.documentId, doc]));
  const rows = await dbLockDocumentSelection(db, auth.tenantId, visibility, [...expected.keys()]);
  if (rows.length !== documents.length || rows.some((row) => !canMoveDocument(access, auth, row))) {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSION',
      message: 'One or more documents are unavailable, archived or outside your move permissions.',
    });
  }
  for (const row of rows) {
    const prev = expected.get(row.id);
    if (prev?.libraryId !== row.library_id || prev.folderId !== row.folder_id)
      throw new ConflictException({
        code: 'LOCATION_CHANGED',
        message: 'A document has already moved. Refresh the list and try again.',
      });
  }
  const target = await dbLockMoveTarget(db, auth.tenantId, libraryId, folderId);
  if (!target || !canBrowseLocation(access, auth, target))
    throw new NotFoundException({
      code: 'NOT_FOUND',
      message: 'The destination is unavailable. Choose an active library and folder.',
    });
  if (
    rows.some(
      (row) =>
        row.ownership_scope !== target.ownership_scope || row.company_id !== target.company_id,
    )
  ) {
    throw new BadRequestException({
      code: 'OWNERSHIP_MISMATCH',
      message: 'Choose a library with the same ownership scope and company.',
    });
  }
  const ids = rows
    .filter((row) => row.library_id !== libraryId || row.folder_id !== folderId)
    .map((row) => row.id);
  if (ids.length) {
    const count = await dbApplyDocumentMove(db, {
      tenantId: auth.tenantId,
      actorUserId: auth.actorUserId,
      correlationId: auth.correlationId,
      ids,
      libraryId,
      folderId,
      target,
    });
    if (count !== ids.length) throw new ConflictException('Unable to move the entire selection.');
  }
  return { movedCount: ids.length };
}
