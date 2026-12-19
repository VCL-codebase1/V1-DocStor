import type { AuthenticatedUserContext } from '@v1-docstor/contracts';

/**
 * Identifies isolated synthetic demonstration tenant workspaces (`*-demo`).
 * Real customer tenants always evaluate to `false` so demonstration fixtures
 * never leak into authenticated tenant shells, dashboards, or libraries.
 */
export function isDemoTenantWorkspace(
  userContext: AuthenticatedUserContext | null | undefined,
): boolean {
  const activeWorkspace = userContext?.activeWorkspace;
  return Boolean(
    activeWorkspace?.workspaceType === 'tenant' &&
    activeWorkspace.tenantSlug &&
    activeWorkspace.tenantSlug.endsWith('-demo'),
  );
}
