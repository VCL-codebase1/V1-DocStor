import { sql, type SQL } from 'drizzle-orm';
import type { DatabaseClient } from './client.js';

/**
 * Safely serialises a string array as a typed PostgreSQL `uuid[]` literal expression.
 * Drizzle's `sql` template expands raw JS arrays into parenthesised tuples `($1, $2)`
 * (or `()` when empty), which breaks PostgreSQL `ANY(...::uuid[])` syntax.
 */
export function sqlUuidArray(values: readonly string[]) {
  if (values.length === 0) {
    return sql`ARRAY[]::uuid[]`;
  }
  return sql`ARRAY[${sql.join(
    values.map((v) => sql`${v}::uuid`),
    sql`, `,
  )}]::uuid[]`;
}

/**
 * Safely serialises a string array as a typed PostgreSQL `text[]` literal expression.
 */
export function sqlTextArray(values: readonly string[]) {
  if (values.length === 0) {
    return sql`ARRAY[]::text[]`;
  }
  return sql`ARRAY[${sql.join(
    values.map((v) => sql`${v}::text`),
    sql`, `,
  )}]::text[]`;
}

export interface DbTenantSettingsRow {
  tenant_id: string;
  slug: string;
  display_name: string;
  legal_name: string;
  tenant_type: string;
  status: string;
  country_code: string;
  timezone: string;
  locale: string;
  mfa_required: boolean;
  session_timeout_minutes: number;
  default_review_cycle_days: number;
  invitation_expiry_hours: number;
  allow_company_branding_override: boolean;
  allow_company_review_override: boolean;
  allocated_quota_bytes: string;
  used_bytes: string;
  reserved_bytes: string;
  settings_reviewed_at: Date | string | null;
  updated_at: Date | string;
}

export interface DbTenantCountsRow {
  setup_reviewed: Date | string | null;
  libraries: string;
  active_departments: string;
  active_branches: string;
  total_companies: string;
  active_companies: string;
  total_departments: string;
  total_branches: string;
  active_members: string;
  pending_invitations: string;
  configured_roles: string;
  custom_roles: string;
  total_invitations: string;
  activated_non_creator_members: string;
}

