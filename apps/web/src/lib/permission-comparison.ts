import type {
  PermissionCatalogueItem,
  PermissionCatalogueQuery,
  RoleAssignmentSummary,
} from '@v1-docstor/contracts';

export interface ComparisonScope {
  value: string;
  label: string;
  query: PermissionCatalogueQuery;
}

const workspace: ComparisonScope = { value: 'tenant', label: 'Workspace', query: {} };

export function comparisonScopes(roles: RoleAssignmentSummary[], readOnly: boolean) {
  if (!readOnly) return [workspace];
  const options = new Map<string, ComparisonScope>();
  if (roles.some((role) => role.scopeLevel === 'tenant')) options.set('tenant', workspace);
  for (const { scopeLevel, companyId, companyName, departmentId, departmentName } of roles) {
    if (scopeLevel === 'company' && companyId) {
      const value = 'company-' + companyId;
      options.set(value, { value, label: companyName ?? companyId, query: { companyId } });
    }
    if (scopeLevel === 'department' && departmentId) {
      const value = 'department-' + departmentId;
      options.set(value, {
        value,
        label: (companyName ?? 'Group') + ' / ' + (departmentName ?? departmentId),
        query: { departmentId },
      });
    }
  }
  return options.size ? Array.from(options.values()) : [workspace];
}

export function permissionRestriction(
  permission: Pick<PermissionCatalogueItem, 'heldInScope' | 'canDelegate' | 'isDelegable'>,
) {
  if (permission.canDelegate) return undefined;
  if (permission.heldInScope === false) {
    return {
      label: 'Above your ceiling',
      reason: 'You do not hold this permission in the displayed scope.',
    };
  }
  return {
    label: 'Cannot delegate',
    reason: permission.isDelegable
      ? 'You hold this permission but cannot grant it in the displayed scope.'
      : 'This permission cannot be delegated.',
  };
}
