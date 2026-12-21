'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  CreateRoleInput,
  DuplicateRoleInput,
  RoleScopeType,
  RoleSummaryItem,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  archiveRole,
  createRole,
  duplicateRole,
  fetchPermissionsCatalogue,
  fetchRoleDetail,
  fetchRoles,
  updateRole,
} from '@/lib/tenant-api-client';

export function useRolesLite(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'roles-lite'],
    enabled: Boolean(tenantId && enabled),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchRoles(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });
}

export function useRolesDirectory() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'system' | 'custom'>('all');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [duplicateTarget, setDuplicateTarget] = useState<RoleSummaryItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<RoleSummaryItem | null>(null);

  const canCreate = hasPermission('rbac:role_create', 'rbac:manage');
  const canArchive = hasPermission('rbac:role_update', 'rbac:manage');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'roles', { page, search, typeFilter }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchRoles(token, tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        type: typeFilter,
      });
    },
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });

  const createMutation = useMutation({
    mutationFn: async (values: CreateRoleInput) =>
      createRole(await getAccessToken(), tenantId!, { ...values, permissionCodes: [] }),
    onSuccess: () => {
      message.success('Custom role created. Open it to configure permissions.');
      setCreateOpen(false);
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to create role.'),
  });

  const duplicateMutation = useMutation({
    mutationFn: async (p: { roleId: string; values: DuplicateRoleInput }) =>
      duplicateRole(await getAccessToken(), tenantId!, p.roleId, p.values),
    onSuccess: () => {
      message.success('Role duplicated as a custom role.');
      setDuplicateTarget(null);
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to duplicate role.'),
  });

  const archiveMutation = useMutation({
    mutationFn: async (p: { roleId: string; reason: string }) =>
      archiveRole(await getAccessToken(), tenantId!, p.roleId, p.reason),
    onSuccess: () => {
      message.success('Custom role archived.');
      setArchiveTarget(null);
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to archive role.'),
  });

  return {
    ...api,
    search,
    setSearch,
    typeFilter,
    setTypeFilter,
    page,
    setPage,
    createOpen,
    setCreateOpen,
    duplicateTarget,
    setDuplicateTarget,
    archiveTarget,
    setArchiveTarget,
    canCreate,
    canArchive,
    query,
    createMutation,
    duplicateMutation,
    archiveMutation,
  };
}

export function useRoleEditor(roleId: string) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [draftCodes, setDraftCodes] = useState<string[] | null>(null);
  const canEdit = hasPermission('rbac:role_update', 'rbac:manage');

  const roleQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'role-detail', roleId],
    enabled: Boolean(tenantId && roleId),
    queryFn: async () => fetchRoleDetail(await getAccessToken(), tenantId!, roleId),
  });

  const permissionsQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'permissions-catalogue'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchPermissionsCatalogue(await getAccessToken(), tenantId!),
  });

  const selectedCodes = draftCodes ?? roleQuery.data?.permissionCodes ?? [];

  const saveMutation = useMutation({
    mutationFn: async (values: {
      name: string;
      description: string;
      allowedScopes: RoleScopeType[];
    }) =>
      updateRole(await getAccessToken(), tenantId!, roleId, {
        name: values.name,
        description: values.description || null,
        allowedScopes: values.allowedScopes,
        permissionCodes: selectedCodes,
      }),
    onSuccess: () => {
      message.success('Role updated.');
      setDraftCodes(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to update role.'),
  });

  return {
    ...api,
    canEdit,
    roleQuery,
    permissionsQuery,
    selectedCodes,
    setDraftCodes,
    saveMutation,
  };
}
