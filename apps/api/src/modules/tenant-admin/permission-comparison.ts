import { ForbiddenException } from '@nestjs/common';
import type { PermissionCatalogueQuery } from '@v1-docstor/contracts';
import type { TenantScopedAuthority, TenantScopeService } from './tenant-scope.service.js';

// Compare one of the caller's own active assignments. Derive the parent from the
// same grant snapshot so a client cannot combine two unrelated scopes.
export function permissionComparison(
  scope: TenantScopeService,
  auth: TenantScopedAuthority,
  query: PermissionCatalogueQuery,
) {
  const { departmentId } = query;
  const companyId = departmentId ? auth.departmentOwners?.get(departmentId) : query.companyId;
  if (
    (departmentId && companyId === undefined) ||
    (query.companyId && !Object.hasOwn(auth.scoped.companyPermissions, query.companyId))
  ) {
    throw new ForbiddenException({
      code: 'SCOPE_FORBIDDEN',
      message: 'Choose one of your assigned scopes.',
    });
  }

  const level = departmentId ? 'department' : companyId ? 'company' : 'tenant';
  const delegable = scope.getDelegablePermissionSet(auth, level, companyId, departmentId);
  return (code: string, isDelegable: boolean) => {
    const heldAtTenant = scope.hasTenantPermission(auth, code);
    const heldInScope = departmentId
      ? scope.hasDepartmentPermission(auth, companyId ?? null, departmentId, code)
      : companyId
        ? scope.hasCompanyPermission(auth, companyId, code)
        : heldAtTenant;
    return {
      heldAtTenant,
      heldInScope,
      canDelegate: isDelegable && !code.startsWith('platform:') && delegable.has(code),
    };
  };
}
