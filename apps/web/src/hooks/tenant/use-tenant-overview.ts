'use client';

import { useQuery } from '@tanstack/react-query';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantOverview } from '@/lib/tenant-api-client';

export function useTenantOverview() {
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken } = api;

  const canManageSettings = hasPermission('tenant:configure', 'tenant:read');
  const canManageOrg = hasPermission(
    'organisation:read',
    'organisation:manage',
    'company:create',
    'company:update',
    'department:create',
    'branch:create',
  );
  const canManageUsers = hasPermission(
    'membership:read',
    'membership:manage',
    'membership:invite',
    'membership:suspend',
  );
  const canManageRoles = hasPermission(
    'rbac:read',
    'rbac:manage',
    'rbac:role_create',
    'rbac:role_update',
    'rbac:role_assign',
  );
  const canManageInvitations = hasPermission(
    'invitation:read',
    'invitation:manage',
    'membership:invite',
  );
  const canReadAudit = hasPermission('audit:read');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'admin-overview'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchTenantOverview(token, tenantId!);
    },
  });

  return {
    ...api,
    canManageSettings,
    canManageOrg,
    canManageUsers,
    canManageRoles,
    canManageInvitations,
    canReadAudit,
    query,
  };
}
