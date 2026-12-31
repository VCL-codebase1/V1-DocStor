import { sql, sqlUuidArray } from '@v1-docstor/database';
import type { TenantScopedAuthority } from '../tenant-admin/tenant-scope.service.js';

// Used alongside the scoped document:read predicate for all three retrieval paths.
export function previewScope(auth: TenantScopedAuthority) {
  const { tenantPermissions, companyPermissions, departmentPermissions } = auth.scoped;
  if (tenantPermissions.includes('document:preview')) return sql`true`;
  const scopes = (permissions: Record<string, readonly string[]>) =>
    Object.entries(permissions)
      .filter(([, codes]) => codes.includes('document:preview'))
      .map(([id]) => id);
  const companies = scopes(companyPermissions);
  const departments = scopes(departmentPermissions);
  if (!companies.length && !departments.length) return sql`false`;
  return sql`(
    (d.ownership_scope='company' AND d.company_id=ANY(${sqlUuidArray(companies)}))
    OR d.department_id=ANY(${sqlUuidArray(departments)})
    OR EXISTS (
      SELECT 1 FROM app.document_access_grants g
      WHERE g.tenant_id=d.tenant_id AND g.document_id=d.id
        AND g.grantee_membership_id=${auth.membershipId}::uuid AND g.can_preview
        AND g.status='active' AND (g.expires_at IS NULL OR g.expires_at>now())
    )
  )`;
}
