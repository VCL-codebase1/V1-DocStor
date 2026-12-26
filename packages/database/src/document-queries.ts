import { sql, type SQL } from 'drizzle-orm';
import type { DatabaseClient } from './client.js';
import { sqlTextArray, sqlUuidArray } from './tenant-admin-queries.js';

export interface DocumentVisibilityContext {
  membershipId: string;
  hasTenantRead: boolean;
  allowedCompanyIds: string[];
  allowedDepartmentIds: string[];
  canUseExplicitGrants: boolean;
  tenantClearanceRank: number;
  companyClearanceRanks: Record<string, number>;
  departmentClearanceRanks: Record<string, number>;
}

export interface ClaimedDocumentJobRow {
  id: string;
  tenant_id: string;
  job_type: string;
  idempotency_key: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

export function buildDocumentVisibilityContextFromScoped(params: {
  membershipId: string;
  tenantPermissions: readonly string[];
  companyPermissions: Record<string, readonly string[]>;
  departmentPermissions: Record<string, readonly string[]>;
  clearance: {
    tenantRank: number;
    companyRanks: Record<string, number>;
    departmentRanks: Record<string, number>;
  };
}): DocumentVisibilityContext {
  const hasTenantRead = params.tenantPermissions.includes('document:read');
  const allowedCompanyIds = Object.entries(params.companyPermissions)
    .filter(([, perms]) => perms.includes('document:read'))
    .map(([cid]) => cid);
  const allowedDepartmentIds = Object.entries(params.departmentPermissions)
    .filter(([, perms]) => perms.includes('document:read'))
    .map(([did]) => did);
  const canUseExplicitGrants =
    hasTenantRead || allowedCompanyIds.length > 0 || allowedDepartmentIds.length > 0;

  return {
    membershipId: params.membershipId,
    hasTenantRead,
    allowedCompanyIds,
    allowedDepartmentIds,
    canUseExplicitGrants,
    tenantClearanceRank: params.clearance.tenantRank,
    companyClearanceRanks: params.clearance.companyRanks,
    departmentClearanceRanks: params.clearance.departmentRanks,
  };
}

export function buildAuthorisedDocumentPredicate(
  vis: DocumentVisibilityContext,
  docAlias: 'd' | 'ad' = 'd',
  clsAlias: 'cls' | 'acls' = 'cls',
): SQL {
  const d = sql.raw(docAlias);
  const cls = sql.raw(clsAlias);
  const companyIdsSql = sqlUuidArray(vis.allowedCompanyIds);
  const deptIdsSql = sqlUuidArray(vis.allowedDepartmentIds);

  const companyClearanceCases = Object.entries(vis.companyClearanceRanks).map(
    ([cid, rank]) => sql`WHEN ${d}.company_id = ${cid}::uuid THEN ${rank}::int`,
  );
  const deptClearanceCases = Object.entries(vis.departmentClearanceRanks).map(
    ([did, rank]) => sql`WHEN ${d}.department_id = ${did}::uuid THEN ${rank}::int`,
  );
  const companyClearanceExpr =
    companyClearanceCases.length > 0
      ? sql`GREATEST(${vis.tenantClearanceRank}::int, COALESCE(CASE ${sql.join(companyClearanceCases, sql` `)} END, 2))`
      : sql`${vis.tenantClearanceRank}::int`;
  const effectiveClearanceExpr =
    deptClearanceCases.length > 0
      ? sql`GREATEST(${companyClearanceExpr}, COALESCE(CASE ${sql.join(deptClearanceCases, sql` `)} END, 2))`
      : companyClearanceExpr;

  return sql`(
    (${d}.company_id IS NULL OR EXISTS(SELECT 1 FROM app.companies active_company WHERE active_company.tenant_id=${d}.tenant_id AND active_company.id=${d}.company_id AND active_company.status='active'))
    AND ${cls}.security_rank <= ${effectiveClearanceExpr}
    AND (${d}.effective_version_id IS NOT NULL OR ${d}.document_type<>'controlled'
      OR app.can_see_working_copy(${d}.tenant_id,${d}.id,${vis.membershipId}::uuid))
    AND (
      ${vis.hasTenantRead}::boolean
      OR (${d}.ownership_scope = 'company' AND ${d}.company_id = ANY(${companyIdsSql}))
      OR (${d}.department_id IS NOT NULL AND ${d}.department_id = ANY(${deptIdsSql}))
      OR (
        ${vis.canUseExplicitGrants}::boolean
        AND EXISTS (
          SELECT 1 FROM app.document_access_grants dag
          WHERE dag.tenant_id = ${d}.tenant_id
            AND dag.document_id = ${d}.id
            AND dag.grantee_membership_id = ${vis.membershipId}::uuid
            AND dag.status = 'active'
            AND (dag.expires_at IS NULL OR dag.expires_at > now())
            AND (dag.can_read_metadata OR dag.can_preview OR dag.can_download)
        )
      )
    )
  )`;
}

export interface DbLibraryRow {
  id: string;
  tenant_id: string;
  ownership_scope: 'tenant' | 'company';
  company_id: string | null;
  company_name: string | null;
  name: string;
  description: string | null;
  status: 'active' | 'archived';
  folder_count: string;
  document_count: string;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbFolderRow {
  id: string;
  tenant_id: string;
  library_id: string;
  parent_folder_id: string | null;
  name: string;
  description: string | null;
  status: 'active' | 'archived';
  child_folder_count: string;
  document_count: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface DbDocumentCategoryRow {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  description: string | null;
  default_document_type: 'controlled' | 'general';
  is_system_template: boolean;
  status: 'active' | 'archived';
  document_count: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface DbDocumentClassificationRow {
  id: string;
  tenant_id: string;
  code: 'public' | 'internal' | 'restricted' | 'confidential' | 'highly_restricted';
  label: string;
  security_rank: number;
  description: string;
  default_allowed: boolean;
}

export interface DbDocumentNumberingConfigRow {
  id: string;
  tenant_id: string;
  pattern_template: string;
  tenant_prefix: string;
  include_department_component: boolean;
  sequence_length: number;
  sequence_scope: 'tenant' | 'company' | 'company_category';
  allow_manual_legacy_reference: boolean;
  updated_at: Date | string;
}

export interface DbDocumentRow {
  approval_locked?: boolean;
  favourite?: boolean;
  id: string;
  tenant_id: string;
  reference: string;
  is_legacy_reference: boolean;
  title: string;
  description: string | null;
  ownership_scope: 'tenant' | 'company';
  document_type: 'controlled' | 'general';
  lifecycle_status: string;
  company_id: string | null;
  company_name: string | null;
  department_id: string | null;
  department_name: string | null;
  branch_id: string | null;
  branch_name: string | null;
  library_id: string;
  library_name: string;
  folder_id: string | null;
  folder_name: string | null;
  category_id: string;
  category_code: string;
  category_name: string;
  classification_id: string;
  classification_code: 'public' | 'internal' | 'restricted' | 'confidential' | 'highly_restricted';
  classification_label: string;
  classification_rank: number;
  owner_membership_id: string;
  owner_display_name: string;
  created_by_display_name: string;
  keywords: string[];
  review_date: Date | string | null;
  expiry_date: Date | string | null;
  latest_version_id: string | null;
  latest_major_version: number | null;
  latest_minor_version: number | null;
  latest_file_id: string | null;
  latest_file_promoted?: boolean;
  has_download_grant?: boolean;
  latest_file_extension: string | null;
  latest_file_processing_status: string | null;
  latest_file_scan_status: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  total_count: string;
}

export interface DbDocumentVersionRow {
  id: string;
  document_id: string;
  major_version: number;
  minor_version: number;
  revision_reason: string;
  status: string;
  created_by_display_name: string;
  created_at: Date | string;
}

export interface DbDocumentFileRow {
  id: string;
  tenant_id: string;
  document_id: string;
  version_id: string;
  bucket_name: string;
  object_key: string;
  original_filename: string;
  file_extension: string;
  declared_mime_type: string;
  detected_mime_type: string | null;
  declared_size_bytes: string;
  actual_size_bytes: string | null;
  sha256_checksum: string | null;
  processing_status: string;
  scan_status: string;
  scan_engine: string | null;
  scan_message: string | null;
  is_promoted: boolean;
  uploaded_by_user_id: string;
  uploaded_at: Date | string | null;
  processed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface DbUploadSessionRow {
  id: string;
  tenant_id: string;
  document_id: string;
  version_id: string;
  file_id: string;
  bucket_name: string;
  object_key: string;
  declared_size_bytes: string;
  status: string;
  failure_reason: string | null;
  initiated_by_user_id: string;
  expires_at: Date | string;
  completed_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface DbDocumentAccessGrantRow {
  id: string;
  tenant_id: string;
  document_id: string;
  grantee_membership_id: string;
  grantee_display_name: string;
  grantee_email: string | null;
  can_read_metadata: boolean;
  can_preview: boolean;
  can_download: boolean;
  reason: string | null;
  status: 'active' | 'revoked';
  granted_by_display_name: string;
  granted_at: Date | string;
  expires_at: Date | string | null;
  revoked_by_display_name: string | null;
  revoked_at: Date | string | null;
  revocation_reason: string | null;
}

export interface DbMembershipClearanceRow {
  id: string;
  tenant_id: string;
  membership_id: string;
  member_display_name: string;
  member_email: string | null;
  classification_id: string;
  classification_code: 'public' | 'internal' | 'restricted' | 'confidential' | 'highly_restricted';
  classification_label: string;
  security_rank: number;
  scope_type: 'tenant' | 'company' | 'department';
  company_id: string | null;
  company_name: string | null;
  department_id: string | null;
  department_name: string | null;
  status: 'active' | 'revoked';
  reason: string | null;
  granted_by_display_name: string;
  granted_at: Date | string;
  expires_at: Date | string | null;
  revoked_at: Date | string | null;
  revocation_reason: string | null;
}

export async function dbSeedTenantDocumentDefaults(
  db: DatabaseClient,
  tenantId: string,
): Promise<void> {
  await db.execute(sql`SELECT app.seed_tenant_document_defaults(${tenantId}::uuid)`);
}

export async function dbAllocateDocumentNumber(
  db: DatabaseClient,
  tenantId: string,
  scopeKey: string,
): Promise<bigint> {
  const result = await db.execute(
    sql`SELECT app.allocate_document_number(${tenantId}::uuid, ${scopeKey}::text) AS seq`,
  );
  return BigInt((result.rows[0] as { seq: string | number }).seq);
}

export async function dbReserveTenantStorage(
  db: DatabaseClient,
  params: {
    tenantId: string;
    uploadSessionId: string;
    fileId: string;
    bytes: number;
    expiresAt: Date;
  },
): Promise<string> {
  const result = await db.execute(sql`
    SELECT app.reserve_tenant_storage(
      ${params.tenantId}::uuid,
      ${params.uploadSessionId}::uuid,
      ${params.fileId}::uuid,
      ${params.bytes}::bigint,
      ${params.expiresAt.toISOString()}::timestamptz
    ) AS id
  `);
  return (result.rows[0] as { id: string }).id;
}

export async function dbCommitStorageReservation(
  db: DatabaseClient,
  tenantId: string,
  uploadSessionId: string,
  actualBytes: number,
): Promise<void> {
  await db.execute(sql`
    SELECT app.commit_storage_reservation(
      ${tenantId}::uuid,
      ${uploadSessionId}::uuid,
      ${actualBytes}::bigint
    )
  `);
}

export async function dbReleaseStorageReservation(
  db: DatabaseClient,
  tenantId: string,
  uploadSessionId: string,
  targetStatus: 'released' | 'expired' = 'released',
): Promise<void> {
  await db.execute(sql`
    SELECT app.release_storage_reservation(
      ${tenantId}::uuid,
      ${uploadSessionId}::uuid,
      ${targetStatus}::text
    )
  `);
}

export async function dbReconcileTenantStorage(
  db: DatabaseClient,
  tenantId: string,
): Promise<{ usedBytes: string; reservedBytes: string; allocatedQuotaBytes: string }> {
  const result = await db.execute(
    sql`SELECT * FROM app.reconcile_tenant_storage_usage(${tenantId}::uuid)`,
  );
  const row = result.rows[0] as {
    used_bytes: string;
    reserved_bytes: string;
    allocated_quota_bytes: string;
  };
  return {
    usedBytes: String(row.used_bytes),
    reservedBytes: String(row.reserved_bytes),
    allocatedQuotaBytes: String(row.allocated_quota_bytes),
  };
}

export async function dbListLibraries(
  db: DatabaseClient,
  params: {
    tenantId: string;
    includeTenantOwned: boolean;
    allowedCompanyIds: string[] | null;
    visibility: DocumentVisibilityContext;
    ownershipScope?: 'tenant' | 'company';
    companyId?: string;
    status?: 'active' | 'archived';
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbLibraryRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const companyFilter =
    params.allowedCompanyIds === null ? null : sqlUuidArray(params.allowedCompanyIds);
  const visPred = buildAuthorisedDocumentPredicate(params.visibility, 'd', 'cls');
  const result = await db.execute(sql`
    SELECT
      dl.id,
      dl.tenant_id,
      dl.ownership_scope,
      dl.company_id,
      c.display_name AS company_name,
      dl.name,
      dl.description,
      dl.status,
      (SELECT count(*) FROM app.folders f WHERE f.tenant_id = dl.tenant_id AND f.library_id = dl.id AND f.status = 'active')::text AS folder_count,
      (
        SELECT count(*)
        FROM app.documents d
        INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        WHERE d.tenant_id = dl.tenant_id
          AND d.library_id = dl.id
          AND d.lifecycle_status <> 'archived'
          AND ${visPred}
      )::text AS document_count,
      dl.created_at,
      dl.updated_at,
      count(*) OVER()::text AS total_count
    FROM app.document_libraries dl
    LEFT JOIN app.companies c ON c.tenant_id = dl.tenant_id AND c.id = dl.company_id
    WHERE dl.tenant_id = ${params.tenantId}::uuid
      AND (
        (${params.allowedCompanyIds === null}::boolean)
        OR (${params.includeTenantOwned}::boolean AND dl.ownership_scope = 'tenant')
        OR (dl.ownership_scope = 'company' AND dl.company_id = ANY(${companyFilter ?? sql`ARRAY[]::uuid[]`}))
      )
      AND (${params.ownershipScope ?? null}::text IS NULL OR dl.ownership_scope = ${params.ownershipScope ?? null}::text)
      AND (${params.companyId ?? null}::uuid IS NULL OR dl.company_id = ${params.companyId ?? null}::uuid)
      AND (${params.status ?? null}::text IS NULL OR dl.status = ${params.status ?? null}::text)
      AND (${pattern}::text IS NULL OR dl.name ILIKE ${pattern}::text OR COALESCE(dl.description, '') ILIKE ${pattern}::text)
    ORDER BY dl.created_at DESC
    LIMIT ${params.limit} OFFSET ${params.offset}
  `);
  return result.rows as unknown as DbLibraryRow[];
}

export async function dbGetLibraryById(
  db: DatabaseClient,
  tenantId: string,
  libraryId: string,
  visibility?: DocumentVisibilityContext,
): Promise<DbLibraryRow | null> {
  const docCountExpr = visibility
    ? sql`(
        SELECT count(*)
        FROM app.documents d
        INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        WHERE d.tenant_id = dl.tenant_id
          AND d.library_id = dl.id
          AND d.lifecycle_status <> 'archived'
          AND ${buildAuthorisedDocumentPredicate(visibility, 'd', 'cls')}
      )::text`
    : sql`'0'::text`;
  const result = await db.execute(sql`
    SELECT
      dl.id,
      dl.tenant_id,
      dl.ownership_scope,
      dl.company_id,
      c.display_name AS company_name,
      dl.name,
      dl.description,
      dl.status,
      (SELECT count(*) FROM app.folders f WHERE f.tenant_id = dl.tenant_id AND f.library_id = dl.id AND f.status = 'active')::text AS folder_count,
      ${docCountExpr} AS document_count,
      dl.created_at,
      dl.updated_at,
      '1'::text AS total_count
    FROM app.document_libraries dl
    LEFT JOIN app.companies c ON c.tenant_id = dl.tenant_id AND c.id = dl.company_id
    WHERE dl.tenant_id = ${tenantId}::uuid AND dl.id = ${libraryId}::uuid
    LIMIT 1
  `);
  return (result.rows[0] as unknown as DbLibraryRow | undefined) ?? null;
}

export async function dbListFolders(
  db: DatabaseClient,
  params: {
    tenantId: string;
    libraryId: string;
    visibility: DocumentVisibilityContext;
    parentFolderId?: string | null;
    filterByParent?: boolean;
    search?: string;
    includeArchived?: boolean;
  },
): Promise<DbFolderRow[]> {
  const pattern = params.search ? `%${params.search}%` : null;
  const visPred = buildAuthorisedDocumentPredicate(params.visibility, 'd', 'cls');
  const result = await db.execute(sql`
    SELECT
      f.id,
      f.tenant_id,
      f.library_id,
      f.parent_folder_id,
      f.name,
      f.description,
      f.status,
      (SELECT count(*) FROM app.folders cf WHERE cf.tenant_id = f.tenant_id AND cf.parent_folder_id = f.id AND cf.status = 'active')::text AS child_folder_count,
      (
        SELECT count(*)
        FROM app.documents d
        INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        WHERE d.tenant_id = f.tenant_id
          AND d.folder_id = f.id
          AND d.lifecycle_status <> 'archived'
          AND ${visPred}
      )::text AS document_count,
      f.created_at,
      f.updated_at
    FROM app.folders f
    WHERE f.tenant_id = ${params.tenantId}::uuid
      AND f.library_id = ${params.libraryId}::uuid
      AND (${Boolean(params.includeArchived)}::boolean OR f.status = 'active')
      AND (
        NOT ${Boolean(params.filterByParent)}::boolean
        OR (${params.parentFolderId ?? null}::uuid IS NULL AND f.parent_folder_id IS NULL)
        OR f.parent_folder_id = ${params.parentFolderId ?? null}::uuid
      )
      AND (${pattern}::text IS NULL OR f.name ILIKE ${pattern}::text)
    ORDER BY f.name ASC
  `);
  return result.rows as unknown as DbFolderRow[];
}

export async function dbGetFolderByIdForActor(
  db: DatabaseClient,
  tenantId: string,
  folderId: string,
  visibility: DocumentVisibilityContext,
): Promise<DbFolderRow | null> {
  const visPred = buildAuthorisedDocumentPredicate(visibility, 'd', 'cls');
  const result = await db.execute(sql`
    SELECT
      f.id,
      f.tenant_id,
      f.library_id,
      f.parent_folder_id,
      f.name,
      f.description,
      f.status,
      (SELECT count(*) FROM app.folders cf WHERE cf.tenant_id = f.tenant_id AND cf.parent_folder_id = f.id AND cf.status = 'active')::text AS child_folder_count,
      (
        SELECT count(*)
        FROM app.documents d
        INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        WHERE d.tenant_id = f.tenant_id
          AND d.folder_id = f.id
          AND d.lifecycle_status <> 'archived'
          AND ${visPred}
      )::text AS document_count,
      f.created_at,
      f.updated_at
    FROM app.folders f
    WHERE f.tenant_id = ${tenantId}::uuid AND f.id = ${folderId}::uuid
    LIMIT 1
  `);
  return (result.rows[0] as unknown as DbFolderRow | undefined) ?? null;
}

export async function dbListDocumentCategories(
  db: DatabaseClient,
  tenantId: string,
  includeArchived = true,
  visibility?: DocumentVisibilityContext,
): Promise<DbDocumentCategoryRow[]> {
  const docCountExpr = visibility
    ? sql`(
        SELECT count(*)
        FROM app.documents d
        INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
        WHERE d.tenant_id = dc.tenant_id
          AND d.category_id = dc.id
          AND ${buildAuthorisedDocumentPredicate(visibility, 'd', 'cls')}
      )::text`
    : sql`'0'::text`;
  const result = await db.execute(sql`
    SELECT
      dc.id,
      dc.tenant_id,
      dc.code,
      dc.name,
      dc.description,
      dc.default_document_type,
      dc.is_system_template,
      dc.status,
      ${docCountExpr} AS document_count,
      dc.created_at,
      dc.updated_at
    FROM app.document_categories dc
    WHERE dc.tenant_id = ${tenantId}::uuid
      AND (${includeArchived}::boolean OR dc.status = 'active')
    ORDER BY dc.code ASC
  `);
  return result.rows as unknown as DbDocumentCategoryRow[];
}

export async function dbListDocumentClassifications(
  db: DatabaseClient,
  tenantId: string,
): Promise<DbDocumentClassificationRow[]> {
  const result = await db.execute(sql`
    SELECT id, tenant_id, code, label, security_rank, description, default_allowed
    FROM app.document_classifications
    WHERE tenant_id = ${tenantId}::uuid
    ORDER BY security_rank ASC
  `);
  return result.rows as unknown as DbDocumentClassificationRow[];
}

export async function dbGetDocumentNumberingConfig(
  db: DatabaseClient,
  tenantId: string,
): Promise<DbDocumentNumberingConfigRow | null> {
  const result = await db.execute(sql`
    SELECT id, tenant_id, pattern_template, tenant_prefix, include_department_component,
           sequence_length, sequence_scope, allow_manual_legacy_reference, updated_at
    FROM app.document_numbering_configs
    WHERE tenant_id = ${tenantId}::uuid
    LIMIT 1
  `);
  return (result.rows[0] as unknown as DbDocumentNumberingConfigRow | undefined) ?? null;
}

export async function dbGetMemberEffectiveClearanceRank(
  db: DatabaseClient,
  params: {
    tenantId: string;
    membershipId: string;
    ownershipScope: 'tenant' | 'company';
    companyId: string | null;
    departmentId: string | null;
  },
): Promise<number> {
  const result = await db.execute(sql`
    SELECT COALESCE(MAX(dc.security_rank), 2)::int AS max_rank
    FROM app.membership_clearances mc
    INNER JOIN app.document_classifications dc
      ON dc.tenant_id = mc.tenant_id AND dc.id = mc.classification_id
    WHERE mc.tenant_id = ${params.tenantId}::uuid
      AND mc.membership_id = ${params.membershipId}::uuid
      AND mc.status = 'active'
      AND (mc.expires_at IS NULL OR mc.expires_at > now())
      AND (
        mc.scope_type = 'tenant'
        OR (
          ${params.ownershipScope === 'company'}::boolean
          AND mc.scope_type = 'company'
          AND mc.company_id = ${params.companyId}::uuid
        )
        OR (
          ${params.departmentId !== null}::boolean
          AND mc.scope_type = 'department'
          AND mc.department_id = ${params.departmentId}::uuid
        )
      )
  `);
  const row = result.rows[0] as { max_rank: number } | undefined;
  return Number(row?.max_rank ?? 2);
}

export async function dbGetActiveDocumentGrant(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
  membershipId: string,
): Promise<{ canReadMetadata: boolean; canPreview: boolean; canDownload: boolean } | null> {
  const result = await db.execute(sql`
    SELECT
      bool_or(can_read_metadata) AS can_read_metadata,
      bool_or(can_preview) AS can_preview,
      bool_or(can_download) AS can_download
    FROM app.document_access_grants
    WHERE tenant_id = ${tenantId}::uuid
      AND document_id = ${documentId}::uuid
      AND grantee_membership_id = ${membershipId}::uuid
      AND status = 'active'
      AND (expires_at IS NULL OR expires_at > now())
    HAVING count(*) > 0
  `);
  const row = result.rows[0] as
    { can_read_metadata: boolean; can_preview: boolean; can_download: boolean } | undefined;
  if (!row) return null;
  return {
    canReadMetadata: Boolean(row.can_read_metadata),
    canPreview: Boolean(row.can_preview),
    canDownload: Boolean(row.can_download),
  };
}

type ReportScope = { companies: string[]; departments: string[] };
function reportFilter(scope?: ReportScope) {
  return scope
    ? sql`(d.company_id=ANY(${sqlUuidArray(scope.companies)}) OR d.department_id=ANY(${sqlUuidArray(scope.departments)}))`
    : sql`true`;
}
export async function dbListAuthorisedDocuments(
  db: DatabaseClient,
  params: {
    tenantId: string;
    membershipId: string;
    hasTenantRead: boolean;
    allowedCompanyIds: string[];
    allowedDepartmentIds: string[];
    canUseExplicitGrants?: boolean;
    tenantClearanceRank: number;
    companyClearanceRanks: Record<string, number>;
    departmentClearanceRanks: Record<string, number>;
    libraryId?: string;
    folderId?: string;
    rootOnly?: boolean;
    companyId?: string;
    categoryId?: string;
    classificationId?: string;
    lifecycleStatus?: string;
    processingStatus?: string;
    includeArchived?: boolean;
    documentId?: string;
    reference?: string;
    departmentId?: string;
    ownerMembershipId?: string;
    companyName?: string;
    departmentName?: string;
    ownerName?: string;
    documentType?: string;
    createdFrom?: string;
    createdTo?: string;
    modifiedFrom?: string;
    modifiedTo?: string;
    reportScope?: ReportScope;
    personal?: string;
    sort?: string;
    search?: string;
    limit: number;
    offset: number;
  },
): Promise<DbDocumentRow[]> {
  const term = params.search?.trim();
  const vector = sql`app.document_search_vector(d.reference,d.title,d.description,d.keywords)`;
  const ts = sql`websearch_to_tsquery('simple',${term ?? ''}::text)`;
  const category = sql`to_tsvector('simple',cat.code || ' ' || cat.name)`;
  const match = term
    ? sql`(${vector} @@ ${ts} OR ${category} @@ ${ts}
 OR starts_with(lower(d.reference),lower(${term}))
 OR strpos(lower(concat_ws(' ',d.title,d.reference,d.description,cat.name,cat.code,array_to_string(d.keywords,' '))),lower(${term}))>0)`
    : sql`true`;
  const order =
    params.personal === 'recent'
      ? sql`pd.accessed_at DESC`
      : params.sort === 'title'
        ? sql`lower(d.title)`
        : params.sort === 'reference'
          ? sql`lower(d.reference)`
          : params.sort === 'registered'
            ? sql`d.created_at DESC`
            : term && params.sort !== 'modified'
              ? sql`(lower(d.reference)=lower(${term})) DESC,starts_with(lower(d.reference),lower(${term})) DESC,ts_rank(${vector},${ts}) DESC,d.updated_at DESC`
              : sql`d.updated_at DESC`;
  const visPred = buildAuthorisedDocumentPredicate(
    {
      membershipId: params.membershipId,
      hasTenantRead: params.hasTenantRead,
      allowedCompanyIds: params.allowedCompanyIds,
      allowedDepartmentIds: params.allowedDepartmentIds,
      canUseExplicitGrants:
        params.canUseExplicitGrants ??
        (params.hasTenantRead ||
          params.allowedCompanyIds.length > 0 ||
          params.allowedDepartmentIds.length > 0),
      tenantClearanceRank: params.tenantClearanceRank,
      companyClearanceRanks: params.companyClearanceRanks,
      departmentClearanceRanks: params.departmentClearanceRanks,
    },
    'd',
    'cls',
  );

  const result = await db.execute(sql`
    SELECT
      coalesce(pd.favourite,false) favourite,d.id,
      d.tenant_id,
      d.reference,
      d.is_legacy_reference,
      d.title,
      d.description,
      d.ownership_scope,
      d.document_type,
      d.lifecycle_status,
      EXISTS (SELECT 1 FROM app.approval_requests ar WHERE ar.tenant_id=d.tenant_id AND ar.document_id=d.id AND ar.state IN ('pending_approval','under_review','approved')) AS approval_locked,
      d.company_id,
      c.display_name AS company_name,
      d.department_id,
      dep.name AS department_name,
      d.branch_id,
      br.name AS branch_name,
      d.library_id,
      dl.name AS library_name,
      d.folder_id,
      f.name AS folder_name,
      d.category_id,
      cat.code AS category_code,
      cat.name AS category_name,
      d.classification_id,
      cls.code AS classification_code,
      cls.label AS classification_label,
      cls.security_rank AS classification_rank,
      d.owner_membership_id,
      owner_up.display_name AS owner_display_name,
      creator_up.display_name AS created_by_display_name,
      d.keywords,
      d.review_date,
      d.expiry_date,
      lv.id AS latest_version_id,
      lv.major_version AS latest_major_version,
      lv.minor_version AS latest_minor_version,
      lf.id AS latest_file_id,lf.is_promoted AS latest_file_promoted,
      EXISTS(SELECT 1 FROM app.document_access_grants dag
        WHERE dag.tenant_id=d.tenant_id AND dag.document_id=d.id
        AND dag.grantee_membership_id=${params.membershipId}::uuid AND dag.status='active'
        AND dag.can_download AND (dag.expires_at IS NULL OR dag.expires_at>now())) AS has_download_grant,
      lf.file_extension AS latest_file_extension,
      lf.processing_status AS latest_file_processing_status,
      lf.scan_status AS latest_file_scan_status,
      d.created_at,
      d.updated_at,
      count(*) OVER()::text AS total_count
    FROM app.documents d LEFT JOIN app.personal_documents pd ON pd.tenant_id=d.tenant_id AND pd.document_id=d.id AND pd.membership_id=${params.membershipId}::uuid
    INNER JOIN app.document_libraries dl ON dl.tenant_id = d.tenant_id AND dl.id = d.library_id
    INNER JOIN app.document_categories cat ON cat.tenant_id = d.tenant_id AND cat.id = d.category_id
    INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
    INNER JOIN app.tenant_memberships owner_tm ON owner_tm.tenant_id = d.tenant_id AND owner_tm.id = d.owner_membership_id
    INNER JOIN app.user_profiles owner_up ON owner_up.id = owner_tm.user_profile_id
    INNER JOIN app.user_profiles creator_up ON creator_up.id = d.created_by_user_id
    LEFT JOIN app.companies c ON c.tenant_id = d.tenant_id AND c.id = d.company_id
    LEFT JOIN app.departments dep ON dep.tenant_id = d.tenant_id AND dep.id = d.department_id
    LEFT JOIN app.branches br ON br.tenant_id = d.tenant_id AND br.id = d.branch_id
    LEFT JOIN app.folders f ON f.tenant_id = d.tenant_id AND f.id = d.folder_id
    LEFT JOIN LATERAL (
      SELECT v.id, v.major_version, v.minor_version
      FROM app.document_versions v
      WHERE v.tenant_id = d.tenant_id AND v.document_id = d.id
        AND (d.effective_version_id IS NULL OR v.id=d.effective_version_id)
      ORDER BY v.major_version DESC, v.minor_version DESC
      LIMIT 1
    ) lv ON true
    LEFT JOIN LATERAL (
      SELECT df.id, df.file_extension, df.processing_status, df.scan_status,df.is_promoted
      FROM app.document_files df
      WHERE df.tenant_id = d.tenant_id AND df.version_id = lv.id
      ORDER BY df.created_at DESC
      LIMIT 1
    ) lf ON true
    WHERE d.tenant_id = ${params.tenantId}::uuid
 AND ${visPred} AND ${reportFilter(params.reportScope)}
      AND (${Boolean(params.includeArchived)}::boolean OR ${params.lifecycleStatus ?? null}::text = 'archived' OR d.lifecycle_status <> 'archived')
      AND (${params.libraryId ?? null}::uuid IS NULL OR d.library_id = ${params.libraryId ?? null}::uuid)
      AND (NOT ${params.rootOnly ?? false}::boolean OR d.folder_id IS NULL)
      AND (${params.folderId ?? null}::uuid IS NULL OR d.folder_id = ${params.folderId ?? null}::uuid)
      AND (${params.companyId ?? null}::uuid IS NULL OR d.company_id = ${params.companyId ?? null}::uuid)
      AND (${params.categoryId ?? null}::uuid IS NULL OR d.category_id = ${params.categoryId ?? null}::uuid)
      AND (${params.classificationId ?? null}::uuid IS NULL OR d.classification_id = ${params.classificationId ?? null}::uuid)
      AND (${params.lifecycleStatus ?? null}::text IS NULL OR d.lifecycle_status = ${params.lifecycleStatus ?? null}::text)
      AND (${params.processingStatus ?? null}::text IS NULL OR lf.processing_status = ${params.processingStatus ?? null}::text)
 AND (${params.documentId ?? null}::uuid IS NULL OR d.id=${params.documentId ?? null}::uuid) AND ${match}
 AND (${params.reference ?? null}::text IS NULL OR starts_with(lower(d.reference),lower(${params.reference ?? null}::text)))
 AND (${params.departmentId ?? null}::uuid IS NULL OR d.department_id=${params.departmentId ?? null}::uuid)
 AND (${params.ownerMembershipId ?? null}::uuid IS NULL OR d.owner_membership_id=${params.ownerMembershipId ?? null}::uuid)
 AND (${params.documentType ?? null}::text IS NULL OR d.document_type=${params.documentType ?? null}::text)
 AND (${params.personal !== 'favourites'} OR pd.favourite)
 AND (${params.personal !== 'recent'} OR pd.accessed_at IS NOT NULL)
 AND (${params.personal !== 'owned'} OR d.owner_membership_id=${params.membershipId}::uuid)
 AND (${params.companyName ?? null}::text IS NULL OR strpos(lower(c.display_name),lower(${params.companyName ?? null}::text))>0)
 AND (${params.departmentName ?? null}::text IS NULL OR strpos(lower(dep.name),lower(${params.departmentName ?? null}::text))>0)
 AND (${params.ownerName ?? null}::text IS NULL OR strpos(lower(owner_up.display_name),lower(${params.ownerName ?? null}::text))>0)
 AND (${params.createdFrom ?? null}::date IS NULL OR d.created_at>=((${params.createdFrom ?? null}::date)::timestamp AT TIME ZONE 'UTC'))
 AND (${params.createdTo ?? null}::date IS NULL OR d.created_at<((${params.createdTo ?? null}::date+1)::timestamp AT TIME ZONE 'UTC'))
 AND (${params.modifiedFrom ?? null}::date IS NULL OR d.updated_at>=((${params.modifiedFrom ?? null}::date)::timestamp AT TIME ZONE 'UTC'))
 AND (${params.modifiedTo ?? null}::date IS NULL OR d.updated_at<((${params.modifiedTo ?? null}::date+1)::timestamp AT TIME ZONE 'UTC'))
 ORDER BY ${order}, d.id
    LIMIT ${params.limit} OFFSET ${params.offset}
  `);
  return result.rows as unknown as DbDocumentRow[];
}

export async function dbTouchPersonalDocument(
  db: DatabaseClient,
  tenantId: string,
  membershipId: string,
  documentId: string,
  favourite?: boolean,
) {
  const result =
    await db.execute(sql`INSERT INTO app.personal_documents(tenant_id,membership_id,document_id,favourite,accessed_at)
 VALUES(${tenantId}::uuid,${membershipId}::uuid,${documentId}::uuid,${favourite ?? false},CASE WHEN ${favourite === undefined} THEN clock_timestamp() END)
 ON CONFLICT(tenant_id,membership_id,document_id) DO UPDATE SET
 ${favourite === undefined ? sql`accessed_at=greatest(personal_documents.accessed_at,excluded.accessed_at)` : sql`favourite=excluded.favourite`}
 RETURNING favourite`);
  return result.rows[0]?.favourite === true;
}

export async function dbGetDocumentById(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
): Promise<DbDocumentRow | null> {
  const result = await db.execute(sql`
    SELECT
      d.id,
      d.tenant_id,
      d.reference,
      d.is_legacy_reference,
      d.title,
      d.description,
      d.ownership_scope,
      d.document_type,
      d.lifecycle_status,
      EXISTS (SELECT 1 FROM app.approval_requests ar WHERE ar.tenant_id=d.tenant_id AND ar.document_id=d.id AND ar.state IN ('pending_approval','under_review','approved')) AS approval_locked,
      d.company_id,
      c.display_name AS company_name,
      d.department_id,
      dep.name AS department_name,
      d.branch_id,
      br.name AS branch_name,
      d.library_id,
      dl.name AS library_name,
      d.folder_id,
      f.name AS folder_name,
      d.category_id,
      cat.code AS category_code,
      cat.name AS category_name,
      d.classification_id,
      cls.code AS classification_code,
      cls.label AS classification_label,
      cls.security_rank AS classification_rank,
      d.owner_membership_id,
      owner_up.display_name AS owner_display_name,
      creator_up.display_name AS created_by_display_name,
      d.keywords,
      d.review_date,
      d.expiry_date,
      lv.id AS latest_version_id,
      lv.major_version AS latest_major_version,
      lv.minor_version AS latest_minor_version,
      lf.id AS latest_file_id,
      lf.file_extension AS latest_file_extension,
      lf.processing_status AS latest_file_processing_status,
      lf.scan_status AS latest_file_scan_status,
      d.created_at,
      d.updated_at,
      '1'::text AS total_count
    FROM app.documents d
    INNER JOIN app.document_libraries dl ON dl.tenant_id = d.tenant_id AND dl.id = d.library_id
    INNER JOIN app.document_categories cat ON cat.tenant_id = d.tenant_id AND cat.id = d.category_id
    INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
    INNER JOIN app.tenant_memberships owner_tm ON owner_tm.tenant_id = d.tenant_id AND owner_tm.id = d.owner_membership_id
    INNER JOIN app.user_profiles owner_up ON owner_up.id = owner_tm.user_profile_id
    INNER JOIN app.user_profiles creator_up ON creator_up.id = d.created_by_user_id
    LEFT JOIN app.companies c ON c.tenant_id = d.tenant_id AND c.id = d.company_id
    LEFT JOIN app.departments dep ON dep.tenant_id = d.tenant_id AND dep.id = d.department_id
    LEFT JOIN app.branches br ON br.tenant_id = d.tenant_id AND br.id = d.branch_id
    LEFT JOIN app.folders f ON f.tenant_id = d.tenant_id AND f.id = d.folder_id
    LEFT JOIN LATERAL (
      SELECT v.id, v.major_version, v.minor_version
      FROM app.document_versions v
      WHERE v.tenant_id = d.tenant_id AND v.document_id = d.id
        AND (d.effective_version_id IS NULL OR v.id=d.effective_version_id)
      ORDER BY v.major_version DESC, v.minor_version DESC
      LIMIT 1
    ) lv ON true
    LEFT JOIN LATERAL (
      SELECT df.id, df.file_extension, df.processing_status, df.scan_status
      FROM app.document_files df
      WHERE df.tenant_id = d.tenant_id AND df.version_id = lv.id
      ORDER BY df.created_at DESC
      LIMIT 1
    ) lf ON true
    WHERE d.tenant_id = ${tenantId}::uuid AND d.id = ${documentId}::uuid
    AND (d.effective_version_id IS NOT NULL OR d.document_type<>'controlled' OR app.can_see_working_copy(d.tenant_id,d.id,
    (SELECT m.id FROM app.tenant_memberships m WHERE m.tenant_id=d.tenant_id AND m.user_profile_id=app.current_user_id() LIMIT 1))) AND (d.company_id IS NULL OR c.status='active')
    LIMIT 1
  `);
  return (result.rows[0] as unknown as DbDocumentRow | undefined) ?? null;
}

export async function dbListDocumentVersions(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
  membershipId: string,
): Promise<DbDocumentVersionRow[]> {
  const result = await db.execute(sql`
    SELECT
      v.id,
      v.document_id,
      v.major_version,
      v.minor_version,
      v.revision_reason,
      v.status,
      up.display_name AS created_by_display_name,
      v.created_at
    FROM app.document_versions v
    INNER JOIN app.user_profiles up ON up.id = v.created_by_user_id
    WHERE v.tenant_id = ${tenantId}::uuid AND v.document_id = ${documentId}::uuid
    AND (v.status IN ('effective','superseded') OR app.can_see_working_copy(v.tenant_id,v.document_id,${membershipId}::uuid,v.id))
    ORDER BY v.major_version DESC, v.minor_version DESC
  `);
  return result.rows as unknown as DbDocumentVersionRow[];
}

export async function dbListDocumentFiles(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
): Promise<DbDocumentFileRow[]> {
  const result = await db.execute(sql`
    SELECT *
    FROM app.document_files
    WHERE tenant_id = ${tenantId}::uuid AND document_id = ${documentId}::uuid
    ORDER BY created_at DESC
  `);
  return result.rows as unknown as DbDocumentFileRow[];
}

export async function dbListDocumentAccessGrants(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
): Promise<DbDocumentAccessGrantRow[]> {
  const result = await db.execute(sql`
    SELECT
      dag.id,
      dag.tenant_id,
      dag.document_id,
      dag.grantee_membership_id,
      gu.display_name AS grantee_display_name,
      NULL::text AS grantee_email,
      dag.can_read_metadata,
      dag.can_preview,
      dag.can_download,
      dag.reason,
      dag.status,
      gb.display_name AS granted_by_display_name,
      dag.granted_at,
      dag.expires_at,
      rb.display_name AS revoked_by_display_name,
      dag.revoked_at,
      dag.revocation_reason
    FROM app.document_access_grants dag
    INNER JOIN app.tenant_memberships tm ON tm.tenant_id = dag.tenant_id AND tm.id = dag.grantee_membership_id
    INNER JOIN app.user_profiles gu ON gu.id = tm.user_profile_id
    INNER JOIN app.user_profiles gb ON gb.id = dag.granted_by_user_id
    LEFT JOIN app.user_profiles rb ON rb.id = dag.revoked_by_user_id
    WHERE dag.tenant_id = ${tenantId}::uuid AND dag.document_id = ${documentId}::uuid
    ORDER BY dag.granted_at DESC
  `);
  return result.rows as unknown as DbDocumentAccessGrantRow[];
}

export async function dbListMembershipClearances(
  db: DatabaseClient,
  tenantId: string,
  membershipId?: string,
): Promise<DbMembershipClearanceRow[]> {
  const result = await db.execute(sql`
    SELECT
      mc.id,
      mc.tenant_id,
      mc.membership_id,
      mu.display_name AS member_display_name,
      NULL::text AS member_email,
      mc.classification_id,
      cls.code AS classification_code,
      cls.label AS classification_label,
      cls.security_rank,
      mc.scope_type,
      mc.company_id,
      c.display_name AS company_name,
      mc.department_id,
      dep.name AS department_name,
      mc.status,
      mc.reason,
      gb.display_name AS granted_by_display_name,
      mc.granted_at,
      mc.expires_at,
      mc.revoked_at,
      mc.revocation_reason
    FROM app.membership_clearances mc
    INNER JOIN app.tenant_memberships tm ON tm.tenant_id = mc.tenant_id AND tm.id = mc.membership_id
    INNER JOIN app.user_profiles mu ON mu.id = tm.user_profile_id
    INNER JOIN app.document_classifications cls ON cls.tenant_id = mc.tenant_id AND cls.id = mc.classification_id
    INNER JOIN app.user_profiles gb ON gb.id = mc.granted_by_user_id
    LEFT JOIN app.companies c ON c.tenant_id = mc.tenant_id AND c.id = mc.company_id
    LEFT JOIN app.departments dep ON dep.tenant_id = mc.tenant_id AND dep.id = mc.department_id
    WHERE mc.tenant_id = ${tenantId}::uuid
      AND (${membershipId ?? null}::uuid IS NULL OR mc.membership_id = ${membershipId ?? null}::uuid)
    ORDER BY mc.granted_at DESC
  `);
  return result.rows as unknown as DbMembershipClearanceRow[];
}

export async function dbGetDocumentDashboardStats(
  db: DatabaseClient,
  params: {
    tenantId: string;
    membershipId: string;
    hasTenantRead: boolean;
    allowedCompanyIds: string[];
    allowedDepartmentIds: string[];
    canUseExplicitGrants?: boolean;
    tenantClearanceRank: number;
    companyClearanceRanks?: Record<string, number>;
    departmentClearanceRanks?: Record<string, number>;
    reportScope?: ReportScope;
    companyId?: string;
    report?: boolean;
    includeTenantLibraries?: boolean;
    allowedLibraryCompanyIds?: string[] | null;
  },
): Promise<{
  metrics: {
    drafts: number;
    archived: number;
    available: number;
    owned: number;
    favourites: number;
    recent: number;
    lifecycle: Record<string, number>;
    trend: Record<string, number>;
  };
  totalDocuments: number;
  totalLibraries: number;
  filesAwaitingProcessing: number;
  quarantinedOrFailedFiles: number;
  recentDocuments: Array<{ id: string; reference: string; title: string }>;
  documentsByCompany: Array<{ companyId: string | null; companyName: string; count: number }>;
  documentsByCategory: Array<{
    categoryId: string;
    categoryCode: string;
    categoryName: string;
    count: number;
  }>;
}> {
  const visibility: DocumentVisibilityContext = {
    membershipId: params.membershipId,
    hasTenantRead: params.hasTenantRead,
    allowedCompanyIds: params.allowedCompanyIds,
    allowedDepartmentIds: params.allowedDepartmentIds,
    canUseExplicitGrants:
      params.canUseExplicitGrants ??
      (params.hasTenantRead ||
        params.allowedCompanyIds.length > 0 ||
        params.allowedDepartmentIds.length > 0),
    tenantClearanceRank: params.tenantClearanceRank,
    companyClearanceRanks: params.companyClearanceRanks ?? {},
    departmentClearanceRanks: params.departmentClearanceRanks ?? {},
  };
  const visPred = sql`${buildAuthorisedDocumentPredicate(visibility, 'd', 'cls')} AND ${reportFilter(params.reportScope)} AND (${params.companyId ?? null}::uuid IS NULL OR d.company_id=${params.companyId ?? null}::uuid)`;
  const libCompanyFilter =
    params.allowedLibraryCompanyIds === undefined || params.allowedLibraryCompanyIds === null
      ? null
      : sqlUuidArray(params.allowedLibraryCompanyIds);
  const allLibsAllowed =
    params.allowedLibraryCompanyIds === undefined
      ? params.hasTenantRead
      : params.allowedLibraryCompanyIds === null;
  const includeTenantLibs = params.includeTenantLibraries ?? params.hasTenantRead;

  const totals = await db.execute(sql`
WITH visible AS MATERIALIZED (
 SELECT d.id,d.tenant_id,d.company_id,d.category_id,d.reference,d.title,d.created_at,d.lifecycle_status,d.owner_membership_id,p.favourite,p.accessed_at
 FROM app.documents d JOIN app.document_classifications cls ON cls.tenant_id=d.tenant_id AND cls.id=d.classification_id
 LEFT JOIN app.personal_documents p ON p.tenant_id=d.tenant_id AND p.document_id=d.id AND p.membership_id=${params.membershipId}::uuid
 WHERE d.tenant_id=${params.tenantId}::uuid AND ${visPred}
 )
 SELECT (
    SELECT count(*)::int AS total_libraries
    FROM app.document_libraries dl
    WHERE dl.tenant_id = ${params.tenantId}::uuid
      AND dl.status = 'active'
      AND (
        ${allLibsAllowed}::boolean
        OR (${includeTenantLibs}::boolean AND dl.ownership_scope = 'tenant')
        OR (dl.ownership_scope = 'company' AND dl.company_id = ANY(${libCompanyFilter ?? sql`ARRAY[]::uuid[]`}))
      )
  ) AS total_libraries,
  (SELECT jsonb_build_object(
      'awaiting',count(*) FILTER (WHERE df.processing_status IN ('pending', 'uploaded', 'validating', 'scanning')),
      'quarantined_or_failed',count(*) FILTER (WHERE df.processing_status IN ('quarantined', 'failed'))
    ) FROM app.document_files df
    JOIN visible d ON d.tenant_id=df.tenant_id AND d.id=df.document_id
    WHERE df.tenant_id=${params.tenantId}::uuid
  ) AS files,
  (SELECT COALESCE(jsonb_agg(g ORDER BY cnt DESC,company_id),'[]'::jsonb) FROM (
    SELECT
      d.company_id,
      COALESCE(c.display_name, 'Tenant-Wide') AS company_name,
      count(*)::int AS cnt
    FROM visible d
    LEFT JOIN app.companies c ON c.tenant_id = d.tenant_id AND c.id = d.company_id
    WHERE d.lifecycle_status <> 'archived'
    GROUP BY d.company_id, c.display_name
    ORDER BY cnt DESC,d.company_id
    LIMIT ${params.report ? 100 : 10}
  ) g) AS companies,
  (SELECT COALESCE(jsonb_agg(g ORDER BY cnt DESC,category_id),'[]'::jsonb) FROM (
    SELECT
      cat.id AS category_id,
      cat.code AS category_code,
      cat.name AS category_name,
      count(*)::int AS cnt
    FROM visible d
    INNER JOIN app.document_categories cat ON cat.tenant_id = d.tenant_id AND cat.id = d.category_id
    WHERE d.lifecycle_status <> 'archived'
    GROUP BY cat.id, cat.code, cat.name
    ORDER BY cnt DESC,cat.id
    LIMIT ${params.report ? 100 : 10}
  ) g) AS categories,
  (SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'reference',reference,'title',title) ORDER BY accessed_at DESC,id),'[]'::jsonb)
   FROM (SELECT id,reference,title,accessed_at FROM visible
         WHERE NOT ${Boolean(params.report)}::boolean AND accessed_at IS NOT NULL AND lifecycle_status<>'archived'
         ORDER BY accessed_at DESC,id LIMIT 5) recent
  ) AS recent_documents,
  count(*) FILTER(WHERE lifecycle_status<>'archived')::int total_documents,
 jsonb_build_object(
 'archived',count(*) FILTER(WHERE lifecycle_status='archived'),
 'drafts',count(*) FILTER(WHERE lifecycle_status='draft'),
 'owned',count(*) FILTER(WHERE lifecycle_status<>'archived' AND owner_membership_id=${params.membershipId}::uuid),
 'favourites',count(*) FILTER(WHERE favourite AND lifecycle_status<>'archived'),
 'recent',count(*) FILTER(WHERE accessed_at IS NOT NULL AND lifecycle_status<>'archived'),
 'available',count(*) FILTER(WHERE lifecycle_status<>'archived' AND EXISTS(SELECT 1 FROM app.document_files df WHERE df.tenant_id=${params.tenantId}::uuid AND df.document_id=v.id AND df.processing_status='available')),
 'lifecycle',coalesce((SELECT jsonb_object_agg(status,n) FROM (SELECT lifecycle_status status,count(*) n FROM visible GROUP BY 1) x),'{}'),
 'trend',coalesce((SELECT jsonb_object_agg(month_key,n) FROM (SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM') AS month_key,count(*) n FROM visible GROUP BY 1 ORDER BY 1 DESC LIMIT 12) x),'{}')
 ) metrics FROM visible v
  `);

  const stats = totals.rows[0]!;
  const files = stats.files as { awaiting: number; quarantined_or_failed: number };
  return {
    metrics: stats.metrics as {
      drafts: number;
      archived: number;
      available: number;
      owned: number;
      favourites: number;
      recent: number;
      lifecycle: Record<string, number>;
      trend: Record<string, number>;
    },
    recentDocuments: stats.recent_documents as Array<{
      id: string;
      reference: string;
      title: string;
    }>,
    totalDocuments: Number(stats.total_documents),
    totalLibraries: Number(stats.total_libraries),
    filesAwaitingProcessing: files.awaiting,
    quarantinedOrFailedFiles: files.quarantined_or_failed,
    documentsByCompany: (
      stats.companies as Array<{
        company_id: string | null;
        company_name: string;
        cnt: number;
      }>
    ).map((r) => ({
      companyId: r.company_id,
      companyName: r.company_name,
      count: Number(r.cnt),
    })),
    documentsByCategory: (
      stats.categories as Array<{
        category_id: string;
        category_code: string;
        category_name: string;
        cnt: number;
      }>
    ).map((r) => ({
      categoryId: r.category_id,
      categoryCode: r.category_code,
      categoryName: r.category_name,
      count: Number(r.cnt),
    })),
  };
}

export async function dbGetMembershipClearanceMap(
  db: DatabaseClient,
  tenantId: string,
  membershipId: string,
): Promise<{
  tenantRank: number;
  companyRanks: Record<string, number>;
  departmentRanks: Record<string, number>;
}> {
  const res = await db.execute(sql`
    SELECT mc.scope_type, mc.company_id, mc.department_id, cls.security_rank
    FROM app.membership_clearances mc
    INNER JOIN app.document_classifications cls ON cls.tenant_id = mc.tenant_id AND cls.id = mc.classification_id
    WHERE mc.tenant_id = ${tenantId}::uuid
      AND mc.membership_id = ${membershipId}::uuid
      AND mc.status = 'active'
      AND (mc.expires_at IS NULL OR mc.expires_at > now())
  `);
  let tenantRank = 2; // Conservative default: Internal
  const companyRanks: Record<string, number> = {};
  const departmentRanks: Record<string, number> = {};
  for (const raw of res.rows as unknown as Array<{
    scope_type: 'tenant' | 'company' | 'department';
    company_id: string | null;
    department_id: string | null;
    security_rank: number;
  }>) {
    const rank = Number(raw.security_rank);
    if (raw.scope_type === 'tenant') {
      if (rank > tenantRank) tenantRank = rank;
    } else if (raw.scope_type === 'company' && raw.company_id) {
      if (rank > (companyRanks[raw.company_id] ?? 0)) companyRanks[raw.company_id] = rank;
    } else if (raw.scope_type === 'department' && raw.department_id) {
      if (rank > (departmentRanks[raw.department_id] ?? 0))
        departmentRanks[raw.department_id] = rank;
    }
  }
  return { tenantRank, companyRanks, departmentRanks };
}

export async function dbListTenantDocumentAuditEvents(
  db: DatabaseClient,
  tenantId: string,
  documentId: string,
  limit = 30,
) {
  const prefixes = sqlTextArray(['document.', 'folder.', 'library.']);
  const res = await db.execute(sql`
    SELECT
      ae.id,
      ae.tenant_id,
      ae.actor_user_id,
      up.display_name AS actor_display_name,
      ae.actor_type,
      ae.event_type,
      ae.target_entity_type,
      ae.target_entity_id,
      ae.outcome,
      ae.correlation_id,
CASE WHEN ae.event_type='document.moved' AND ae.target_entity_type='document' AND ae.outcome='success'
THEN jsonb_build_object('fromLibrary',ae.metadata->>'fromLibrary','fromFolder',ae.metadata->>'fromFolder','toLibrary',ae.metadata->>'toLibrary','toFolder',ae.metadata->>'toFolder')
ELSE '{}'::jsonb END metadata,NULL before_state,NULL after_state,
      ae.occurred_at
    FROM audit.events ae
    LEFT JOIN app.user_profiles up ON up.id = ae.actor_user_id
    WHERE ae.tenant_id = ${tenantId}::uuid
      AND (CASE WHEN ae.target_entity_type='document' THEN ae.target_entity_id ELSE ae.metadata->>'document_id' END) = ${documentId}::text
      AND EXISTS (SELECT 1 FROM unnest(${prefixes}) AS p WHERE ae.event_type LIKE p || '%')
    ORDER BY ae.occurred_at DESC,ae.id DESC
    LIMIT ${limit}
  `);
  return res.rows;
}

export async function dbGetReservedBytesForTenant(
  db: DatabaseClient,
  tenantId: string,
): Promise<string> {
  const res = await db.execute(sql`
    SELECT COALESCE(reserved_bytes, 0)::text AS reserved_bytes
    FROM app.tenant_storage_usage
    WHERE tenant_id = ${tenantId}::uuid
    LIMIT 1
  `);
  return (res.rows[0] as { reserved_bytes: string } | undefined)?.reserved_bytes ?? '0';
}

export async function dbEnqueueDocumentJob(
  db: DatabaseClient,
  params: {
    tenantId: string;
    jobType: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
  },
): Promise<string> {
  const res = await db.execute(sql`
    INSERT INTO app.document_processing_jobs (tenant_id, job_type, idempotency_key, payload, status)
    VALUES (${params.tenantId}::uuid, ${params.jobType}::text, ${params.idempotencyKey}::text, ${JSON.stringify(params.payload)}::jsonb, 'pending')
    ON CONFLICT (tenant_id, idempotency_key) DO UPDATE SET updated_at = app.document_processing_jobs.updated_at
    RETURNING id
  `);
  return (res.rows[0] as { id: string }).id;
}

export async function dbClaimNextDocumentProcessingJob(
  db: DatabaseClient,
  workerId: string,
  staleAfterSeconds = 300,
): Promise<ClaimedDocumentJobRow | null> {
  const res = await db.execute(sql`
    SELECT id, tenant_id, job_type, idempotency_key, payload, attempts, max_attempts
    FROM app.claim_next_document_processing_job(
      ${workerId}::text,
      ${staleAfterSeconds}::integer
    )
  `);
  return (res.rows[0] as unknown as ClaimedDocumentJobRow | undefined) ?? null;
}

export async function dbListTenantsWithExpiredUploads(
  db: DatabaseClient,
  limit = 20,
): Promise<string[]> {
  const res = await db.execute(sql`
    SELECT tenant_id
    FROM app.list_tenants_with_expired_uploads(${limit}::integer)
  `);
  return (res.rows as unknown as Array<{ tenant_id: string }>).map((r) => r.tenant_id);
}

export async function dbListTenantsForReviewExpirySweep(
  db: DatabaseClient,
  limit = 50,
): Promise<string[]> {
  const res = await db.execute(sql`
    SELECT tenant_id
    FROM app.list_tenants_for_review_expiry_sweep(${limit}::integer)
  `);
  return (res.rows as unknown as Array<{ tenant_id: string }>).map((r) => r.tenant_id);
}

export function visibleAuditDocument(visibility: DocumentVisibilityContext, companyId?: string) {
  return sql`EXISTS (SELECT 1 FROM app.documents d JOIN app.document_classifications cls ON cls.tenant_id=d.tenant_id AND cls.id=d.classification_id
 WHERE d.tenant_id=e.tenant_id AND (${companyId ?? null}::uuid IS NULL OR d.company_id=${companyId ?? null}::uuid) AND d.id::text=CASE WHEN e.target_entity_type='document' THEN e.target_entity_id ELSE e.metadata->>'document_id' END
 AND ${buildAuthorisedDocumentPredicate(visibility)})`;
}

export async function dbListAuthorisedDocumentAuditEvents(
  db: DatabaseClient,
  params: {
    tenantId: string;
    visibility: DocumentVisibilityContext;
    limit?: number;
    companyId?: string;
    includeLibraryEvents?: boolean;
  },
) {
  const res =
    await db.execute(sql`SELECT e.id,e.tenant_id,e.event_type,e.target_entity_type,e.outcome,e.occurred_at,e.actor_type,
 NULL AS actor_user_id,NULL AS actor_display_name,NULL AS correlation_id,NULL AS target_entity_id
 FROM audit.events e WHERE e.tenant_id=${params.tenantId}::uuid AND e.outcome='success' AND
 ((e.event_type IN ('document.registered','document.moved','document.metadata.updated','document.version.created','document.archived','document.file.available','document.file.promoted','document.upload.completed') AND ${visibleAuditDocument(params.visibility, params.companyId)})
 OR (${params.includeLibraryEvents ?? false} AND (e.event_type LIKE 'library.%' OR e.event_type LIKE 'folder.%')))
 ORDER BY e.occurred_at DESC,e.id DESC LIMIT ${Math.min(50, params.limit ?? 6)}`);
  return res.rows;
}

export async function dbGetAuthorisedDocumentIds(
  db: DatabaseClient,
  tenantId: string,
  visibility: DocumentVisibilityContext,
  candidateIds: string[],
): Promise<Set<string>> {
  const validIds = candidateIds.filter((id) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
  );
  if (validIds.length === 0) return new Set();
  const visPred = buildAuthorisedDocumentPredicate(visibility, 'd', 'cls');
  const res = await db.execute(sql`
    SELECT d.id
    FROM app.documents d
    INNER JOIN app.document_classifications cls ON cls.tenant_id = d.tenant_id AND cls.id = d.classification_id
    WHERE d.tenant_id = ${tenantId}::uuid
      AND d.id = ANY(${sqlUuidArray(validIds)})
      AND ${visPred}
  `);
  return new Set((res.rows as unknown as Array<{ id: string }>).map((r) => r.id));
}
