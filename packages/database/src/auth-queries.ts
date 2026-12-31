import { and, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { DatabaseClient } from './client.js';
import { companies, departments } from './schema/organisation.js';
import { permissions, roleAssignments, rolePermissions, roles } from './schema/rbac.js';
import { tenantSettings, tenantStorageUsage } from './schema/tenants.js';

export interface DbIdentityLookupRow {
  id: string;
  auth_user_id: string;
  display_name: string;
  first_name: string | null;
  last_name: string | null;
  status: string;
  last_login_at: Date | string | null;
  platform_assignment_id: string | null;
  platform_role: string | null;
  platform_status: string | null;
}

export interface DbWorkspaceRow {
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  tenant_lifecycle_status: string;
  membership_id: string;
  membership_status: string;
}

export interface DbRoleAssignmentRow {
  assignmentId: string;
  scopeLevel: string;
  companyId: string | null;
  companyName: string | null;
  departmentId: string | null;
  departmentName: string | null;
  roleCode: string;
  roleName: string;
}

export async function lookupUserIdentity(
  db: DatabaseClient,
  authUserId: string,
): Promise<DbIdentityLookupRow | null> {
  const result = await db.execute(sql`SELECT * FROM app.lookup_user_identity(${authUserId}::uuid)`);
  return (result.rows[0] as DbIdentityLookupRow | undefined) ?? null;
}

// Both bootstrap functions already enforce account and membership boundaries. This
// returns only workspace identifiers for the guard, never a client-supplied tenant.
export async function lookupRequestIdentity(db: DatabaseClient, authUserId: string) {
  const result = await db.execute(sql`SELECT i.*,
 ARRAY(SELECT w.tenant_id::text FROM app.list_user_workspaces(i.id) w WHERE i.status='active') AS workspace_ids
 FROM app.lookup_user_identity(${authUserId}::uuid) i`);
  return result.rows[0] as (DbIdentityLookupRow & { workspace_ids: string[] }) | undefined;
}

export async function listUserWorkspaces(
  db: DatabaseClient,
  userProfileId: string,
): Promise<DbWorkspaceRow[]> {
  const result = await db.execute(
    sql`SELECT * FROM app.list_user_workspaces(${userProfileId}::uuid)`,
  );
  return result.rows as unknown as DbWorkspaceRow[];
}

export async function listActiveRoleAssignments(
  db: DatabaseClient,
  params: { tenantId: string; membershipId: string },
): Promise<DbRoleAssignmentRow[]> {
  return (
    db
      .select({
        assignmentId: roleAssignments.id,
        scopeLevel: roleAssignments.scopeType,
        companyId: roleAssignments.companyId,
        companyName: companies.displayName,
        departmentId: roleAssignments.departmentId,
        departmentName: departments.name,
        roleCode: roles.code,
        roleName: roles.name,
      })
      .from(roleAssignments)
      .innerJoin(
        roles,
        and(eq(roles.tenantId, roleAssignments.tenantId), eq(roles.id, roleAssignments.roleId)),
      )
      .leftJoin(
        companies,
        and(
          eq(companies.tenantId, roleAssignments.tenantId),
          eq(companies.id, roleAssignments.companyId),
        ),
      )
      .leftJoin(
        departments,
        and(
          eq(departments.tenantId, roleAssignments.tenantId),
          eq(departments.id, roleAssignments.departmentId),
        ),
      )
      .where(
        and(
          eq(roleAssignments.tenantId, params.tenantId),
          eq(roleAssignments.tenantMembershipId, params.membershipId),
          eq(roleAssignments.status, 'active'),
          eq(roles.status, 'active'),
          or(isNull(roleAssignments.expiresAt), gt(roleAssignments.expiresAt, new Date())),
        ),
      )
      // Presentation order for the account footer only. All roles still contribute grants.
      .orderBy(
        sql`(${roleAssignments.scopeType}='tenant') DESC`,
        sql`EXISTS (SELECT 1 FROM app.company_memberships cm
         WHERE cm.tenant_id=${roleAssignments.tenantId} AND cm.tenant_membership_id=${roleAssignments.tenantMembershipId}
           AND cm.company_id=coalesce(${roleAssignments.companyId},${departments.companyId})
           AND cm.status='active' AND cm.is_primary AND (cm.expires_at IS NULL OR cm.expires_at>now())
           AND EXISTS (SELECT FROM app.companies c WHERE c.tenant_id=cm.tenant_id AND c.id=cm.company_id AND c.status='active')) DESC`,
        sql`(${roleAssignments.scopeType}='company') DESC`,
        roles.name,
        roleAssignments.id,
      )
  );
}

type PermissionRow = {
  permissionCode: string;
  scopeType: string;
  companyId: string | null;
  departmentId: string | null;
};
type Actor = { tenantId: string; userProfileId: string };
type PermissionFilter = {
  companyId?: string | null;
  departmentId?: string | null;
  strictTenantScope?: boolean;
};

function activePermissions(db: DatabaseClient, params: Actor) {
  return db
    .select({
      permissionCode: rolePermissions.permissionCode,
      scopeType: roleAssignments.scopeType,
      companyId: roleAssignments.companyId,
      departmentId: roleAssignments.departmentId,
    })
    .from(roleAssignments)
    .innerJoin(
      roles,
      and(eq(roles.tenantId, roleAssignments.tenantId), eq(roles.id, roleAssignments.roleId)),
    )
    .innerJoin(
      rolePermissions,
      and(eq(rolePermissions.tenantId, roles.tenantId), eq(rolePermissions.roleId, roles.id)),
    )
    .innerJoin(
      permissions,
      and(eq(permissions.code, rolePermissions.permissionCode), eq(permissions.status, 'active')),
    )
    .where(
      and(
        eq(roleAssignments.tenantId, params.tenantId),
        eq(roleAssignments.status, 'active'),
        eq(roles.status, 'active'),
        or(isNull(roleAssignments.expiresAt), gt(roleAssignments.expiresAt, new Date())),
        sql`EXISTS (
          SELECT 1
          FROM app.tenant_memberships tm
          WHERE tm.id = ${roleAssignments.tenantMembershipId}
            AND tm.tenant_id = ${params.tenantId}
            AND tm.user_profile_id = ${params.userProfileId}
            AND tm.status = 'active'
            AND (tm.expires_at IS NULL OR tm.expires_at > now())
        )`,
      ),
    );
}
export async function evaluateTenantPermissions(
  db: DatabaseClient,
  params: Actor & PermissionFilter,
) {
  return permissionsForScope(await activePermissions(db, params), params);
}
export function permissionsForScope(
  rows: readonly PermissionRow[],
  params: PermissionFilter,
): string[] {
  const granted = new Set<string>();
  for (const row of rows) {
    if (row.scopeType === 'tenant') {
      granted.add(row.permissionCode);
    } else if (params.strictTenantScope) {
      continue;
    } else if (row.scopeType === 'company') {
      if ((!params.companyId && !params.departmentId) || row.companyId === params.companyId) {
        granted.add(row.permissionCode);
      }
    } else if (row.scopeType === 'department') {
      if (
        (!params.companyId && !params.departmentId) ||
        (Boolean(params.departmentId) &&
          row.departmentId === params.departmentId &&
          (!params.companyId || row.companyId === params.companyId))
      ) {
        granted.add(row.permissionCode);
      }
    }
  }

  return Array.from(granted).sort();
}

export interface ScopedPermissionMap {
  tenantPermissions: string[];
  companyPermissions: Record<string, string[]>;
  departmentPermissions: Record<string, string[]>;
  allPermissions: string[];
}

export async function evaluateScopedPermissions(
  db: DatabaseClient,
  params: { tenantId: string; userProfileId: string },
): Promise<ScopedPermissionMap> {
  return groupPermissions(await activePermissions(db, params));
}

export function groupPermissions(rows: readonly PermissionRow[]): ScopedPermissionMap {
  const tenantSet = new Set<string>();
  const companyMap = new Map<string, Set<string>>();
  const departmentMap = new Map<string, Set<string>>();
  const allSet = new Set<string>();

  for (const row of rows) {
    allSet.add(row.permissionCode);
    if (row.scopeType === 'tenant') {
      tenantSet.add(row.permissionCode);
    } else if (row.scopeType === 'company' && row.companyId) {
      let bucket = companyMap.get(row.companyId);
      if (!bucket) {
        bucket = new Set<string>();
        companyMap.set(row.companyId, bucket);
      }
      bucket.add(row.permissionCode);
    } else if (row.scopeType === 'department' && row.departmentId) {
      let bucket = departmentMap.get(row.departmentId);
      if (!bucket) {
        bucket = new Set<string>();
        departmentMap.set(row.departmentId, bucket);
      }
      bucket.add(row.permissionCode);
    }
  }

  const companyPermissions: Record<string, string[]> = {};
  for (const [id, set] of companyMap.entries()) {
    companyPermissions[id] = Array.from(set).sort();
  }

  const departmentPermissions: Record<string, string[]> = {};
  for (const [id, set] of departmentMap.entries()) {
    departmentPermissions[id] = Array.from(set).sort();
  }

  return {
    tenantPermissions: Array.from(tenantSet).sort(),
    companyPermissions,
    departmentPermissions,
    allPermissions: Array.from(allSet).sort(),
  };
}

// Read the membership and its current grants in one snapshot. Keep company and
// department together until scope matching has completed. An empty grant set is valid.
export async function readTenantAccess(db: DatabaseClient, params: Actor) {
  const rows = activePermissions(db, params);
  const result = await db.execute(sql`
 SELECT tm.id AS membership_id, COALESCE(ts.mfa_required,true) AS mfa_required,
   (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'permissionCode',p.permission_code,'scopeType',p.scope_type,
      'companyId',p.company_id,'departmentId',p.department_id
   )), '[]'::jsonb) FROM (${rows}) p) AS grants
 FROM app.tenant_memberships tm
 JOIN app.tenants t ON t.id=tm.tenant_id AND t.status IN ('active','read_only')
 LEFT JOIN app.tenant_settings ts ON ts.tenant_id=tm.tenant_id
 WHERE tm.tenant_id=${params.tenantId}::uuid AND tm.user_profile_id=${params.userProfileId}::uuid
   AND tm.status='active' AND (tm.expires_at IS NULL OR tm.expires_at>now())
 LIMIT 1`);
  const row = result.rows[0] as
    { membership_id: string; mfa_required: boolean; grants: PermissionRow[] } | undefined;
  return (
    row && { membershipId: row.membership_id, mfaRequired: row.mfa_required, grants: row.grants }
  );
}

export async function assertTenantHasRemainingAdmin(
  db: DatabaseClient,
  params: {
    tenantId: string;
    excludedMembershipId?: string | null;
    excludedAssignmentId?: string | null;
    excludedRoleId?: string | null;
  },
): Promise<void> {
  await db.execute(sql`
    SELECT app.assert_tenant_has_remaining_admin(
      ${params.tenantId}::uuid,
      ${params.excludedMembershipId ?? null}::uuid,
      ${params.excludedAssignmentId ?? null}::uuid,
      ${params.excludedRoleId ?? null}::uuid
    )
  `);
}

export async function getTenantMfaRequired(db: DatabaseClient, tenantId: string): Promise<boolean> {
  const rows = await db
    .select({ mfaRequired: tenantSettings.mfaRequired })
    .from(tenantSettings)
    .where(eq(tenantSettings.tenantId, tenantId))
    .limit(1);
  return rows[0]?.mfaRequired ?? true;
}

export async function getTenantStorageSummary(
  db: DatabaseClient,
  tenantId: string,
): Promise<{ allocatedQuotaBytes: string; usedBytes: string } | null> {
  const rows = await db
    .select({
      allocatedQuotaBytes: tenantStorageUsage.allocatedQuotaBytes,
      usedBytes: tenantStorageUsage.usedBytes,
    })
    .from(tenantStorageUsage)
    .where(eq(tenantStorageUsage.tenantId, tenantId))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  return {
    allocatedQuotaBytes: row.allocatedQuotaBytes.toString(),
    usedBytes: row.usedBytes.toString(),
  };
}

export interface DbPrivilegedSessionTouchResult {
  allowed: boolean;
  denial_reason: string | null;
  first_seen_at: Date | string;
  last_seen_at: Date | string;
}

export async function touchPrivilegedSession(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    sessionKey: string;
    authSessionId: string;
    idleMinutes: number;
    maxSessionHours: number;
    claimOriginAt?: Date | null;
  },
): Promise<DbPrivilegedSessionTouchResult> {
  const result = await db.execute(sql`
    SELECT * FROM app.touch_privileged_session(
      ${params.actorUserId}::uuid,
      ${params.sessionKey}::text,
      ${params.authSessionId}::text,
      ${params.idleMinutes}::integer,
      ${params.maxSessionHours}::integer,
      ${params.claimOriginAt ? params.claimOriginAt.toISOString() : null}::timestamptz
    )
  `);
  const row = result.rows[0] as unknown as DbPrivilegedSessionTouchResult | undefined;
  if (!row) {
    throw new Error('app.touch_privileged_session returned no row.');
  }
  return row;
}

