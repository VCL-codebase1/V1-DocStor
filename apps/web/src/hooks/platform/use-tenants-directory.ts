'use client';

import { useState } from 'react';
import type { TENANT_LIFECYCLE_STATUSES } from '@v1-docstor/contracts';
import { usePlatformTenants } from '@/hooks/platform/use-platform-api';

export function useTenantsDirectory() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);

  const query = usePlatformTenants({
    page,
    pageSize,
    search: search.trim() || undefined,
    status: statusFilter as (typeof TENANT_LIFECYCLE_STATUSES)[number] | undefined,
  });

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleStatusChange = (value: string | undefined) => {
    setStatusFilter(value);
    setPage(1);
  };

  return {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    statusFilter,
    handleStatusChange,
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
  };
}
