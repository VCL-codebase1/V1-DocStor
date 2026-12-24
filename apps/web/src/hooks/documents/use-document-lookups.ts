'use client';

import { useQuery } from '@tanstack/react-query';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchDocumentMemberOptions } from '@/lib/document-api-client';
import { fetchBranches, fetchCompanies, fetchDepartments } from '@/lib/tenant-api-client';

export function useDocLookupCompanies() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'lookup-companies'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchCompanies(await getAccessToken(), tenantId!, { pageSize: 100 }),
  });
}

export function useDocLookupDepartments() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'lookup-departments'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchDepartments(await getAccessToken(), tenantId!, { pageSize: 100 }),
  });
}

export function useDocLookupBranches() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'lookup-branches'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchBranches(await getAccessToken(), tenantId!, { pageSize: 100 }),
  });
}

export function useDocLookupMembers(companyId?: string) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  return useQuery({
    queryKey: [
      'documents',
      tenantId,
      userProfileId,
      'lookup-members',
      companyId ?? 'all',
      contextKey,
    ],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const items = await fetchDocumentMemberOptions(await getAccessToken(), tenantId!, {
        companyId,
      });
      return { items };
    },
  });
}
