import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateDocumentAccessGrantInput,
  CreateMembershipClearanceInput,
  DocumentAccessGrantItem,
  MembershipClearanceItem,
} from '@v1-docstor/contracts';
import {
  dbGetDocumentById,
  dbGetMemberEffectiveClearanceRank,
  dbListDocumentAccessGrants,
  dbListMembershipClearances,
  dbRecordTenantAuditEvent,
  sql,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { TenantScopeService } from '../tenant-admin/tenant-scope.service.js';
import { DocumentAccessService } from './document-access.service.js';
import {
  mapAccessGrantRow,
  mapClearanceRow,
  translateDocumentDbError,
} from './document-mappers.js';

@Injectable()
export class DocumentAccessAdminService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
    @Inject(DocumentAccessService)
    private readonly access: DocumentAccessService,
  ) {}

  async listDocumentGrants(
    principal: AuthenticatedPrincipal,
    documentId: string,
  ): Promise<DocumentAccessGrantItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'manage_access', membershipId);
      const rows = await dbListDocumentAccessGrants(db, auth.tenantId, documentId);
      return rows.map(mapAccessGrantRow);
    });
  }

  async createDocumentGrant(
    principal: AuthenticatedPrincipal,
    documentId: string,
    input: CreateDocumentAccessGrantInput,
  ): Promise<DocumentAccessGrantItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'manage_access', membershipId);

      if (input.granteeMembershipId === membershipId) {
        throw new ForbiddenException({
          code: 'SELF_ELEVATION_DENIED',
          message: 'You cannot grant explicit document access exceptions to yourself.',
        });
      }

      const memberRes = await db.execute(sql`
        SELECT id FROM app.tenant_memberships
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.granteeMembershipId}::uuid AND status = 'active'
        LIMIT 1
      `);
      if (!memberRes.rows[0]) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Grantee membership is not active in this tenant.',
        });
      }

      try {
        const res = await db.execute(sql`
          INSERT INTO app.document_access_grants (
            tenant_id, document_id, grantee_membership_id,
            can_read_metadata, can_preview, can_download,
            reason, granted_by_user_id, expires_at
          )
          VALUES (
            ${auth.tenantId}::uuid,
            ${documentId}::uuid,
            ${input.granteeMembershipId}::uuid,
            ${input.canReadMetadata}::boolean,
            ${input.canPreview}::boolean,
            ${input.canDownload}::boolean,
            ${input.reason ?? null}::text,
            ${auth.actorUserId}::uuid,
            ${input.expiresAt ?? null}::timestamptz
          )
          RETURNING id
        `);
        const grantId = (res.rows[0] as { id: string }).id;
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'document.access_grant.created',
          targetEntityType: 'document',
          targetEntityId: documentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            grant_id: grantId,
            grantee_membership_id: input.granteeMembershipId,
            can_read_metadata: input.canReadMetadata,
            can_preview: input.canPreview,
            can_download: input.canDownload,
          },
        });
        const all = await dbListDocumentAccessGrants(db, auth.tenantId, documentId);
        return mapAccessGrantRow(all.find((g) => g.id === grantId)!);
      } catch (err) {
        translateDocumentDbError(err, 'Unable to create document access grant.');
      }
    });
  }

  async revokeDocumentGrant(
    principal: AuthenticatedPrincipal,
    documentId: string,
    grantId: string,
    reason: string,
  ): Promise<DocumentAccessGrantItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const membershipId = auth.membershipId;
      const doc = await dbGetDocumentById(db, auth.tenantId, documentId);
      if (!doc) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Document not found.' });
      }
      await this.access.assertDocumentAccess(db, auth, doc, 'manage_access', membershipId);

      const res = await db.execute(sql`
        UPDATE app.document_access_grants
        SET status = 'revoked',
            revoked_by_user_id = ${auth.actorUserId}::uuid,
            revoked_at = now(),
            revocation_reason = ${reason}::text
        WHERE tenant_id = ${auth.tenantId}::uuid
          AND document_id = ${documentId}::uuid
          AND id = ${grantId}::uuid
          AND status = 'active'
        RETURNING id
      `);
      if (!res.rows[0]) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Active document access grant not found.',
        });
      }
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.access_grant.revoked',
        targetEntityType: 'document',
        targetEntityId: documentId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { grant_id: grantId, reason },
      });
      const all = await dbListDocumentAccessGrants(db, auth.tenantId, documentId);
      return mapAccessGrantRow(all.find((g) => g.id === grantId)!);
    });
  }

  async listClearances(
    principal: AuthenticatedPrincipal,
    membershipId?: string,
  ): Promise<MembershipClearanceItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const hasTenantRead = this.scope.hasTenantPermission(
        auth,
        'document:clearance_read',
        'document:clearance_manage',
      );
      if (!hasTenantRead) {
        const companyIds = this.scope.getAuthorisedCompanyIdsFor(
          auth,
          'document:clearance_read',
          'document:clearance_manage',
        );
        if (!companyIds || companyIds.length === 0) {
          throw new ForbiddenException({
            code: 'INSUFFICIENT_PERMISSION',
            message: 'You do not have permission to view confidentiality clearances.',
          });
        }
        const rows = await dbListMembershipClearances(db, auth.tenantId, membershipId);
        return rows
          .filter((r) => r.company_id && companyIds.includes(r.company_id))
          .map(mapClearanceRow);
      }
      const rows = await dbListMembershipClearances(db, auth.tenantId, membershipId);
      return rows.map(mapClearanceRow);
    });
  }

  async grantClearance(
    principal: AuthenticatedPrincipal,
    input: CreateMembershipClearanceInput,
  ): Promise<MembershipClearanceItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const actorMembershipId = auth.membershipId;

      if (!input.companyId) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'membership_clearance',
          input.membershipId,
          'document:clearance_manage',
        );
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          input.companyId!,
          'membership_clearance',
          input.membershipId,
          'document:clearance_manage',
        );
      }

      if (input.departmentId) {
        const match = await db.execute(
          sql`SELECT 1 FROM app.departments WHERE tenant_id=${auth.tenantId}::uuid AND id=${input.departmentId}::uuid AND company_id IS NOT DISTINCT FROM ${input.companyId ?? null}::uuid AND status='active'`,
        );
        if (!match.rows.length)
          throw new BadRequestException('Select an active department in the chosen scope.');
      }
      // Self-elevation is strictly forbidden.
      if (input.membershipId === actorMembershipId) {
        throw new ForbiddenException({
          code: 'SELF_ELEVATION_DENIED',
          message: 'You cannot grant or elevate your own confidentiality clearance.',
        });
      }

      const clsRes = await db.execute(sql`
        SELECT id, code, security_rank FROM app.document_classifications
        WHERE tenant_id = ${auth.tenantId}::uuid AND code = ${input.classificationCode}::text
        LIMIT 1
      `);
      const cls = clsRes.rows[0] as { id: string; code: string; security_rank: number } | undefined;
      if (!cls) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Invalid classification level.',
        });
      }

      // Strictly one-time, immutable initial clearance bootstrap:
      // Only tenant-wide actors with BOTH document:clearance_manage and rbac:delegate may perform
      // a single tenant-scoped elevated clearance bootstrap before any elevated clearance exists
      // AND before app.tenant_clearance_bootstrap has been claimed for this tenant.
      const actorRank = await dbGetMemberEffectiveClearanceRank(db, {
        tenantId: auth.tenantId,
        membershipId: actorMembershipId,
        ownershipScope: input.scopeType === 'company' ? 'company' : 'tenant',
        companyId: input.companyId ?? null,
        departmentId: input.departmentId ?? null,
      });
      const needsBootstrap = Number(cls.security_rank) > actorRank;
      const canAttemptBootstrap =
        needsBootstrap &&
        input.scopeType === 'tenant' &&
        this.scope.hasTenantPermission(auth, 'document:clearance_manage') &&
        this.scope.hasTenantPermission(auth, 'rbac:delegate');

      if (needsBootstrap && !canAttemptBootstrap) {
        throw new ForbiddenException({
          code: 'DELEGATION_CEILING_EXCEEDED',
          message:
            'You cannot grant confidentiality clearance higher than your own authorised clearance.',
        });
      }

      if (canAttemptBootstrap) {
        const alreadyBootstrapped = await db.execute(sql`
          SELECT 1 FROM app.tenant_clearance_bootstrap
          WHERE tenant_id = ${auth.tenantId}::uuid
          LIMIT 1
        `);
        const existingElevated = await db.execute(sql`
          SELECT 1 FROM app.membership_clearances mc
          INNER JOIN app.document_classifications dc
            ON dc.tenant_id = mc.tenant_id AND dc.id = mc.classification_id
          WHERE mc.tenant_id = ${auth.tenantId}::uuid
            AND dc.security_rank > 2
          LIMIT 1
        `);
        if (alreadyBootstrapped.rows[0] || existingElevated.rows[0]) {
          throw new ForbiddenException({
            code: 'CLEARANCE_BOOTSTRAP_CONSUMED',
            message:
              'Initial tenant clearance bootstrap has already been completed and cannot be repeated.',
          });
        }
      }

      const targetRes = await db.execute(sql`
        SELECT id FROM app.tenant_memberships
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${input.membershipId}::uuid AND status = 'active'
        LIMIT 1
      `);
      if (!targetRes.rows[0]) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Target membership is not active in this tenant.',
        });
      }

      try {
        const res = await db.execute(sql`
          INSERT INTO app.membership_clearances (
            tenant_id, membership_id, classification_id, scope_type, company_id, department_id,
            reason, granted_by_user_id, expires_at
          )
          VALUES (
            ${auth.tenantId}::uuid,
            ${input.membershipId}::uuid,
            ${cls.id}::uuid,
            ${input.scopeType}::text,
            ${input.companyId ?? null}::uuid,
            ${input.departmentId ?? null}::uuid,
            ${input.reason}::text,
            ${auth.actorUserId}::uuid,
            ${input.expiresAt ?? null}::timestamptz
          )
          RETURNING id
        `);
        const clearanceId = (res.rows[0] as { id: string }).id;

        if (canAttemptBootstrap) {
          const claim = await db.execute(sql`
            INSERT INTO app.tenant_clearance_bootstrap (
              tenant_id, bootstrapped_by_user_id, bootstrapped_membership_id,
              target_membership_id, clearance_id, classification_code
            )
            VALUES (
              ${auth.tenantId}::uuid,
              ${auth.actorUserId}::uuid,
              ${actorMembershipId}::uuid,
              ${input.membershipId}::uuid,
              ${clearanceId}::uuid,
              ${cls.code}::text
            )
            ON CONFLICT (tenant_id) DO NOTHING
            RETURNING tenant_id
          `);
          if (!claim.rows[0]) {
            throw new ForbiddenException({
              code: 'CLEARANCE_BOOTSTRAP_CONSUMED',
              message:
                'Initial tenant clearance bootstrap has already been completed and cannot be repeated.',
            });
          }
        }

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: canAttemptBootstrap
            ? 'document.clearance.bootstrapped'
            : 'document.clearance.granted',
          targetEntityType: 'membership_clearance',
          targetEntityId: clearanceId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            membership_id: input.membershipId,
            classification_code: input.classificationCode,
            scope_type: input.scopeType,
            company_id: input.companyId ?? null,
            department_id: input.departmentId ?? null,
            reason: input.reason,
            is_initial_bootstrap: canAttemptBootstrap,
          },
        });
        const rows = await dbListMembershipClearances(db, auth.tenantId, input.membershipId);
        return mapClearanceRow(rows.find((r) => r.id === clearanceId)!);
      } catch (err) {
        if (err instanceof ForbiddenException) throw err;
        translateDocumentDbError(err, 'Unable to grant confidentiality clearance.');
      }
    });
  }

  async revokeClearance(
    principal: AuthenticatedPrincipal,
    clearanceId: string,
    reason: string,
  ): Promise<MembershipClearanceItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const existingRes = await db.execute(sql`
        SELECT id, membership_id, scope_type, company_id
        FROM app.membership_clearances
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${clearanceId}::uuid AND status = 'active'
        LIMIT 1
      `);
      const existing = existingRes.rows[0] as
        | { id: string; membership_id: string; scope_type: string; company_id: string | null }
        | undefined;
      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Active confidentiality clearance not found.',
        });
      }
      if (!existing.company_id) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'membership_clearance',
          clearanceId,
          'document:clearance_manage',
        );
      } else {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          existing.company_id!,
          'membership_clearance',
          clearanceId,
          'document:clearance_manage',
        );
      }
      await db.execute(sql`
        UPDATE app.membership_clearances
        SET status = 'revoked',
            revoked_by_user_id = ${auth.actorUserId}::uuid,
            revoked_at = now(),
            revocation_reason = ${reason}::text
        WHERE tenant_id = ${auth.tenantId}::uuid AND id = ${clearanceId}::uuid
      `);
      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'document.clearance.revoked',
        targetEntityType: 'membership_clearance',
        targetEntityId: clearanceId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { membership_id: existing.membership_id, reason },
      });
      const rows = await dbListMembershipClearances(db, auth.tenantId, existing.membership_id);
      return mapClearanceRow(rows.find((r) => r.id === clearanceId)!);
    });
  }
}
