'use client';

import { useState } from 'react';
import type { PlatformAuditEventItem } from '@v1-docstor/contracts';
import { usePlatformAuditEvents } from '@/hooks/platform/use-platform-api';

export function useAuditController() {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState('');
  const [outcome, setOutcome] = useState<'success' | 'denied' | 'failure' | undefined>(undefined);
  const [selectedEvent, setSelectedEvent] = useState<PlatformAuditEventItem | null>(null);

  const query = usePlatformAuditEvents({
    page,
    pageSize,
    search: search.trim() || undefined,
    outcome,
  });

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleOutcomeChange = (value: 'success' | 'denied' | 'failure' | undefined) => {
    setOutcome(value);
    setPage(1);
  };

  return {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    outcome,
    handleOutcomeChange,
    selectedEvent,
    setSelectedEvent,
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
  };
}