export interface DbCompanyRow {
  id: string;
  tenant_id: string;
  parent_company_id: string | null;
  parent_company_name: string | null;
  display_name: string;
  legal_name: string;
  company_code: string;
  description: string | null;
  registration_reference: string | null;
  company_type: string;
  status: string;
  country_code: string;
  timezone: string;
  department_count: string;
  branch_count: string;
  active_member_count: string;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbDepartmentRow {
  id: string;
  tenant_id: string;
  company_id: string | null;
  coverage: 'all' | 'selected' | null;
  covered_companies: Array<{ id: string; name: string }>;
  company_name: string | null;
  parent_department_id: string | null;
  parent_department_name: string | null;
  name: string;
  code: string;
  description: string | null;
  status: string;
  member_count: string;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbBranchRow {
  id: string;
  tenant_id: string;
  company_id: string;
  company_name: string;
  name: string;
  code: string;
  branch_type: string;
  timezone: string;
  address_metadata: Record<string, unknown>;
  status: string;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbPermissionRow {
  code: string;
  module: string;
  action_group: string;
  description: string;
  is_privileged: boolean;
  is_delegable: boolean;
  module_available: boolean;
  supported_scopes: string[];
  status: string;
}

export interface DbRoleRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  is_system_template: boolean;
  status: string;
  allowed_scopes: string[];
  permission_count: string;
  active_assignment_count: string;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbAuditEventRow {
  id: string;
  tenant_id: string | null;
  actor_user_id: string | null;
  actor_display_name: string | null;
  actor_type: 'user' | 'platform_admin' | 'system';
  event_type: string;
  target_entity_type: string;
  target_entity_id: string | null;
  outcome: 'success' | 'denied' | 'failure';
  correlation_id: string | null;
  metadata: Record<string, unknown>;
  before_state: Record<string, unknown> | null;
  after_state: Record<string, unknown> | null;
  occurred_at: Date | string;
  total_count: string;
}

export async function dbRecordTenantAuditEvent(
  db: DatabaseClient,
  input: {
    tenantId: string;
    actorUserId: string;
    eventType: string;
    targetEntityType: string;
    targetEntityId?: string | null;
    outcome: 'success' | 'denied' | 'failure';
    correlationId?: string | null;
    metadata?: Record<string, unknown>;
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
  },
): Promise<void> {
  await db.execute(sql`
    INSERT INTO audit.events (
      tenant_id,
      actor_user_id,
      actor_type,
      event_type,
      target_entity_type,
      target_entity_id,
      outcome,
      correlation_id,
      metadata,
      before_state,
      after_state
    ) VALUES (
      ${input.tenantId}::uuid,
      ${input.actorUserId}::uuid,
      'user',
      ${input.eventType}::text,
      ${input.targetEntityType}::text,
      ${input.targetEntityId ?? null}::text,
      ${input.outcome}::text,
      ${input.correlationId ?? null}::text,
      ${JSON.stringify(input.metadata ?? {})}::jsonb,
      ${input.beforeState ? JSON.stringify(input.beforeState) : null}::jsonb,
      ${input.afterState ? JSON.stringify(input.afterState) : null}::jsonb
    )
  `);
}

export async function dbGetTenantSettings(
  db: DatabaseClient,
  tenantId: string,
): Promise<DbTenantSettingsRow | null> {
  const res = await db.execute(sql`
    SELECT
      t.id AS tenant_id,
      t.slug,
      t.display_name,
      t.legal_name,
      t.tenant_type,
      t.status,
      t.country_code,
      t.timezone,
      t.locale,
      ts.mfa_required,
      ts.session_timeout_minutes,
      ts.default_review_cycle_days,
      ts.invitation_expiry_hours,
      ts.allow_company_branding_override,
      ts.allow_company_review_override,
      tsu.allocated_quota_bytes::text AS allocated_quota_bytes,
      tsu.used_bytes::text AS used_bytes,tsu.reserved_bytes::text AS reserved_bytes,
      ts.settings_reviewed_at,
      ts.updated_at
    FROM app.tenants t
    INNER JOIN app.tenant_settings ts ON ts.tenant_id = t.id
    INNER JOIN app.tenant_storage_usage tsu ON tsu.tenant_id = t.id
    WHERE t.id = ${tenantId}::uuid
    LIMIT 1
  `);
  return (res.rows[0] as unknown as DbTenantSettingsRow | undefined) ?? null;
}

export async function dbGetTenantCounts(
  db: DatabaseClient,
  tenantId: string,
  allowedCompanyIds: string[] | null,
): Promise<DbTenantCountsRow> {
  const companyFilter =
    allowedCompanyIds === null
      ? sql`true`
      : allowedCompanyIds.length === 0
        ? sql`false`
        : sql`id = ANY(${sqlUuidArray(allowedCompanyIds)})`;

  const childCompanyFilter =
    allowedCompanyIds === null
      ? sql`true`
      : allowedCompanyIds.length === 0
        ? sql`false`
        : sql`company_id = ANY(${sqlUuidArray(allowedCompanyIds)})`;

  const memberScopeFilter =
    allowedCompanyIds === null
      ? sql`true`
      : allowedCompanyIds.length === 0
        ? sql`false`
        : sql`EXISTS (
            SELECT 1
            FROM app.company_memberships cm
            WHERE cm.tenant_id = tm.tenant_id
              AND cm.tenant_membership_id = tm.id
              AND cm.status = 'active'
              AND cm.company_id = ANY(${sqlUuidArray(allowedCompanyIds)})
          )`;

  const res = await db.execute(sql`
    SELECT
      (SELECT count(*)::text FROM app.companies WHERE tenant_id = ${tenantId}::uuid AND status <> 'archived' AND ${companyFilter}) AS total_companies,
 (SELECT settings_reviewed_at FROM app.tenant_settings WHERE tenant_id=${tenantId}::uuid) AS setup_reviewed,
 (SELECT count(*)::text FROM app.document_libraries WHERE tenant_id=${tenantId}::uuid AND status='active') AS libraries,
 (SELECT count(*)::text FROM app.departments WHERE tenant_id=${tenantId}::uuid AND status='active' AND ${childCompanyFilter}) AS active_departments,
 (SELECT count(*)::text FROM app.branches WHERE tenant_id=${tenantId}::uuid AND status='active' AND ${childCompanyFilter}) AS active_branches,
      (SELECT count(*)::text FROM app.companies WHERE tenant_id = ${tenantId}::uuid AND status = 'active' AND ${companyFilter}) AS active_companies,
      (SELECT count(*)::text FROM app.departments WHERE tenant_id = ${tenantId}::uuid AND status <> 'archived' AND ${childCompanyFilter}) AS total_departments,
      (SELECT count(*)::text FROM app.branches WHERE tenant_id = ${tenantId}::uuid AND status <> 'archived' AND ${childCompanyFilter}) AS total_branches,
      (
        SELECT count(DISTINCT tm.id)::text
        FROM app.tenant_memberships tm
        WHERE tm.tenant_id = ${tenantId}::uuid
          AND tm.status = 'active'
          AND ${memberScopeFilter}
      ) AS active_members,
      (SELECT count(*)::text FROM app.invitations WHERE tenant_id = ${tenantId}::uuid AND status = 'pending' AND expires_at > now()) AS pending_invitations,
      (SELECT count(*)::text FROM app.roles WHERE tenant_id = ${tenantId}::uuid AND status <> 'archived') AS configured_roles,
      (SELECT count(*)::text FROM app.roles WHERE tenant_id = ${tenantId}::uuid AND status <> 'archived' AND is_system_template = false) AS custom_roles,
      (SELECT count(*)::text FROM app.invitations WHERE tenant_id = ${tenantId}::uuid) AS total_invitations,
      (SELECT count(*)::text FROM app.tenant_memberships WHERE tenant_id = ${tenantId}::uuid AND status = 'active') AS activated_non_creator_members
  `);
  return res.rows[0] as unknown as DbTenantCountsRow;
}

export async function dbListAuthorisedCompaniesLite(
  db: DatabaseClient,
  tenantId: string,
  allowedCompanyIds: string[] | null,
): Promise<Array<{ id: string; displayName: string; companyCode: string; status: string }>> {
  const companyFilter =
    allowedCompanyIds === null
      ? sql`true`
      : allowedCompanyIds.length === 0
        ? sql`false`
        : sql`id = ANY(${sqlUuidArray(allowedCompanyIds)})`;

  const res = await db.execute(sql`
    SELECT id, display_name, company_code, status
    FROM app.companies
    WHERE tenant_id = ${tenantId}::uuid
      AND status = 'active'
      AND ${companyFilter}
    ORDER BY display_name ASC
    LIMIT 100
  `);
  return (
    res.rows as Array<{ id: string; display_name: string; company_code: string; status: string }>
  ).map((r) => ({
    id: r.id,
    displayName: r.display_name,
    companyCode: r.company_code,
    status: r.status,
  }));
}

export async function dbListCompanies(
  db: DatabaseClient,
  params: {
    tenantId: string;
    allowedCompanyIds: string[] | null;
    search?: string;
    status?: string;
    parentCompanyId?: string;
    limit: number;
    offset: number;
  },
): Promise<DbCompanyRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const companyFilter =
    params.allowedCompanyIds === null
      ? sql`true`
      : params.allowedCompanyIds.length === 0
        ? sql`false`
        : sql`c.id = ANY(${sqlUuidArray(params.allowedCompanyIds)})`;

  const res = await db.execute(sql`
    SELECT
      c.id,
      c.tenant_id,
      c.parent_company_id,
      pc.display_name AS parent_company_name,
      c.display_name,
      c.legal_name,
      c.company_code,
      c.description,
      c.registration_reference,
      c.company_type,
      c.status,
      c.country_code,
      c.timezone,
      (SELECT count(*)::text FROM app.departments d WHERE d.tenant_id = c.tenant_id AND d.company_id = c.id AND d.status <> 'archived') AS department_count,
      (SELECT count(*)::text FROM app.branches b WHERE b.tenant_id = c.tenant_id AND b.company_id = c.id AND b.status <> 'archived') AS branch_count,
      (SELECT count(*)::text FROM app.company_memberships cm WHERE cm.tenant_id = c.tenant_id AND cm.company_id = c.id AND cm.status = 'active') AS active_member_count,
      c.created_at,
      c.updated_at,
      count(*) OVER()::text AS total_count
    FROM app.companies c
    LEFT JOIN app.companies pc ON pc.tenant_id = c.tenant_id AND pc.id = c.parent_company_id
    WHERE c.tenant_id = ${params.tenantId}::uuid
      AND ${companyFilter}
      AND (${params.status ?? null}::text IS NULL OR c.status = ${params.status ?? null}::text)
      AND (${params.parentCompanyId ?? null}::uuid IS NULL OR c.parent_company_id = ${params.parentCompanyId ?? null}::uuid)
      AND (${pattern}::text IS NULL OR c.display_name ILIKE ${pattern} OR c.legal_name ILIKE ${pattern} OR c.company_code ILIKE ${pattern})
    ORDER BY c.display_name ASC
    LIMIT ${params.limit}::integer
    OFFSET ${params.offset}::integer
  `);
  return res.rows as unknown as DbCompanyRow[];
}

export async function dbGetCompany(
  db: DatabaseClient,
  tenantId: string,
  companyId: string,
): Promise<DbCompanyRow | null> {
  const res = await db.execute(sql`
    SELECT
      c.id,
      c.tenant_id,
      c.parent_company_id,
      pc.display_name AS parent_company_name,
      c.display_name,
      c.legal_name,
      c.company_code,
      c.description,
      c.registration_reference,
      c.company_type,
      c.status,
      c.country_code,
      c.timezone,
      (SELECT count(*)::text FROM app.departments d WHERE d.tenant_id = c.tenant_id AND d.company_id = c.id AND d.status <> 'archived') AS department_count,
      (SELECT count(*)::text FROM app.branches b WHERE b.tenant_id = c.tenant_id AND b.company_id = c.id AND b.status <> 'archived') AS branch_count,
      (SELECT count(*)::text FROM app.company_memberships cm WHERE cm.tenant_id = c.tenant_id AND cm.company_id = c.id AND cm.status = 'active') AS active_member_count,
      c.created_at,
      c.updated_at,
      '1' AS total_count
    FROM app.companies c
    LEFT JOIN app.companies pc ON pc.tenant_id = c.tenant_id AND pc.id = c.parent_company_id
    WHERE c.tenant_id = ${tenantId}::uuid AND c.id = ${companyId}::uuid
    LIMIT 1
  `);
  return (res.rows[0] as unknown as DbCompanyRow | undefined) ?? null;
}

export async function dbListDepartments(
  db: DatabaseClient,
  params: {
    tenantId: string;
    allowedCompanyIds: string[] | null;
    allowedDepartmentIds?: string[] | null;
    departmentId?: string;
    scope?: 'company' | 'group';
    companyId?: string;
    status?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbDepartmentRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const scopeFilter =
    params.allowedCompanyIds === null
      ? sql`true`
      : sql`(
          d.company_id = ANY(${sqlUuidArray(params.allowedCompanyIds)})
          OR (${params.allowedDepartmentIds?.length ? sql`d.id = ANY(${sqlUuidArray(params.allowedDepartmentIds)})` : sql`false`})
        )`;

  const res = await db.execute(sql`
    SELECT
      d.id,
      d.tenant_id,
      d.company_id,
      c.display_name AS company_name,d.coverage,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',co.id,'name',co.display_name) ORDER BY co.display_name)
        FROM app.department_coverage dc JOIN app.companies co ON co.tenant_id=dc.tenant_id AND co.id=dc.company_id
        WHERE dc.tenant_id=d.tenant_id AND dc.department_id=d.id AND ${params.allowedCompanyIds === null ? sql`true` : sql`dc.company_id=ANY(${sqlUuidArray(params.allowedCompanyIds)})`}
      ),'[]'::jsonb) AS covered_companies,
      d.parent_department_id,
      pd.name AS parent_department_name,
      d.name,
      d.code,
      d.description,
      d.status,
      (SELECT count(*)::text FROM app.department_memberships dm WHERE dm.tenant_id = d.tenant_id AND dm.department_id = d.id AND dm.status = 'active') AS member_count,
      d.created_at,
      d.updated_at,
      count(*) OVER()::text AS total_count
    FROM app.departments d
    LEFT JOIN app.companies c ON c.tenant_id = d.tenant_id AND c.id = d.company_id
    LEFT JOIN app.departments pd ON pd.tenant_id = d.tenant_id AND pd.company_id IS NOT DISTINCT FROM d.company_id AND pd.id = d.parent_department_id
    WHERE d.tenant_id = ${params.tenantId}::uuid
      AND ${scopeFilter}
      AND (${params.departmentId ?? null}::uuid IS NULL OR d.id=${params.departmentId ?? null}::uuid)
      AND (${params.scope ?? null}::text IS NULL OR (d.company_id IS NULL)=(${params.scope ?? null}::text='group'))
      AND (${params.companyId ?? null}::uuid IS NULL OR d.company_id = ${params.companyId ?? null}::uuid)
      AND (${params.status ?? null}::text IS NULL OR d.status = ${params.status ?? null}::text)
      AND (${pattern}::text IS NULL OR d.name ILIKE ${pattern} OR d.code ILIKE ${pattern})
    ORDER BY c.display_name ASC NULLS FIRST, d.name ASC,d.id
    LIMIT ${params.limit}::integer
    OFFSET ${params.offset}::integer
  `);
  return res.rows as unknown as DbDepartmentRow[];
}

export async function dbListBranches(
  db: DatabaseClient,
  params: {
    tenantId: string;
    allowedCompanyIds: string[] | null;
    companyId?: string;
    status?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbBranchRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const scopeFilter =
    params.allowedCompanyIds === null
      ? sql`true`
      : params.allowedCompanyIds.length === 0
        ? sql`false`
        : sql`b.company_id = ANY(${sqlUuidArray(params.allowedCompanyIds)})`;

  const res = await db.execute(sql`
    SELECT
      b.id,
      b.tenant_id,
      b.company_id,
      c.display_name AS company_name,
      b.name,
      b.code,
      b.branch_type,
      b.timezone,
      b.address_metadata,
      b.status,
      b.created_at,
      b.updated_at,
      count(*) OVER()::text AS total_count
    FROM app.branches b
    INNER JOIN app.companies c ON c.tenant_id = b.tenant_id AND c.id = b.company_id
    WHERE b.tenant_id = ${params.tenantId}::uuid
      AND ${scopeFilter}
      AND (${params.companyId ?? null}::uuid IS NULL OR b.company_id = ${params.companyId ?? null}::uuid)
      AND (${params.status ?? null}::text IS NULL OR b.status = ${params.status ?? null}::text)
      AND (${pattern}::text IS NULL OR b.name ILIKE ${pattern} OR b.code ILIKE ${pattern})
    ORDER BY c.display_name ASC, b.name ASC
    LIMIT ${params.limit}::integer
    OFFSET ${params.offset}::integer
  `);
  return res.rows as unknown as DbBranchRow[];
}

export async function dbListPermissionsCatalogue(db: DatabaseClient): Promise<DbPermissionRow[]> {
  const res = await db.execute(sql`
    SELECT
      code,
      module,
      action_group,
      description,
      is_privileged,
      is_delegable,
      module_available,
      supported_scopes,
      status
    FROM app.permissions
    WHERE status = 'active'
    ORDER BY module ASC, code ASC
  `);
  return res.rows as unknown as DbPermissionRow[];
}

export async function dbListRoles(
  db: DatabaseClient,
  params: {
    tenantId: string;
    type: 'all' | 'system' | 'custom';
    status?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbRoleRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const typeFilter =
    params.type === 'system'
      ? sql`r.is_system_template = true`
      : params.type === 'custom'
        ? sql`r.is_system_template = false`
        : sql`true`;

  const res = await db.execute(sql`
    SELECT
      r.id,
      r.code,
      r.name,
      r.description,
      r.is_system_template,
      r.status,
      r.allowed_scopes,
      (SELECT count(*)::text FROM app.role_permissions rp WHERE rp.tenant_id = r.tenant_id AND rp.role_id = r.id) AS permission_count,
      (SELECT count(*)::text FROM app.role_assignments ra WHERE ra.tenant_id = r.tenant_id AND ra.role_id = r.id AND ra.status = 'active') AS active_assignment_count,
      r.created_at,
      r.updated_at,
      count(*) OVER()::text AS total_count
    FROM app.roles r
    WHERE r.tenant_id = ${params.tenantId}::uuid
      AND ${typeFilter}
      AND (${params.status ?? null}::text IS NULL OR r.status = ${params.status ?? null}::text)
      AND (${pattern}::text IS NULL OR r.name ILIKE ${pattern} OR r.code ILIKE ${pattern})
    ORDER BY r.is_system_template DESC, r.name ASC
    LIMIT ${params.limit}::integer
    OFFSET ${params.offset}::integer
  `);
  return res.rows as unknown as DbRoleRow[];
}

export async function dbListTenantAuditEvents(
  db: DatabaseClient,
  params: {
    tenantId: string;
    allowedCompanyIds: string[] | null;
    documentPredicate?: SQL;
    actor?: string;
    resource?: string;
    category?: string;
    companyId?: string;
    eventType?: string;
    outcome?: string;
    fromDate?: string;
    toDate?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbAuditEventRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const scopeFilter =
    params.allowedCompanyIds === null
      ? sql`true`
      : params.allowedCompanyIds.length === 0
        ? sql`false`
        : sql`(
            (e.metadata->>'company_id') = ANY(${sqlTextArray(params.allowedCompanyIds)})
            OR (e.target_entity_type = 'company' AND e.target_entity_id = ANY(${sqlTextArray(params.allowedCompanyIds)}))
          )`;

  const res = await db.execute(sql`
    SELECT
      e.id,
      e.tenant_id,
      e.actor_user_id,
      up.display_name AS actor_display_name,
      e.actor_type,
      e.event_type,
      e.target_entity_type,
      e.target_entity_id,
      e.outcome,
      e.correlation_id,
'{}'::jsonb AS metadata,NULL AS before_state,NULL AS after_state,
      e.occurred_at,
      count(*) OVER()::text AS total_count
    FROM audit.events e
    LEFT JOIN app.user_profiles up ON up.id = e.actor_user_id
    WHERE e.tenant_id = ${params.tenantId}::uuid
 AND ${scopeFilter}
 AND ( (e.event_type NOT LIKE 'document.%' AND e.target_entity_type NOT IN ('document','document_file','document_version','document_access_grant') AND NOT (e.metadata ? 'document_id')) OR ${params.documentPredicate ?? sql`false`} )
 AND (${params.actor ?? null}::text IS NULL OR strpos(lower(up.display_name),lower(${params.actor ?? null}::text))>0)
 AND (${params.category ?? null}::text IS NULL OR split_part(e.event_type,'.',1)=${params.category ?? null}::text)
 AND (${params.resource ?? null}::text IS NULL OR e.target_entity_type=${params.resource ?? null}::text)
 AND (${params.companyId ?? null}::text IS NULL OR e.metadata->>'company_id'=${params.companyId ?? null}::text OR (e.target_entity_type='company' AND e.target_entity_id=${params.companyId ?? null}::text))
      AND (${params.eventType ?? null}::text IS NULL OR e.event_type = ${params.eventType ?? null}::text)
      AND (${params.outcome ?? null}::text IS NULL OR e.outcome = ${params.outcome ?? null}::text)
      AND (${params.fromDate ?? null}::timestamptz IS NULL OR e.occurred_at >= ${params.fromDate ?? null}::timestamptz)
      AND (${params.toDate ?? null}::timestamptz IS NULL OR e.occurred_at <= ${params.toDate ?? null}::timestamptz)
      AND (${pattern}::text IS NULL OR e.event_type ILIKE ${pattern} OR e.target_entity_type ILIKE ${pattern} OR COALESCE(up.display_name, '') ILIKE ${pattern})
    ORDER BY e.occurred_at DESC,e.id DESC
    LIMIT ${params.limit}::integer
    OFFSET ${params.offset}::integer
  `);
  return res.rows as unknown as DbAuditEventRow[];
}
