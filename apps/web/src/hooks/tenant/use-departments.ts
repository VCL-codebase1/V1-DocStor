'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { CreateDepartmentInput, DepartmentSummaryItem } from '@v1-docstor/contracts';
import { useCompaniesLite } from '@/hooks/tenant/use-companies';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  createDepartment,
  updateDepartment,
  fetchDepartments,
  transitionDepartmentStatus,
} from '@/lib/tenant-api-client';

export function useDepartmentsLite(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'departments-lite'],
    enabled: Boolean(tenantId && enabled),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });
}

export function useParentDepartmentCandidates(
  companyId: string | null | undefined,
  enabled: boolean,
) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'departments-parent', companyId],
    enabled: Boolean(tenantId && enabled && companyId !== undefined),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, {
        page: 1,
        pageSize: 100,
        companyId: companyId ?? undefined,
        scope: companyId === null ? 'group' : 'company',
        status: 'active',
      });
    },
  });
}

export function useDepartments() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [companyFilter, setCompanyFilter] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<DepartmentSummaryItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    department: DepartmentSummaryItem;
    action: 'suspend' | 'reactivate' | 'archive';
  } | null>(null);

  const canCreate = hasPermission('department:create', 'organisation:manage');
  const canManageLifecycle = hasPermission('department:manage_lifecycle', 'organisation:manage');

  const companiesQuery = useCompaniesLite(true);

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'departments', { page, search, companyFilter }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, {
        page,
        pageSize: 20,
        companyId: companyFilter === 'group' ? undefined : companyFilter,
        scope: companyFilter === 'group' ? 'group' : undefined,
        search: search || undefined,
      });
    },
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    void queryClient.invalidateQueries({
      queryKey: ['documents', tenantId, userProfileId, 'lookup-departments'],
    });
  };
  const updateMutation = useMutation({
    mutationFn: async (vals: CreateDepartmentInput) => {
      if (!editing) throw Error('Select a department.');
      const { name, code, parentDepartmentId, description, coverage, coveredCompanyIds } = vals;
      const trimmedDescription = description?.trim();
      const payload = {
        name,
        code,
        parentDepartmentId: parentDepartmentId ?? null,
        description: trimmedDescription ? trimmedDescription : null,
        ...(editing.scope === 'group' && coverage
          ? {
              coverage,
              ...(coverage === 'selected' ? { coveredCompanyIds } : {}),
            }
          : {}),
      };
      return updateDepartment(await getAccessToken(), tenantId!, editing.id, payload);
    },
    onSuccess: () => {
      message.success('Department updated.');
      setEditing(null);
      setCreateOpen(false);
      refresh();
    },
    onError: (err) => handleApiError(err, 'Unable to update department.'),
  });
  const createMutation = useMutation({
    mutationFn: async (vals: CreateDepartmentInput) => {
      const token = await getAccessToken();
      return createDepartment(token, tenantId!, vals);
    },
    onSuccess: () => {
      message.success('Department created.');
      setCreateOpen(false);
      refresh();
    },
    onError: (err) => handleApiError(err, 'Unable to create department.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (p: {
      id: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await getAccessToken();
      return transitionDepartmentStatus(token, tenantId!, p.id, p.action, p.reason);
    },
    onSuccess: () => {
      message.success('Department status updated.');
      setLifecycleTarget(null);
      refresh();
    },
    onError: (err) => handleApiError(err, 'Unable to update department status.'),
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
    editing,
    setEditing,
    updateMutation,
    canUpdate: hasPermission('department:update', 'organisation:manage'),
    canCreate,
    canManageLifecycle,
    companies: companiesQuery.data?.items ?? [],
    query,
    createMutation,
    lifecycleMutation,
  };
}
