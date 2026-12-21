'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { TenantMembershipStatus } from '@v1-docstor/contracts';
import { useCompaniesLite } from '@/hooks/tenant/use-companies';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchMemberships } from '@/lib/tenant-api-client';

export function useMemberships() {
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken } = api;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<TenantMembershipStatus | undefined>(undefined);
  const [companyId, setCompanyId] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [inviteOpen, setInviteOpen] = useState(false);

  const canInvite = hasPermission('membership:invite', 'invitation:manage', 'membership:manage');
  const companiesQuery = useCompaniesLite(true);

  const query = useQuery({
    queryKey: [
      'tenant',
      tenantId,
      userProfileId,
      'memberships',
      { page, search, status, companyId },
    ],
    enabled: Boolean(tenantId),
    queryFn: async () =>
      fetchMemberships(await getAccessToken(), tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        status,
        companyId,
      }),
  });

  return {
    ...api,
    search,
    setSearch,
    status,
    setStatus,
    companyId,
    setCompanyId,
    page,
    setPage,
    inviteOpen,
    setInviteOpen,
    canInvite,
    companies: companiesQuery.data?.items ?? [],
    query,
  };
}
