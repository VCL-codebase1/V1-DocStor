'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  CompanySummaryItem,
  CreateCompanyInput,
  UpdateCompanyInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  createCompany,
  fetchCompanies,
  fetchCompany,
  transitionCompanyStatus,
  updateCompany,
} from '@/lib/tenant-api-client';

export function useCompaniesLite(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-all-lite'],
    enabled: Boolean(tenantId && enabled),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100 });
    },
  });
}

export function useCompanies() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    company: CompanySummaryItem;
    action: 'suspend' | 'reactivate' | 'archive';
  } | null>(null);

  const canCreate = hasPermission('company:create', 'organisation:manage');
  const canManageLifecycle = hasPermission('company:manage_lifecycle', 'organisation:manage');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies', { page, search, status }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, {
        page,
        pageSize: 15,
        search: search || undefined,
        status: status as 'active' | 'suspended' | 'inactive' | 'archived' | undefined,
      });
    },
  });

  const allCompaniesQuery = useCompaniesLite(createOpen);

  const createMutation = useMutation({
    mutationFn: async (values: CreateCompanyInput) => {
      const token = await getAccessToken();
      return createCompany(token, tenantId!, values);
    },
    onSuccess: () => {
      message.success('Company created.');
      setCreateOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to create company.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (p: {
      companyId: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await getAccessToken();
      return transitionCompanyStatus(token, tenantId!, p.companyId, p.action, p.reason);
    },
    onSuccess: () => {
      message.success('Company status updated.');
      setLifecycleTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to update company status.'),
  });

  return {
    ...api,
    search,
    setSearch,
    status,
    setStatus,
    page,
    setPage,
    createOpen,
    setCreateOpen,
    lifecycleTarget,
    setLifecycleTarget,
    canCreate,
    canManageLifecycle,
    query,
    allCompanies: allCompaniesQuery.data?.items ?? [],
    createMutation,
    lifecycleMutation,
  };
}

export function useCompanyDetail(companyId: string) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;
  const [editing, setEditing] = useState(false);

  const canUpdate = hasPermission('company:update', 'organisation:manage');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'company', companyId],
    enabled: Boolean(tenantId && companyId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompany(token, tenantId!, companyId);
    },
  });

  const companiesQuery = useCompaniesLite(editing);

  const updateMutation = useMutation({
    mutationFn: async (vals: UpdateCompanyInput) => {
      const token = await getAccessToken();
      return updateCompany(token, tenantId!, companyId, vals);
    },
    onSuccess: () => {
      message.success('Company updated.');
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to update company.'),
  });

  return {
    ...api,
    editing,
    setEditing,
    canUpdate,
    query,
    allCompanies: companiesQuery.data?.items ?? [],
    updateMutation,
  };
}
