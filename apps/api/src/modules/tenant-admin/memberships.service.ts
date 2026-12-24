import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AssignCompanyMembershipInput,
  AssignDepartmentMembershipInput,
  MembershipListQuery,
  PaginatedResponse,
  RoleScopeType,
  TenantMembershipDetailItem,
  TenantMembershipStatus,
  TenantMembershipSummaryItem,
  TenantMembershipType,
  UpdateMembershipInput,
} from '@v1-docstor/contracts';
import {
  and,
  assertTenantHasRemainingAdmin,
  companies,
  companyMemberships,
  dbRecordTenantAuditEvent,
  departmentMemberships,
  departments,
  eq,
  sql,
  sqlUuidArray,
  tenantMemberships,
} from '@v1-docstor/database';
import type { AuthenticatedPrincipal } from '../auth/auth.types.js';
import { SupabaseAdminService } from '../platform/supabase-admin.service.js';
import { TenantScopeService, translateTenantDbError } from './tenant-scope.service.js';

@Injectable()
export class MembershipsService {
  constructor(
    @Inject(TenantScopeService)
    private readonly scope: TenantScopeService,
    @Inject(SupabaseAdminService)
    private readonly supabaseAdmin: SupabaseAdminService,
  ) {}

  async listMemberships(
    principal: AuthenticatedPrincipal,
    query: MembershipListQuery,
  ): Promise<PaginatedResponse<TenantMembershipSummaryItem>> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'membership:read',
        'membership:manage',
        'membership:suspend',
        'membership:assign_scope',
      );
      if (allowedCompanyIds !== null && allowedCompanyIds.length === 0) {
        await this.scope.assertTenantPermission(db, auth, 'membership', null, 'membership:read');
      }

      const pattern = query.search ? `%${query.search}%` : null;
      const offset = (query.page - 1) * query.pageSize;
      const scopeFilter =
        allowedCompanyIds === null
          ? sql`true`
          : sql`EXISTS (
              SELECT 1 FROM app.company_memberships cm
              WHERE cm.tenant_id = tm.tenant_id
                AND cm.tenant_membership_id = tm.id
                AND cm.status = 'active'
                AND cm.company_id = ANY(${sqlUuidArray(allowedCompanyIds)})
            )`;

      const res = await db.execute(sql`
        SELECT
          tm.id,
          tm.user_profile_id,
          up.display_name,
          up.auth_user_id,
          up.status AS account_status,
          up.last_login_at,
          tm.membership_type,
          tm.status,
          tm.employee_reference,
          tm.job_title,
          tm.joined_at,
          tm.expires_at,
          tm.created_at,
          count(*) OVER()::text AS total_count
        FROM app.tenant_memberships tm
        INNER JOIN app.user_profiles up ON up.id = tm.user_profile_id
        WHERE tm.tenant_id = ${auth.tenantId}::uuid
          AND ${scopeFilter}
          AND (${query.status ?? null}::text IS NULL OR tm.status = ${query.status ?? null}::text)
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
            ${query.departmentId ?? null}::uuid IS NULL
            OR EXISTS (
              SELECT 1 FROM app.department_memberships dm2
              WHERE dm2.tenant_id = tm.tenant_id
                AND dm2.department_id = ${query.departmentId ?? null}::uuid
                AND dm2.status = 'active'
                AND ((dm2.tenant_membership_id=tm.id AND ${allowedCompanyIds === null}::boolean) OR EXISTS (
                  SELECT 1 FROM app.company_memberships cm3
                  WHERE cm3.id = dm2.company_membership_id
                    AND cm3.tenant_membership_id = tm.id
                ))
            )
          )
          AND (${pattern}::text IS NULL OR up.display_name ILIKE ${pattern} OR COALESCE(tm.employee_reference, '') ILIKE ${pattern} OR COALESCE(tm.job_title, '') ILIKE ${pattern})
        ORDER BY up.display_name ASC
        LIMIT ${query.pageSize}::integer
        OFFSET ${offset}::integer
      `);

      const rows = res.rows as Array<{
        id: string;
        user_profile_id: string;
        display_name: string;
        auth_user_id: string;
        account_status: string;
        last_login_at: Date | string | null;
        membership_type: string;
        status: string;
        employee_reference: string | null;
        job_title: string | null;
        joined_at: Date | string | null;
        expires_at: Date | string | null;
        created_at: Date | string;
        total_count: string;
      }>;

      const memberIds = rows.map((r) => r.id);
      const authUsersMap = await this.supabaseAdmin.listAuthUsersMap().catch(() => new Map());

      const companyAssignmentsMap = new Map<
        string,
        Array<{ id: string; name: string; isPrimary: boolean }>
      >();
      const deptAssignmentsMap = new Map<
        string,
        Array<{ id: string; name: string; companyId: string | null }>
      >();
      const roleAssignmentsMap = new Map<
        string,
        Array<{ id: string; name: string; code: string; scopeType: RoleScopeType }>
      >();

      if (memberIds.length > 0) {
        const cmRes = await db.execute(sql`
          SELECT cm.tenant_membership_id, c.id, c.display_name, cm.is_primary
          FROM app.company_memberships cm
          INNER JOIN app.companies c ON c.tenant_id = cm.tenant_id AND c.id = cm.company_id
          WHERE cm.tenant_id = ${auth.tenantId}::uuid
            AND cm.status = 'active'
            AND cm.tenant_membership_id = ANY(${sqlUuidArray(memberIds)})
        `);
        for (const r of cmRes.rows as Array<{
          tenant_membership_id: string;
          id: string;
          display_name: string;
          is_primary: boolean;
        }>) {
          const list = companyAssignmentsMap.get(r.tenant_membership_id) ?? [];
          list.push({ id: r.id, name: r.display_name, isPrimary: r.is_primary });
          companyAssignmentsMap.set(r.tenant_membership_id, list);
        }

        const dmRes = await db.execute(sql`
          SELECT coalesce(dm.tenant_membership_id,cm.tenant_membership_id) AS tenant_membership_id, d.id,d.name,d.company_id
          FROM app.department_memberships dm
          LEFT JOIN app.company_memberships cm ON cm.tenant_id = dm.tenant_id AND cm.id = dm.company_membership_id
          INNER JOIN app.departments d ON d.tenant_id = dm.tenant_id AND d.company_id IS NOT DISTINCT FROM dm.company_id AND d.id = dm.department_id
          WHERE dm.tenant_id = ${auth.tenantId}::uuid
            AND dm.status = 'active' AND (dm.company_id IS NOT NULL OR ${allowedCompanyIds === null}::boolean)
            AND coalesce(dm.tenant_membership_id,cm.tenant_membership_id) = ANY(${sqlUuidArray(memberIds)})
        `);
        for (const r of dmRes.rows as Array<{
          tenant_membership_id: string;
          id: string;
          name: string;
          company_id: string | null;
        }>) {
          const list = deptAssignmentsMap.get(r.tenant_membership_id) ?? [];
          list.push({ id: r.id, name: r.name, companyId: r.company_id });
          deptAssignmentsMap.set(r.tenant_membership_id, list);
        }

        const raRes = await db.execute(sql`
          SELECT ra.tenant_membership_id, r.id, r.name, r.code, ra.scope_type
          FROM app.role_assignments ra
          INNER JOIN app.roles r ON r.tenant_id = ra.tenant_id AND r.id = ra.role_id
          WHERE ra.tenant_id = ${auth.tenantId}::uuid
            AND ra.status = 'active'
            AND ra.tenant_membership_id = ANY(${sqlUuidArray(memberIds)})
        `);
        for (const r of raRes.rows as Array<{
          tenant_membership_id: string;
          id: string;
          name: string;
          code: string;
          scope_type: string;
        }>) {
          const list = roleAssignmentsMap.get(r.tenant_membership_id) ?? [];
          list.push({
            id: r.id,
            name: r.name,
            code: r.code,
            scopeType: r.scope_type as RoleScopeType,
          });
          roleAssignmentsMap.set(r.tenant_membership_id, list);
        }
      }

      return {
        items: rows.map((r) => ({
          id: r.id,
          userProfileId: r.user_profile_id,
          displayName: r.display_name,
          email: authUsersMap.get(r.auth_user_id)?.email ?? null,
          accountStatus: r.account_status,
          membershipType: r.membership_type as TenantMembershipType,
          status: r.status as TenantMembershipStatus,
          employeeReference: r.employee_reference,
          jobTitle: r.job_title,
          joinedAt: r.joined_at ? new Date(r.joined_at).toISOString() : null,
          lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
          expiresAt: r.expires_at ? new Date(r.expires_at).toISOString() : null,
          companies: companyAssignmentsMap.get(r.id) ?? [],
          departments: deptAssignmentsMap.get(r.id) ?? [],
          roles: roleAssignmentsMap.get(r.id) ?? [],
          createdAt: new Date(r.created_at).toISOString(),
        })),
        total: Number(rows[0]?.total_count ?? 0),
        page: query.page,
        pageSize: query.pageSize,
      };
    });
  }

  async getMembership(
    principal: AuthenticatedPrincipal,
    membershipId: string,
  ): Promise<TenantMembershipDetailItem> {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const allowedCompanyIds = this.scope.getAuthorisedCompanyIdsFor(
        auth,
        'membership:read',
        'membership:manage',
        'membership:suspend',
        'membership:assign_scope',
      );
      if (allowedCompanyIds !== null && allowedCompanyIds.length === 0) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'membership',
          membershipId,
          'membership:read',
        );
      }

      const res = await db.execute(sql`
        SELECT
          tm.id,
          tm.user_profile_id,
          up.display_name,
          up.auth_user_id,
          up.status AS account_status,
          up.last_login_at,
          tm.membership_type,
          tm.status,
          tm.employee_reference,
          tm.job_title,
          tm.joined_at,
          tm.expires_at,
          tm.created_at
        FROM app.tenant_memberships tm
        INNER JOIN app.user_profiles up ON up.id = tm.user_profile_id
        WHERE tm.tenant_id = ${auth.tenantId}::uuid
          AND tm.id = ${membershipId}::uuid
        LIMIT 1
      `);
      const row = res.rows[0] as
        | {
            id: string;
            user_profile_id: string;
            display_name: string;
            auth_user_id: string;
            account_status: string;
            last_login_at: Date | string | null;
            membership_type: string;
            status: string;
            employee_reference: string | null;
            job_title: string | null;
            joined_at: Date | string | null;
            expires_at: Date | string | null;
            created_at: Date | string;
          }
        | undefined;
      if (!row) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Membership not found.' });
      }

      const cmRes = await db.execute(sql`
        SELECT cm.id, cm.company_id, c.display_name, c.company_code, cm.job_title, cm.is_primary, cm.status, cm.assigned_at
        FROM app.company_memberships cm
        INNER JOIN app.companies c ON c.tenant_id = cm.tenant_id AND c.id = cm.company_id
        WHERE cm.tenant_id = ${auth.tenantId}::uuid
          AND cm.tenant_membership_id = ${membershipId}::uuid
        ORDER BY cm.is_primary DESC, c.display_name ASC
      `);
      const cmRows = cmRes.rows as Array<{
        id: string;
        company_id: string;
        display_name: string;
        company_code: string;
        job_title: string | null;
        is_primary: boolean;
        status: string;
        assigned_at: Date | string;
      }>;

      if (
        allowedCompanyIds !== null &&
        !cmRows.some((cm) => allowedCompanyIds.includes(cm.company_id) && cm.status === 'active')
      ) {
        await this.scope.assertTenantPermission(
          db,
          auth,
          'membership',
          membershipId,
          'membership:read',
        );
      }

      const dmRes = await db.execute(sql`
        SELECT dm.id, dm.company_membership_id, dm.department_id, d.name, d.code, dm.company_id, dm.status
        FROM app.department_memberships dm
        INNER JOIN app.departments d ON d.tenant_id = dm.tenant_id AND d.company_id IS NOT DISTINCT FROM dm.company_id AND d.id = dm.department_id
        LEFT JOIN app.company_memberships cm ON cm.tenant_id = dm.tenant_id AND cm.id = dm.company_membership_id
        WHERE dm.tenant_id = ${auth.tenantId}::uuid
          AND coalesce(dm.tenant_membership_id,cm.tenant_membership_id) = ${membershipId}::uuid AND (dm.company_id IS NOT NULL OR ${allowedCompanyIds === null}::boolean)
      `);
      const dmRows = dmRes.rows as Array<{
        id: string;
        company_membership_id: string | null;
        department_id: string;
        name: string;
        code: string;
        company_id: string | null;
        status: string;
      }>;

      const raRes = await db.execute(sql`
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
      const raRows = raRes.rows as Array<{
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
      }>;

      const authUsersMap = await this.supabaseAdmin.listAuthUsersMap().catch(() => new Map());

      return {
        id: row.id,
        userProfileId: row.user_profile_id,
        displayName: row.display_name,
        email: authUsersMap.get(row.auth_user_id)?.email ?? null,
        accountStatus: row.account_status,
        membershipType: row.membership_type as TenantMembershipType,
        status: row.status as TenantMembershipStatus,
        employeeReference: row.employee_reference,
        jobTitle: row.job_title,
        joinedAt: row.joined_at ? new Date(row.joined_at).toISOString() : null,
        lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
        expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
        companies: cmRows
          .filter((cm) => cm.status === 'active')
          .map((cm) => ({
            id: cm.company_id,
            name: cm.display_name,
            isPrimary: cm.is_primary,
          })),
        departments: dmRows
          .filter((dm) => dm.status === 'active')
          .map((dm) => ({ id: dm.department_id, name: dm.name, companyId: dm.company_id })),
        roles: raRows
          .filter((ra) => ra.status === 'active')
          .map((ra) => ({
            id: ra.role_id,
            name: ra.role_name,
            code: ra.role_code,
            scopeType: ra.scope_type as RoleScopeType,
          })),
        createdAt: new Date(row.created_at).toISOString(),
        groupDepartments: dmRows
          .filter((dm) => !dm.company_id && dm.status === 'active')
          .map((dm) => ({
            id: dm.id,
            departmentId: dm.department_id,
            departmentName: dm.name,
            departmentCode: dm.code,
            status: dm.status,
          })),
        companyMemberships: cmRows.map((cm) => ({
          id: cm.id,
          companyId: cm.company_id,
          companyName: cm.display_name,
          companyCode: cm.company_code,
          jobTitle: cm.job_title,
          isPrimary: cm.is_primary,
          status: cm.status,
          assignedAt: new Date(cm.assigned_at).toISOString(),
          departments: dmRows
            .filter((dm) => dm.company_membership_id === cm.id)
            .map((dm) => ({
              id: dm.id,
              departmentId: dm.department_id,
              departmentName: dm.name,
              departmentCode: dm.code,
              status: dm.status,
            })),
        })),
        roleAssignments: raRows.map((ra) => ({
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
        })),
      };
    });
  }

  async updateMembership(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    input: UpdateMembershipInput,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'membership',
        membershipId,
        'membership:manage',
      );

      const [existing] = await db
        .select()
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, auth.tenantId),
            eq(tenantMemberships.id, membershipId),
          ),
        )
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Membership not found.' });
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (input.membershipType !== undefined) patch.membershipType = input.membershipType;
      if (input.employeeReference !== undefined) patch.employeeReference = input.employeeReference;
      if (input.jobTitle !== undefined) patch.jobTitle = input.jobTitle;
      if (input.expiresAt !== undefined)
        patch.expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

      try {
        await db
          .update(tenantMemberships)
          .set(patch)
          .where(
            and(
              eq(tenantMemberships.tenantId, auth.tenantId),
              eq(tenantMemberships.id, membershipId),
            ),
          );

        if (input.expiresAt) {
          await assertTenantHasRemainingAdmin(db, { tenantId: auth.tenantId });
        }

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'membership.updated',
          targetEntityType: 'tenant_membership',
          targetEntityId: membershipId,
          outcome: 'success',
          correlationId: auth.correlationId,
          afterState: { ...input },
        });
      } catch (err) {
        translateTenantDbError(err, 'Unable to update membership.');
      }

      return { id: membershipId, status: existing.status };
    });
  }

  async transitionMembershipStatus(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    targetStatus: 'suspended' | 'active' | 'revoked',
    reason: string,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertTenantPermission(
        db,
        auth,
        'membership',
        membershipId,
        'membership:suspend',
        'membership:manage',
      );

      const [existing] = await db
        .select()
        .from(tenantMemberships)
        .where(
          and(
            eq(tenantMemberships.tenantId, auth.tenantId),
            eq(tenantMemberships.id, membershipId),
          ),
        )
        .limit(1);
      if (!existing) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Membership not found.' });
      }
      if (existing.status === 'revoked') {
        throw new ConflictException({
          code: 'INVALID_LIFECYCLE',
          message: 'Revoked memberships cannot be modified.',
        });
      }

      try {
        if (targetStatus === 'suspended' || targetStatus === 'revoked') {
          await assertTenantHasRemainingAdmin(db, {
            tenantId: auth.tenantId,
            excludedMembershipId: membershipId,
          });
        }

        await db
          .update(tenantMemberships)
          .set({
            status: targetStatus,
            suspendedAt: targetStatus === 'suspended' ? new Date() : null,
            revokedAt: targetStatus === 'revoked' ? new Date() : null,
            revokedByUserId: targetStatus === 'revoked' ? auth.actorUserId : null,
            revocationReason: targetStatus === 'active' ? null : reason,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(tenantMemberships.tenantId, auth.tenantId),
              eq(tenantMemberships.id, membershipId),
            ),
          );
        if (targetStatus === 'suspended' || targetStatus === 'revoked') {
          await db.execute(sql`
            DELETE FROM app.push_subscriptions
            WHERE tenant_id = ${auth.tenantId}::uuid AND membership_id = ${membershipId}::uuid
          `);
        }

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType:
            targetStatus === 'suspended'
              ? 'membership.suspended'
              : targetStatus === 'active'
                ? 'membership.reactivated'
                : 'membership.revoked',
          targetEntityType: 'tenant_membership',
          targetEntityId: membershipId,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { reason },
          beforeState: { status: existing.status },
          afterState: { status: targetStatus },
        });
      } catch (err) {
        translateTenantDbError(err, 'Unable to change membership status.');
      }

      return { id: membershipId, status: targetStatus };
    });
  }

  async assignCompanyMembership(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    input: AssignCompanyMembershipInput,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertCompanyPermission(
        db,
        auth,
        input.companyId,
        'company_membership',
        membershipId,
        'membership:assign_scope',
        'membership:manage',
      );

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
      if (!member) {
        throw new NotFoundException({ code: 'NOT_FOUND', message: 'Membership not found.' });
      }

      const [company] = await db
        .select()
        .from(companies)
        .where(and(eq(companies.tenantId, auth.tenantId), eq(companies.id, input.companyId)))
        .limit(1);
      if (!company || company.status !== 'active') {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Company must exist and be active in this tenant.',
        });
      }

      try {
        if (input.isPrimary) {
          await db
            .update(companyMemberships)
            .set({ isPrimary: false, updatedAt: new Date() })
            .where(
              and(
                eq(companyMemberships.tenantId, auth.tenantId),
                eq(companyMemberships.tenantMembershipId, membershipId),
              ),
            );
        }

        const [created] = await db
          .insert(companyMemberships)
          .values({
            tenantId: auth.tenantId,
            tenantMembershipId: membershipId,
            companyId: input.companyId,
            jobTitle: input.jobTitle ?? null,
            isPrimary: input.isPrimary,
            status: 'active',
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          })
          .onConflictDoUpdate({
            target: [
              companyMemberships.tenantId,
              companyMemberships.tenantMembershipId,
              companyMemberships.companyId,
            ],
            set: {
              status: 'active',
              isPrimary: input.isPrimary,
              jobTitle: input.jobTitle ?? null,
              revokedAt: null,
              updatedAt: new Date(),
            },
          })
          .returning();

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'membership.company.assigned',
          targetEntityType: 'company_membership',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: { company_id: input.companyId, tenant_membership_id: membershipId },
        });

        return { id: created!.id, companyId: input.companyId, status: 'active' };
      } catch (err) {
        translateTenantDbError(err, 'Unable to assign company membership.');
      }
    });
  }

  async revokeCompanyMembership(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    companyMembershipId: string,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(companyMemberships)
        .where(
          and(
            eq(companyMemberships.tenantId, auth.tenantId),
            eq(companyMemberships.tenantMembershipId, membershipId),
            eq(companyMemberships.id, companyMembershipId),
          ),
        )
        .limit(1);
      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Company membership not found.',
        });
      }

      await this.scope.assertCompanyPermission(
        db,
        auth,
        existing.companyId,
        'company_membership',
        companyMembershipId,
        'membership:assign_scope',
        'membership:manage',
      );

      await db
        .update(companyMemberships)
        .set({ status: 'revoked', isPrimary: false, revokedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(companyMemberships.tenantId, auth.tenantId),
            eq(companyMemberships.id, companyMembershipId),
          ),
        );

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'membership.company.revoked',
        targetEntityType: 'company_membership',
        targetEntityId: companyMembershipId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: { company_id: existing.companyId, tenant_membership_id: membershipId },
      });

      return { id: companyMembershipId, status: 'revoked' };
    });
  }

  async assignDepartmentMembership(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    input: AssignDepartmentMembershipInput,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      await this.scope.assertOwnerPermission(
        db,
        auth,
        input.companyId,
        'department_membership',
        membershipId,
        'membership:assign_scope',
        'membership:manage',
      );

      let placementId: string | null = null;
      if (input.companyId) {
        const [cm] = await db
          .select()
          .from(companyMemberships)
          .where(
            and(
              eq(companyMemberships.tenantId, auth.tenantId),
              eq(companyMemberships.tenantMembershipId, membershipId),
              eq(companyMemberships.companyId, input.companyId),
              eq(companyMemberships.status, 'active'),
            ),
          )
          .limit(1);
        if (!cm) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: 'Assign the member to this company before adding a department.',
          });
        }

        placementId = cm.id;
      } else {
        const member = await db.execute(
          sql`SELECT 1 FROM app.tenant_memberships WHERE tenant_id=${auth.tenantId}::uuid AND id=${membershipId}::uuid AND status='active'`,
        );
        if (!member.rows.length)
          throw new BadRequestException('Select an active member of this workspace.');
      }
      const [dept] = await db
        .select()
        .from(departments)
        .where(
          and(
            eq(departments.tenantId, auth.tenantId),
            sql`${departments.companyId} IS NOT DISTINCT FROM ${input.companyId}::uuid`,
            eq(departments.id, input.departmentId),
            eq(departments.status, 'active'),
          ),
        )
        .limit(1);
      if (!dept) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Select an active department in the chosen scope.',
        });
      }

      try {
        const [created] = await db
          .insert(departmentMemberships)
          .values({
            tenantId: auth.tenantId,
            companyId: input.companyId,
            companyMembershipId: placementId,
            tenantMembershipId: placementId ? null : membershipId,
            departmentId: input.departmentId,
            status: 'active',
          })
          .onConflictDoUpdate({
            target: !placementId
              ? [
                  departmentMemberships.tenantId,
                  departmentMemberships.tenantMembershipId,
                  departmentMemberships.departmentId,
                ]
              : [
                  departmentMemberships.tenantId,
                  departmentMemberships.companyId,
                  departmentMemberships.companyMembershipId,
                  departmentMemberships.departmentId,
                ],
            set: { status: 'active', revokedAt: null, updatedAt: new Date() },
          })
          .returning();

        await dbRecordTenantAuditEvent(db, {
          tenantId: auth.tenantId,
          actorUserId: auth.actorUserId,
          eventType: 'membership.department.assigned',
          targetEntityType: 'department_membership',
          targetEntityId: created!.id,
          outcome: 'success',
          correlationId: auth.correlationId,
          metadata: {
            company_id: input.companyId,
            department_id: input.departmentId,
            tenant_membership_id: membershipId,
          },
        });

        return { id: created!.id, departmentId: input.departmentId, status: 'active' };
      } catch (err) {
        translateTenantDbError(err, 'Unable to assign department membership.');
      }
    });
  }

  async revokeDepartmentMembership(
    principal: AuthenticatedPrincipal,
    membershipId: string,
    departmentMembershipId: string,
  ) {
    return this.scope.runInTenant(principal, async (db, auth) => {
      const [existing] = await db
        .select()
        .from(departmentMemberships)
        .where(
          and(
            eq(departmentMemberships.tenantId, auth.tenantId),
            eq(departmentMemberships.id, departmentMembershipId),
            sql`(${departmentMemberships.tenantMembershipId}=${membershipId}::uuid OR EXISTS (SELECT 1 FROM app.company_memberships cm WHERE cm.tenant_id=${auth.tenantId}::uuid AND cm.id=${departmentMemberships.companyMembershipId} AND cm.tenant_membership_id=${membershipId}::uuid))`,
          ),
        )
        .limit(1);
      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: 'Department membership not found.',
        });
      }

      await this.scope.assertOwnerPermission(
        db,
        auth,
        existing.companyId,
        'department_membership',
        departmentMembershipId,
        'membership:assign_scope',
        'membership:manage',
      );

      await db
        .update(departmentMemberships)
        .set({ status: 'revoked', revokedAt: new Date(), updatedAt: new Date() })
        .where(
          and(
            eq(departmentMemberships.tenantId, auth.tenantId),
            eq(departmentMemberships.id, departmentMembershipId),
          ),
        );

      await dbRecordTenantAuditEvent(db, {
        tenantId: auth.tenantId,
        actorUserId: auth.actorUserId,
        eventType: 'membership.department.revoked',
        targetEntityType: 'department_membership',
        targetEntityId: departmentMembershipId,
        outcome: 'success',
        correlationId: auth.correlationId,
        metadata: {
          company_id: existing.companyId,
          department_id: existing.departmentId,
          tenant_membership_id: membershipId,
        },
      });

      return { id: departmentMembershipId, status: 'revoked' };
    });
  }
}