export async function revokePrivilegedSession(
  db: DatabaseClient,
  params: {
    actorUserId: string;
    sessionKey: string;
    authSessionId: string;
  },
): Promise<void> {
  await db.execute(sql`
    SELECT app.revoke_privileged_session(
      ${params.actorUserId}::uuid,
      ${params.sessionKey}::text,
      ${params.authSessionId}::text
    )
  `);
}

export async function activateUserProfile(
  db: DatabaseClient,
  params: {
    authUserId: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
  },
): Promise<{ id: string; status: string; display_name: string } | null> {
  const result = await db.execute(sql`
    SELECT * FROM app.activate_user_profile(
      ${params.authUserId}::uuid,
      ${params.displayName ?? null}::text,
      ${params.firstName ?? null}::text,
      ${params.lastName ?? null}::text
    )
  `);
  return (
    (result.rows[0] as { id: string; status: string; display_name: string } | undefined) ?? null
  );
}

export async function acceptPendingInvitation(
  db: DatabaseClient,
  params: {
    authUserId: string;
    emailNormalized: string;
    displayName?: string;
    firstName?: string;
    lastName?: string;
    invitationId?: string;
  },
): Promise<{
  user_profile_id: string;
  tenant_id: string;
  membership_id: string;
  invitation_id: string;
} | null> {
  const result = await db.execute(sql`
    SELECT * FROM app.accept_pending_invitation(
      ${params.authUserId}::uuid,
      ${params.emailNormalized}::text,
      ${params.displayName ?? null}::text,
      ${params.firstName ?? null}::text,
      ${params.lastName ?? null}::text,
      ${params.invitationId ?? null}::uuid
    )
  `);
  return (
    (result.rows[0] as
      | {
          user_profile_id: string;
          tenant_id: string;
          membership_id: string;
          invitation_id: string;
        }
      | undefined) ?? null
  );
}

