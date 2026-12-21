'use client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useTenantApi } from './use-tenant-api';
import { apiFetch } from '@/lib/api-client';
import { fetchDashboardOverview, fetchTenantOnboarding } from '@/lib/tenant-api-client';

export function useOperations(report = false) {
  const { tenantId, userProfileId, getAccessToken, contextKey, companyId } = useTenantApi();
  return useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'dashboard-overview', contextKey, report],
    enabled: Boolean(tenantId),
    refetchInterval: 60000,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () =>
      fetchDashboardOverview(await getAccessToken(), tenantId!, companyId, report),
  });
}
export function useSetupHistory() {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  return useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'setup', contextKey],
    enabled: Boolean(tenantId),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: true,
    queryFn: async () => fetchTenantOnboarding(await getAccessToken(), tenantId!),
  });
}
export function useDismissSetup() {
  const { tenantId, getAccessToken, handleApiError } = useTenantApi();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      apiFetch('/tenant/onboarding/dismiss', await getAccessToken(), {
        tenantId: tenantId!,
        method: 'PATCH',
      }),
    onError: (e) => handleApiError(e),
    onSuccess: () => cache.invalidateQueries({ queryKey: ['tenant', tenantId] }),
  });
}
