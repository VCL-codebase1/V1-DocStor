'use client';
import { liveRefresh } from '@/lib/query-refresh';

import { useWorkspaceScope } from '@/hooks/use-sidebar-state';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantAuditEvents } from '@/lib/tenant-api-client';

export function useTenantAudit() {
  const { companies } = useWorkspaceScope();
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  const [filters, setFilters] = useState<{
    actor?: string;
    resource?: string;
    category?: string;
    fromDate?: string;
    toDate?: string;
    companyId?: string;
  }>({});
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'success' | 'denied' | 'failure' | undefined>(undefined);
  const [eventType, setEventType] = useState('');
  const [page, setPage] = useState(1);
  const [inspected, setInspected] = useState<TenantAuditEventItem | null>(null);

  const query = useQuery({
    queryKey: [
      'tenant',
      tenantId,
      userProfileId,
      'audit',
      contextKey,
      { ...filters, page, search, outcome, eventType },
    ],
    staleTime: 0,
    gcTime: 0,
    ...liveRefresh,
    enabled: Boolean(tenantId),
    queryFn: async () =>
      fetchTenantAuditEvents(await getAccessToken(), tenantId!, {
        ...filters,
        page,
        pageSize: 20,
        search: search || undefined,
        outcome,
        eventType: eventType || undefined,
      }),
  });

  return {
    search,
    companies: companies.filter((c) => c.id !== 'all').map((c) => ({ label: c.name, value: c.id })),
    setSearch,
    outcome,
    setOutcome,
    eventType,
    setEventType,
    page,
    setPage,
    filters,
    setFilters,
    inspected: query.isError
      ? null
      : (query.data?.items.find((item) => item.id === inspected?.id) ?? null),
    setInspected,
    query,
  };
}