export async function recordUserLogin(db: DatabaseClient, userProfileId: string): Promise<void> {
  await db.execute(sql`SELECT app.record_user_login(${userProfileId}::uuid)`);
}

export async function getPlatformBootstrapStatus(
  db: DatabaseClient,
): Promise<{ bootstrapCompleted: boolean; tenantCount: number }> {
  const result = await db.execute(sql`SELECT * FROM app.get_platform_bootstrap_status()`);
  const row = result.rows[0] as
    { bootstrap_completed: boolean; tenant_count: string | number } | undefined;
  return {
    bootstrapCompleted: Boolean(row?.bootstrap_completed),
    tenantCount: Number(row?.tenant_count ?? 0),
  };
}

export async function recordSecurityAuditEvent(
  db: DatabaseClient,
  input: {
    tenantId?: string | null;
    actorUserId?: string | null;
    actorType: 'user' | 'platform_admin' | 'system';
    eventType: string;
    targetEntityType: string;
    targetEntityId?: string | null;
    outcome: 'success' | 'denied' | 'failure';
    correlationId?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await db.execute(sql`
    SELECT audit.record_security_event(
      ${input.tenantId ?? null}::uuid,
      ${input.actorUserId ?? null}::uuid,
      ${input.actorType}::text,
      ${input.eventType}::text,
      ${input.targetEntityType}::text,
      ${input.targetEntityId ?? null}::text,
      ${input.outcome}::text,
      ${input.correlationId ?? null}::text,
      ${JSON.stringify(input.metadata ?? {})}::jsonb
    )
  `);
}
