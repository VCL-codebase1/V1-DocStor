'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchTenantAuditEvents } from '@/lib/tenant-api-client';

export function useTenantAudit() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'success' | 'denied' | 'failure' | undefined>(undefined);
  const [eventType, setEventType] = useState('');
  const [page, setPage] = useState(1);
  const [inspected, setInspected] = useState<TenantAuditEventItem | null>(null);

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'audit', { page, search, outcome, eventType }],
    enabled: Boolean(tenantId),
    queryFn: async () =>
      fetchTenantAuditEvents(await getAccessToken(), tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        outcome,
        eventType: eventType || undefined,
      }),
  });

  return {
    search,
    setSearch,
    outcome,
    setOutcome,
    eventType,
    setEventType,
    page,
    setPage,
    inspected,
    setInspected,
    query,
  };
}
