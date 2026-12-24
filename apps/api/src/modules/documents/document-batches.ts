import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import type { ArchiveDocumentsInput, ShareDocumentsInput } from '@v1-docstor/contracts';
import {
  dbArchiveSelection,
  dbShareSelection,
  dbLockDocumentSelection,
  type DatabaseClient,
  type DbDocumentRow,
} from '@v1-docstor/database';
import type { TenantScopedAuthority } from '../tenant-admin/tenant-scope.service.js';
import type { DocumentAccessService } from './document-access.service.js';

type Scope = Pick<
  DbDocumentRow,
  'approval_locked' | 'ownership_scope' | 'company_id' | 'department_id' | 'lifecycle_status'
>;
function scoped(
  access: DocumentAccessService,
  auth: TenantScopedAuthority,
  doc: Scope,
  code: string,
) {
  return access.hasScopedDocumentPermission(
    auth,
    doc.ownership_scope,
    doc.company_id,
    doc.department_id,
    [code],
  );
}
function canChange(
  access: DocumentAccessService,
  auth: TenantScopedAuthority,
  doc: Scope,
  code: 'document:access_grant' | 'document:archive',
) {
  return (
    !(code === 'document:archive' && doc.approval_locked) &&
    doc.lifecycle_status !== 'archived' &&
    scoped(access, auth, doc, code)
  );
}
export function documentActions(
  access: DocumentAccessService,
  auth: TenantScopedAuthority,
  doc: DbDocumentRow,
) {
  return {
    canArchive: canChange(access, auth, doc, 'document:archive'),
    canShare: canChange(access, auth, doc, 'document:access_grant'),
    canDownload:
      !!doc.latest_file_id &&
      !!doc.latest_file_promoted &&
      doc.latest_file_processing_status === 'available' &&
      (scoped(access, auth, doc, 'document:download') ||
        (!!doc.has_download_grant &&
          access.hasAnyRolePermissionForGrant(auth, ['document:download']))),
  };
}

export async function applyBatch(
  db: DatabaseClient,
  auth: TenantScopedAuthority,
  access: DocumentAccessService,
  input: ArchiveDocumentsInput | ShareDocumentsInput,
) {
  const { documentIds } = input;
  const { tenantId, actorUserId, correlationId } = auth;
  const share = 'grant' in input;
  if (share) {
    if (input.grant.granteeMembershipId.toLowerCase() === auth.membershipId)
      throw new ForbiddenException({
        code: 'SELF_ELEVATION_DENIED',
        message: 'Choose another workspace member.',
      });
    if (input.grant.expiresAt && Date.parse(input.grant.expiresAt) <= Date.now())
      throw new BadRequestException({
        code: 'VALIDATION_FAILED',
        message: 'Choose an expiry in the future.',
      });
  }
  const { visibility } = await access.buildVisibilityContext(db, auth);
  const rows = await dbLockDocumentSelection(db, tenantId, visibility, documentIds);
  const code = share ? 'document:access_grant' : 'document:archive';
  if (
    rows.length !== documentIds.length ||
    rows.some((doc) => !canChange(access, auth, doc, code))
  ) {
    throw new ForbiddenException({
      code: 'INSUFFICIENT_PERMISSION',
      message:
        'One or more documents are unavailable, archived or outside your permissions. No changes were made.',
    });
  }
  const batch = { tenantId, actorUserId, correlationId, documentIds };
  const count = share
    ? await dbShareSelection(db, { ...batch, grant: input.grant })
    : await dbArchiveSelection(db, { ...batch, reason: input.reason });
  if (share && count === 0)
    throw new BadRequestException({
      code: 'INVALID_REFERENCE',
      message: 'Choose another active workspace member.',
    });
  if (count !== documentIds.length)
    throw new ConflictException(
      'Unable to apply the action to all selected documents. Refresh and try again.',
    );
  return { affectedCount: count };
}
