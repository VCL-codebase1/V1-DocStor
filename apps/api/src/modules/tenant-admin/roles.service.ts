import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AssignRoleInput,
  CreateRoleInput,
  DuplicateRoleInput,
  PaginatedResponse,
  PermissionCatalogueItem,
  PermissionCatalogueQuery,
  RoleAssignmentItem,
  RoleDetailItem,
  RoleListQuery,
  RoleScopeType,
  RoleStatus,
  RoleSummaryItem,
  UpdateRoleInput,
} from '@v1-docstor/contracts';
import {
  and,
  assertTenantHasRemainingAdmin,
  companies,
  dbListPermissionsCatalogue,
  dbListRoles,
  dbRecordTenantAuditEvent,
  departments,
  eq,
  roleAssignments,
  rolePermissions,
  roles,
  sql,
  tenantMemberships,
  type DbRoleRow,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { permissionComparison } from './permission-comparison.js';
import { TenantScopeService, translateTenantDbError } from './tenant-scope.service.js';

function mapRoleRow(row: DbRoleRow): RoleSummaryItem {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    isSystemTemplate: row.is_system_template,
    status: row.status as RoleStatus,
    allowedScopes: (row.allowed_scopes ?? ['tenant', 'company']) as RoleScopeType[],
    permissionCount: Number(row.permission_count),
    activeAssignmentCount: Number(row.active_assignment_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

@Injectable()
export class RolesService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
  ) {}

  async listPermissions(
    principal: AuthenticatedPrincipal,
    query: PermissionCatalogueQuery = {},
  ): Promise<PermissionCatalogueItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const canRead =
        this.scope.hasTenantPermission(auth, 'rbac:read', 'rbac:manage', 'rbac:role_create') ||
        (this.scope.getAuthorisedCompanyIdsFor(auth, 'rbac:read', 'rbac:role_assign')?.length ??
          0) > 0;
      if (!canRead) {
        await this.scope.assertTenantPermission(db, auth, 'permissions', null, 'rbac:read');
      }

      const compare = permissionComparison(this.scope, auth, query);
      const rows = await dbListPermissionsCatalogue(db);
      return rows.map((row) => ({
        code: row.code,
        module: row.module,
        actionGroup: row.action_group,
        description: row.description,
        isPrivileged: row.is_privileged,
        isDelegable: row.is_delegable,
        moduleAvailable: row.module_available,
        supportedScopes: (row.supported_scopes ?? [
          'tenant',
          'company',
          'department',
        ]) as RoleScopeType[],
        status: row.status,
        ...compare(row.code, row.is_delegable),
      }));
    });
  }

  async listRoles(
    principal: AuthenticatedPrincipal,
    query: RoleListQuery,
  ): Promise<PaginatedResponse<RoleSummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const canRead =
        this.scope.hasTenantPermission(
          auth,
          'rbac:read',
          'rbac:manage',
          'rbac:role_create',
          'rbac:role_assign',
          'membership:invite',
        ) ||
        (this.scope.getAuthorisedCompanyIdsFor(
          auth,
          'rbac:read',
          'rbac:role_assign',
          'membership:invite',
        )?.length ?? 0) > 0;
      if (!canRead) {
        await this.scope.assertTenantPermission(db, auth, 'roles', null, 'rbac:read');
      }

      const offset = (query.page - 1) * query.pageSize;
      const rows = await dbListRoles(db, {
        tenantId: auth.tenantId,
        type: query.type,
        status: query.status,
        search: query.search,
        limit: query.pageSize,
        offset,
      });

      return {
        items: rows.map(mapRoleRow),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getRole(principal: AuthenticatedPrincipal, roleId: string): Promise<RoleDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const canRead =
        this.scope.hasTenantPermission(
          auth,
          'rbac:read',
          'rbac:manage',
          'rbac:role_create',
          'rbac:role_update',
        ) ||
        (this.scope.getAuthorisedCompanyIdsFor(auth, 'rbac:read', 'rbac:role_assign')?.length ??
          0) > 0;
      if (!canRead) {
        await this.scope.assertTenantPermission(db, auth, 'role', roleId, 'rbac:read');
      }

      const rows = await dbListRoles(db, {
        tenantId: auth.tenantId,
        type: 'all',
        limit: 200,
        offset: 0,
      });
      const roleRow = rows.find((r) => r.id === roleId);
      if (!roleRow) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Role not found.' });
      }

      const permRows = await db
        .select({ code: rolePermissions.permissionCode })
        .from(rolePermissions)
        .where(
          and(eq(rolePermissions.tenantId, auth.tenantId), eq(rolePermissions.roleId, roleId)),
        );

      return {
        ...mapRoleRow(roleRow),
        permissionCodes: permRows.map((p) => p.code).sort(),
      };
    });
  }

  async createRole(
    principal: AuthenticatedPrincipal,
    input: CreateRoleInput,
  ): Promise<RoleDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'role',
        null,
        'rbac:role_create',
        'rbac:manage',
      );

      const catalogRows = await dbListPermissionsCatalogue(db);
      const catalogMap = new Map(catalogRows.map((r) => [r.code, { isDelegable: r.is_delegable }]));

      if (input.permissionCodes.length > 0) {
        await this.scope.assertDelegationCeiling(db, auth, {
          scopeType: 'tenant',
          permissionCodes: input.permissionCodes,
          delegableCatalog: catalogMap,
          targetEntityType: 'role',
          targetEntityId: null,
        });
      }

      try {
        const [created] = await db
          .insert(roles)
          .values({
            tenantId: auth.tenantId,
            code: input.code,
            name: input.name,
            description: input.description ?? null,
            isSystemTemplate: false,
            allowedScopes: input.allowedScopes,
            status: 'active',
          })
          .returning();

        const uniquePerms = Array.from(new Set(input.permissionCodes));
        if (uniquePerms.length > 0) {
          await db.insert(rolePermissions).values(
            uniquePerms.map((permissionCode) => ({
              tenantId: auth.tenantId,
              roleId: created!.id,
              permissionCode,
            })),
          );
        }

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'rbac.role.created',
          targetEntityType: 'role',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          afterState: {
            code: created!.code,
            name: created!.name,
            allowedScopes: input.allowedScopes,
            permissionCount: uniquePerms.length,
          },
        });

        const detailRows = await dbListRoles(db, {
          tenantId: auth.tenantId,
          type: 'custom',
          limit: 200,
          offset: 0,
        });
        const matched = detailRows.find((r) => r.id === created!.id)!;
        return {
          ...mapRoleRow(matched),
          permissionCodes: uniquePerms.sort(),
        };
      } catch (err) {
        translateTenantDbError(err, 'Unable to create custom role.');
      }
    });
  }

  async updateRole(
    principal: AuthenticatedPrincipal,
    roleId: string,
    input: UpdateRoleInput,
  ): Promise<RoleDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'role',
        roleId,
        'rbac:role_update',
        'rbac:manage',
      );

      const [existing] = await db
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId), eq(roles.id, roleId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Role not found.' });
      }
      if (existing.isSystemTemplate) {
        throw new ForbiddenException({
          code: 'SYSTEM_ROLE_PROTECTED',
          message:
            'System role templates are protected and cannot be modified. Duplicate it instead.',
        });
      }
      if (existing.status === 'archived') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Archived roles cannot be modified.',
        });
      }

      const currentPermsRows = await db
        .select({ code: rolePermissions.permissionCode })
        .from(rolePermissions)
        .where(
          and(eq(rolePermissions.tenantId, auth.tenantId), eq(rolePermissions.roleId, roleId)),
        );
      const currentPerms = currentPermsRows.map((p) => p.code);

      if (input.permissionCodes !== undefined) {
        const uniqueNext = Array.from(new Set(input.permissionCodes));
        const addedPerms = uniqueNext.filter((code) => !currentPerms.includes(code));

        // Block self-elevation: cannot add new permissions to a role currently assigned to self.
        if (addedPerms.length > 0) {
          const selfAssigned = await db.execute(sql`
            SELECT 1
            FROM app.role_assignments ra
            INNER JOIN app.tenant_memberships tm
              ON tm.tenant_id = ra.tenant_id AND tm.id = ra.tenant_membership_id
            WHERE ra.tenant_id = ${auth.tenantId}::uuid
              AND ra.role_id = ${roleId}::uuid
              AND ra.status = 'active'
              AND tm.user_profile_id = ${auth.actorUserId}::uuid
            LIMIT 1
          `);
          if (selfAssigned.rows.length > 0) {
            await dbRecordTenantAuditEvent(db, {
              tenantId: auth.tenantId,
              actorUserId: auth.actorUserId,
              eventType: 'rbac.escalation.self_elevation_denied',
              targetEntityType: 'role',
              targetEntityId: roleId,
              outcome: 'denied',
              correlationId: auth.correlationId,
              metadata: { added_permissions: addedPerms },
            });
            throw new ForbiddenException({
              code: 'SELF_ELEVATION_DENIED',
              message:
                'You cannot add permissions to a role currently assigned to your own account.',
            });
          }

          const catalogRows = await dbListPermissionsCatalogue(db);
          const catalogMap = new Map(
            catalogRows.map((r) => [r.code, { isDelegable: r.is_delegable }]),
          );
          await this.scope.assertDelegationCeiling(db, auth, {
            scopeType: 'tenant',
            permissionCodes: addedPerms,
            delegableCatalog: catalogMap,
            targetEntityType: 'role',
            targetEntityId: roleId,
          });
        }

        await db
          .delete(rolePermissions)
          .where(
            and(eq(rolePermissions.tenantId, auth.tenantId), eq(rolePermissions.roleId, roleId)),
          );
        if (uniqueNext.length > 0) {
          await db.insert(rolePermissions).values(
            uniqueNext.map((permissionCode) => ({
              tenantId: auth.tenantId,
              roleId,
              permissionCode,
            })),
          );
        }

        // Verify the tenant still retains at least one eligible active administrator after permission removal.
        const removedPerms = currentPerms.filter((code) => !uniqueNext.includes(code));
        if (removedPerms.length > 0) {
          try {
            await assertTenantHasRemainingAdmin(db, { tenantId: auth.tenantId });
          } catch (err) {
            translateTenantDbError(err, 'Unable to update role permissions.');
          }
        }
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (input.name !== undefined) patch.name = input.name;
      if (input.description !== undefined) patch.description = input.description;
      if (input.allowedScopes !== undefined) patch.allowedScopes = input.allowedScopes;

      await db
        .update(roles)
        .set(patch)
        .where(and(eq(roles.tenantId, auth.tenantId), eq(roles.id, roleId)));

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'rbac.role.updated',
        targetEntityType: 'role',
        targetEntityId: roleId,
        outcome: 'success',
        correlationId: auth.correlationId,
        beforeState: { name: existing.name, permissionCount: currentPerms.length },
        afterState: {
          name: input.name ?? existing.name,
          permissionCount:
            input.permissionCodes !== undefined
              ? new Set(input.permissionCodes).size
              : currentPerms.length,
        },
      });

      const detailRows = await dbListRoles(db, {
        tenantId: auth.tenantId,
        type: 'all',
        limit: 200,
        offset: 0,
      });
      const updated = detailRows.find((r) => r.id === roleId)!;
      const permRows = await db
        .select({ code: rolePermissions.permissionCode })
        .from(rolePermissions)
        .where(
          and(eq(rolePermissions.tenantId, auth.tenantId), eq(rolePermissions.roleId, roleId)),
        );

      return {
        ...mapRoleRow(updated),
        permissionCodes: permRows.map((p) => p.code).sort(),
      };
    });
  }

  async duplicateRole(
    principal: AuthenticatedPrincipal,
    roleId: string,
    input: DuplicateRoleInput,
  ): Promise<RoleDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'role',
        roleId,
        'rbac:role_create',
        'rbac:manage',
      );

      const [source] = await db
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId), eq(roles.id, roleId)))
        .limit(1);
      if (!source) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Source role not found.' });
      }

      const sourcePerms = await db
        .select({ code: rolePermissions.permissionCode })
        .from(rolePermissions)
        .where(
          and(eq(rolePermissions.tenantId, auth.tenantId), eq(rolePermissions.roleId, roleId)),
        );
      const permCodes = sourcePerms.map((p) => p.code);

      const catalogRows = await dbListPermissionsCatalogue(db);
      const catalogMap = new Map(catalogRows.map((r) => [r.code, { isDelegable: r.is_delegable }]));

      if (permCodes.length > 0) {
        await this.scope.assertDelegationCeiling(db, auth, {
          scopeType: 'tenant',
          permissionCodes: permCodes,
          delegableCatalog: catalogMap,
          targetEntityType: 'role',
          targetEntityId: roleId,
        });
      }

      try {
        const [created] = await db
          .insert(roles)
          .values({
            tenantId: auth.tenantId,
            code: input.code,
            name: input.name,
            description: input.description ?? source.description,
            isSystemTemplate: false,
            allowedScopes: source.allowedScopes,
            status: 'active',
          })
          .returning();

        if (permCodes.length > 0) {
          await db.insert(rolePermissions).values(
            permCodes.map((permissionCode) => ({
              tenantId: auth.tenantId,
              roleId: created!.id,
              permissionCode,
            })),
          );
        }

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'rbac.role.duplicated',
          targetEntityType: 'role',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { source_role_id: roleId },
        });

        const list = await dbListRoles(db, {
          tenantId: auth.tenantId,
          type: 'custom',
          limit: 200,
          offset: 0,
        });
        const matched = list.find((r) => r.id === created!.id)!;
        return {
          ...mapRoleRow(matched),
          permissionCodes: permCodes.sort(),
        };
      } catch (err) {
        translateTenantDbError(err, 'Unable to duplicate role.');
      }
    });
  }

  async archiveRole(principal: AuthenticatedPrincipal, roleId: string, reason: string) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'role',
        roleId,
        'rbac:role_update',
        'rbac:manage',
      );

      const [existing] = await db
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId), eq(roles.id, roleId)))
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Role not found.' });
      }
      if (existing.isSystemTemplate) {
        throw new ForbiddenException({
          code: 'SYSTEM_ROLE_PROTECTED',
          message: 'System role templates cannot be archived.',
        });
      }

      try {
        await assertTenantHasRemainingAdmin(db, {
          tenantId: auth.tenantId,
          excludedRoleId: roleId,
        });

        await db
          .update(roles)
          .set({ status: 'archived', updatedAt: new Date() })
          .where(and(eq(roles.tenantId, auth.tenantId), eq(roles.id, roleId)));

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'rbac.role.archived',
          targetEntityType: 'role',
          targetEntityId: roleId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { reason },
        });
      } catch (err) {
        translateTenantDbError(err, 'Unable to archive role.');
      }

      return { id: roleId, status: 'archived' };
    });
  }

  async listMembershipRoleAssignments(
    principal: AuthenticatedPrincipal,
    membershipId: string,
  ): Promise<RoleAssignmentItem[]> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const canRead =
        this.scope.hasTenantPermission(auth, 'rbac:read', 'membership:read') ||
        (this.scope.getAuthorisedCompanyIdsFor(auth, 'rbac:read', 'membership:read')?.length ?? 0) >
          0;
      if (!canRead) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'role_assignment',
          membershipId,
          'rbac:read',
        );
      }

      const res = await db.execute(sql`
        SELECT
          ra.id,
          ra.role_id,
          r.code AS role_code,
          r.name AS role_name,
          ra.scope_type,
          ra.company_id,
          c.display_name AS company_name,
          ra.department_id,
          d.name AS department_name,
          ra.status,
          ra.granted_at,
          ra.expires_at,
          ra.revoked_at,
          ra.revocation_reason
        FROM app.role_assignments ra
        INNER JOIN app.roles r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
        LEFT JOIN app.companies c ON c.tenant_id = ra.tenant_id AND c.id = ra.company_id
        LEFT JOIN app.departments d ON d.tenant_id = ra.tenant_id AND d.company_id IS NOT DISTINCT FROM ra.company_id AND d.id = ra.department_id
        WHERE ra.tenant_id = ${auth.tenantId}::uuid
          AND ra.tenant_membership_id = ${membershipId}::uuid
        ORDER BY ra.status ASC, ra.granted_at DESC
      `);

      return (
        res.rows as Array<{
          id: string;
          role_id: string;
          role_code: string;
          role_name: string;
          scope_type: string;
          company_id: string | null;
          company_name: string | null;
          department_id: string | null;
          department_name: string | null;
          status: string;
          granted_at: Date | string;
          expires_at: Date | string | null;
          revoked_at: Date | string | null;
          revocation_reason: string | null;
        }>
      ).map((ra) => ({
        id: ra.id,
        roleId: ra.role_id,
        roleCode: ra.role_code,
        roleName: ra.role_name,
        scopeType: ra.scope_type as RoleScopeType,
        companyId: ra.company_id,
        companyName: ra.company_name,
        departmentId: ra.department_id,
        departmentName: ra.department_name,
        status: ra.status,
        grantedAt: new Date(ra.granted_at).toISOString(),
        expiresAt: ra.expires_at ? new Date(ra.expires_at).toISOString() : null,
        revokedAt: ra.revoked_at ? new Date(ra.revoked_at).toISOString() : null,
        revocationReason: ra.revocation_reason,
      }));
    });
  }

  async assignRole(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    input: AssignRoleInput,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      if (!input.companyId) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'role_assignment',
          membershipId,
          'rbac:role_assign',
          'rbac:manage',
        );
      } else if (input.companyId) {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          input.companyId,
          'role_assignment',
          membershipId,
          'rbac:role_assign',
          'rbac:manage',
        );
      }

      const [member] = await db
        .select()
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, auth.tenantId),
            eq(tenantMemberships.id, membershipId),
          ),
        )
        .limit(1);
      if (!member || member.status !== 'active') {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Target membership must exist and be active in this tenant.',
        });
      }

      // Block self-elevation: a user may not assign roles to their own membership.
      if (member.userProfileId === auth.actorUserId) {
        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'rbac.escalation.self_elevation_denied',
          targetEntityType: 'tenant_membership',
          targetEntityId: membershipId,
          outcome: 'denied',
          correlationId: auth.correlationId,
          metadata: { role_id: input.roleId, scope_type: input.scopeType },
        });
        throw new ForbiddenException({
          code: 'SELF_ELEVATION_DENIED',
          message: 'You cannot assign roles to your own membership.',
        });
      }

      const [role] = await db
        .select()
        .from(roles)
        .where(and(eq(roles.tenantId, auth.tenantId), eq(roles.id, input.roleId)))
        .limit(1);
      if (!role || role.status !== 'active') {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Selected role must exist and be active in this tenant.',
        });
      }
      if (!role.allowedScopes.includes(input.scopeType)) {
        throw new BadRequestException({
          code: 'SCOPE_FORBIDDEN',
          message: `This role is restricted to scopes: ${role.allowedScopes.join(', ')}.`,
        });
      }

      if (input.companyId) {
        const [comp] = await db
          .select()
          .from(companies)
          .where(and(eq(companies.tenantId, auth.tenantId), eq(companies.id, input.companyId)))
          .limit(1);
        if (!comp || comp.status !== 'active') {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Assigned company must exist and be active.',
          });
        }
      }
      if (input.departmentId) {
        const [dept] = await db
          .select()
          .from(departments)
          .where(
            and(
              eq(departments.tenantId, auth.tenantId),
              sql`${departments.companyId} IS NOT DISTINCT FROM ${input.companyId ?? null}::uuid`,
              eq(departments.id, input.departmentId),
            ),
          )
          .limit(1);
        if (!dept || dept.status !== 'active') {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Select an active department in the chosen scope.',
          });
        }
      }

      const rolePermsRows = await db
        .select({ code: rolePermissions.permissionCode })
        .from(rolePermissions)
        .where(
          and(eq(rolePermissions.tenantId, auth.tenantId), eq(rolePermissions.roleId, role.id)),
        );
      const catalogRows = await dbListPermissionsCatalogue(db);
      const catalogMap = new Map(catalogRows.map((r) => [r.code, { isDelegable: r.is_delegable }]));

      await this.scope.assertDelegationCeiling(db, auth, {
        scopeType: input.scopeType,
        companyId: input.companyId,
        departmentId: input.departmentId,
        permissionCodes: rolePermsRows.map((p) => p.code),
        delegableCatalog: catalogMap,
        targetEntityType: 'role_assignment',
        targetEntityId: membershipId,
      });

      try {
        const [created] = await db
          .insert(roleAssignments)
          .values({
            tenantId: auth.tenantId,
            tenantMembershipId: membershipId,
            roleId: input.roleId,
            scopeType: input.scopeType,
            companyId: input.companyId ?? null,
            departmentId: input.departmentId ?? null,
            status: 'active',
            grantedByUserId: auth.actorUserId,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          })
          .returning();

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'rbac.role_assignment.granted',
          targetEntityType: 'role_assignment',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            tenant_membership_id: membershipId,
            role_id: input.roleId,
            scope_type: input.scopeType,
            company_id: input.companyId ?? null,
            department_id: input.departmentId ?? null,
          },
        });

        return { id: created!.id, status: 'active' };
      } catch (err) {
        translateTenantDbError(err, 'Unable to assign role.');
      }
    });
  }

  async revokeRoleAssignment(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    assignmentId: string,
    reason = 'Revoked by administrator',
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(roleAssignments)
        .where(
          and(
            eq(roleAssignments.tenantId, auth.tenantId),
            eq(roleAssignments.tenantMembershipId, membershipId),
            eq(roleAssignments.id, assignmentId),
          ),
        )
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Role assignment not found.' });
      }

      if (!existing.companyId) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'role_assignment',
          assignmentId,
          'rbac:role_assign',
          'rbac:manage',
        );
      } else if (existing.companyId) {
        await this.scope.assertCompanyPermission(
          db,
          auth,
          existing.companyId,
          'role_assignment',
          assignmentId,
          'rbac:role_assign',
          'rbac:manage',
        );
      }

      if (existing.status === 'revoked') {
        return { id: assignmentId, status: 'revoked' };
      }

      try {
        await assertTenantHasRemainingAdmin(db, {
          tenantId: auth.tenantId,
          excludedAssignmentId: assignmentId,
        });

        await db
          .update(roleAssignments)
          .set({
            status: 'revoked',
            revokedAt: new Date(),
            revokedByUserId: auth.actorUserId,
            revocationReason: reason,
            updatedAt: new Date(),
          })
          .where(
            and(eq(roleAssignments.tenantId, auth.tenantId), eq(roleAssignments.id, assignmentId)),
          );

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'rbac.role_assignment.revoked',
          targetEntityType: 'role_assignment',
          targetEntityId: assignmentId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            tenant_membership_id: membershipId,
            role_id: existing.roleId,
            company_id: existing.companyId,
            reason,
          },
        });
      } catch (err) {
        translateTenantDbError(err, 'Unable to revoke role assignment.');
      }

      return { id: assignmentId, status: 'revoked' };
    });
  }
}
