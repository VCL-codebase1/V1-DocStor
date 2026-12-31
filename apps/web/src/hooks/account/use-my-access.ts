'use client';
import { useQuery } from '@tanstack/react-query';
import type { MyAccess } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { apiFetch } from '@/lib/api-client';

export function useMyAccess(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['my-access', tenantId, userProfileId],
    enabled: Boolean(enabled && tenantId && userProfileId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () =>
      apiFetch<MyAccess>('/tenant/my-access', await getAccessToken(), { tenantId }),
  });
}
