'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { BranchSummaryItem, CreateBranchInput } from '@v1-docstor/contracts';
import { useCompaniesLite } from '@/hooks/tenant/use-companies';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { createBranch, fetchBranches, transitionBranchStatus } from '@/lib/tenant-api-client';

export function useBranches() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [companyFilter, setCompanyFilter] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    branch: BranchSummaryItem;
    action: 'suspend' | 'reactivate' | 'archive';
  } | null>(null);

  const canCreate = hasPermission('branch:create', 'organisation:manage');
  const canManageLifecycle = hasPermission('branch:manage_lifecycle', 'organisation:manage');

  const companiesQuery = useCompaniesLite(true);

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'branches', { page, search, companyFilter }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchBranches(token, tenantId!, {
        page,
        pageSize: 20,
        companyId: companyFilter,
        search: search || undefined,
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (vals: CreateBranchInput) => {
      const token = await getAccessToken();
      return createBranch(token, tenantId!, { ...vals, addressMetadata: {} });
    },
    onSuccess: () => {
      message.success('Branch created.');
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to create branch.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (p: {
      id: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await getAccessToken();
      return transitionBranchStatus(token, tenantId!, p.id, p.action, p.reason);
    },
    onSuccess: () => {
      message.success('Branch status updated.');
      setLifecycleTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to update branch status.'),
  });

  return {
    ...api,
    companyFilter,
    setCompanyFilter,
    search,
    setSearch,
    page,
    setPage,
    createOpen,
    setCreateOpen,
    lifecycleTarget,
    setLifecycleTarget,
    canCreate,
    canManageLifecycle,
    companies: companiesQuery.data?.items ?? [],
    query,
    createMutation,
    lifecycleMutation,
  };
}
