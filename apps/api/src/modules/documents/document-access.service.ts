import { ForbiddenException, Injectable } from '@nestjs/common';
import {
  buildDocumentVisibilityContextFromScoped,
  dbGetActiveDocumentGrant,
  dbGetMemberEffectiveClearanceRank,
  dbGetMembershipClearanceMap,
  dbRecordTenantAuditEvent,
  sql,
  type DatabaseClient,
  type DbDocumentRow,
  type DocumentVisibilityContext,
} from '@v1-docstor/database';
import type { TenantScopedAuthority } from '../tenant-admin/tenant-scope.service.js';

export type DocumentAction =
  | 'read'
  | 'preview'
  | 'download'
  | 'update'
  | 'upload'
  | 'create_version'
  | 'manage_access'
  | 'manage_classification'
  | 'archive'
  | 'audit_read';

const ACTION_PERMISSION_MAP: Record<DocumentAction, string[]> = {
  read: ['document:read'],
  preview: ['document:preview'],
  download: ['document:download'],
  update: ['document:update'],
  upload: ['document:upload'],
  create_version: ['document:version_create'],
  manage_access: ['document:access_grant', 'document:access_revoke'],
  manage_classification: ['document:classification_manage'],
  archive: ['document:archive'],
  audit_read: ['document:audit_read', 'audit:read'],
};

@Injectable()
export class DocumentAccessService {
  async resolveActorMembershipId(
    db: DatabaseClient,
    tenantId: string,
    userProfileId: string,
  ): Promise<string> {
    const res = await db.execute(sql`
      SELECT id FROM app.tenant_memberships
      WHERE tenant_id = ${tenantId}::uuid
        AND user_profile_id = ${userProfileId}::uuid
        AND status = 'active'
      LIMIT 1
    `);
    const row = res.rows[0] as { id: string } | undefined;
    if (!row) {
      throw new ForbiddenException({
        code: 'WORKSPACE_FORBIDDEN',
        message: 'No active tenant membership found for this workspace.',
      });
    }
    return row.id;
  }

  hasScopedDocumentPermission(
    auth: TenantScopedAuthority,
    ownershipScope: 'tenant' | 'company',
    companyId: string | null,
    departmentId: string | null,
    requiredAny: string[],
  ): boolean {
    if (requiredAny.some((code) => auth.scoped.tenantPermissions.includes(code))) {
      return true;
    }
    if (ownershipScope === 'company' && companyId) {
      const compPerms = auth.scoped.companyPermissions[companyId] ?? [];
      if (requiredAny.some((code) => compPerms.includes(code))) {
        return true;
      }
    }
    if (departmentId) {
      const deptPerms = auth.scoped.departmentPermissions[departmentId] ?? [];
      if (requiredAny.some((code) => deptPerms.includes(code))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Checks whether the actor holds the required action permission anywhere in their role
   * assignments (needed so an explicit document access grant can extend scope without
   * manufacturing a missing underlying role capability).
   */
  hasAnyRolePermissionForGrant(auth: TenantScopedAuthority, requiredAny: string[]): boolean {
    if (requiredAny.some((c) => auth.scoped.tenantPermissions.includes(c))) return true;
    for (const perms of Object.values(auth.scoped.companyPermissions)) {
      if (requiredAny.some((c) => perms.includes(c))) return true;
    }
    for (const perms of Object.values(auth.scoped.departmentPermissions)) {
      if (requiredAny.some((c) => perms.includes(c))) return true;
    }
    return false;
  }

  async getClearanceMapForActor(db: DatabaseClient, tenantId: string, membershipId: string) {
    return dbGetMembershipClearanceMap(db, tenantId, membershipId);
  }

  async buildVisibilityContext(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
  ): Promise<{ membershipId: string; visibility: DocumentVisibilityContext }> {
    const membershipId = await this.resolveActorMembershipId(db, auth.tenantId, auth.actorUserId);
    const clearance = await dbGetMembershipClearanceMap(db, auth.tenantId, membershipId);
    const visibility = buildDocumentVisibilityContextFromScoped({
      membershipId,
      tenantPermissions: auth.scoped.tenantPermissions,
      companyPermissions: auth.scoped.companyPermissions,
      departmentPermissions: auth.scoped.departmentPermissions,
      clearance,
    });
    return { membershipId, visibility };
  }

  async evaluateDocumentAccess(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    doc: DbDocumentRow,
    action: DocumentAction,
    membershipId: string,
  ): Promise<{ allowed: boolean; code?: string; reason?: string }> {
    const requiredPerms = ACTION_PERMISSION_MAP[action];
    const inScopePermitted = this.hasScopedDocumentPermission(
      auth,
      doc.ownership_scope,
      doc.company_id,
      doc.department_id,
      requiredPerms,
    );

    let grantPermitted = false;
    if (!inScopePermitted && (action === 'read' || action === 'preview' || action === 'download')) {
      const hasUnderlyingAction = this.hasAnyRolePermissionForGrant(auth, requiredPerms);
      if (hasUnderlyingAction) {
        const grant = await dbGetActiveDocumentGrant(db, auth.tenantId, doc.id, membershipId);
        if (grant) {
          grantPermitted =
            (action === 'read' &&
              (grant.canReadMetadata || grant.canPreview || grant.canDownload)) ||
            (action === 'preview' && grant.canPreview) ||
            (action === 'download' && grant.canDownload);
        }
      }
    }

    if (!inScopePermitted && !grantPermitted) {
      return {
        allowed: false,
        code: 'INSUFFICIENT_PERMISSION',
        reason: 'You do not have permission or scope to perform this action on this document.',
      };
    }

    // Confidentiality clearance is ALWAYS enforced — never bypassed by admin roles, ownership, or grants.
    const clearanceRank = await dbGetMemberEffectiveClearanceRank(db, {
      tenantId: auth.tenantId,
      membershipId,
      ownershipScope: doc.ownership_scope,
      companyId: doc.company_id,
      departmentId: doc.department_id,
    });
    if (clearanceRank < Number(doc.classification_rank)) {
      return {
        allowed: false,
        code: 'CLEARANCE_INSUFFICIENT',
        reason: 'You are not authorised to access this document or perform the requested action.',
      };
    }

    if (
      doc.lifecycle_status === 'archived' &&
      (action === 'update' ||
        action === 'upload' ||
        action === 'create_version' ||
        action === 'archive')
    ) {
      return {
        allowed: false,
        code: 'INVALID_LIFECYCLE_TRANSITION',
        reason: 'Archived documents are read-only and cannot be modified or archived again.',
      };
    }

    return { allowed: true };
  }

  async assertDocumentAccess(
    db: DatabaseClient,
    auth: TenantScopedAuthority,
    doc: DbDocumentRow,
    action: DocumentAction,
    membershipId: string,
  ): Promise<void> {
    const decision = await this.evaluateDocumentAccess(db, auth, doc, action, membershipId);
    if (decision.allowed) return;

    await dbRecordTenantAuditEvent(db, {
      tenantId: auth.tenantId,
      actorUserId: auth.actorUserId,
      eventType: 'document.access.denied',
      targetEntityType: 'document',
      targetEntityId: doc.id,
      outcome: 'denied',
      correlationId: auth.correlationId,
      metadata: {
        action,
        code: decision.code ?? 'INSUFFICIENT_PERMISSION',
        classification_code: doc.classification_code,
        ownership_scope: doc.ownership_scope,
      },
    });
    throw new ForbiddenException({
      code: decision.code ?? 'INSUFFICIENT_PERMISSION',
      message: decision.reason ?? 'Access to this document is denied.',
    });
  }
}
