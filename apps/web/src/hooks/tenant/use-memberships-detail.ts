'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { AssignRoleInput, UpdateMembershipInput } from '@v1-docstor/contracts';
import { useCompaniesLite } from '@/hooks/tenant/use-companies';
import { useDepartmentsLite } from '@/hooks/tenant/use-departments';
import { useRolesLite } from '@/hooks/tenant/use-roles';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  assignCompanyMembership,
  assignDepartmentMembership,
  assignRole,
  fetchMembershipDetail,
  revokeCompanyMembership,
  revokeDepartmentMembership,
  revokeRoleAssignment,
  transitionMembershipStatus,
  updateMembership,
} from '@/lib/tenant-api-client';

export function useMembershipDetail(membershipId: string) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [lifecycleAction, setLifecycleAction] = useState<
    'suspend' | 'reactivate' | 'revoke' | null
  >(null);
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [revokeRoleTarget, setRevokeRoleTarget] = useState<string | null>(null);

  const canUpdate = hasPermission('membership:manage');
  const canAssignScope = hasPermission('membership:assign_scope', 'membership:manage');
  const canManageLifecycle = hasPermission('membership:suspend', 'membership:manage');
  const canAssignRoles = hasPermission('rbac:role_assign', 'rbac:manage');

  const detailQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'membership-detail', membershipId],
    enabled: Boolean(tenantId && membershipId),
    queryFn: async () => fetchMembershipDetail(await getAccessToken(), tenantId!, membershipId),
  });

  const companiesQuery = useCompaniesLite(companyModalOpen || deptModalOpen || roleModalOpen);
  const departmentsQuery = useDepartmentsLite(deptModalOpen || roleModalOpen);
  const rolesQuery = useRolesLite(roleModalOpen);

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
  const ok = (msg: string, close?: () => void) => () => {
    message.success(msg);
    close?.();
    invalidate();
  };

  const updateMetaMutation = useMutation({
    mutationFn: async (v: UpdateMembershipInput) =>
      updateMembership(await getAccessToken(), tenantId!, membershipId, v),
    onSuccess: ok('Membership details updated.'),
    onError: (err) => handleApiError(err, 'Unable to update membership.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (p: { action: 'suspend' | 'reactivate' | 'revoke'; reason: string }) =>
      transitionMembershipStatus(
        await getAccessToken(),
        tenantId!,
        membershipId,
        p.action,
        p.reason,
      ),
    onSuccess: ok('Membership status updated.', () => setLifecycleAction(null)),
    onError: (err) => handleApiError(err, 'Unable to update membership status.'),
  });

  const addCompanyMutation = useMutation({
    mutationFn: async (v: { companyId: string; jobTitle?: string }) =>
      assignCompanyMembership(await getAccessToken(), tenantId!, membershipId, {
        companyId: v.companyId,
        jobTitle: v.jobTitle,
        isPrimary: false,
      }),
    onSuccess: ok('Company assigned.', () => setCompanyModalOpen(false)),
    onError: (err) => handleApiError(err, 'Unable to assign company.'),
  });

  const removeCompanyMutation = useMutation({
    mutationFn: async (id: string) =>
      revokeCompanyMembership(await getAccessToken(), tenantId!, membershipId, id),
    onSuccess: ok('Company assignment revoked.'),
    onError: (err) => handleApiError(err, 'Unable to revoke company assignment.'),
  });

  const addDeptMutation = useMutation({
    mutationFn: async (v: { companyId: string | null; departmentId: string }) =>
      assignDepartmentMembership(await getAccessToken(), tenantId!, membershipId, v),
    onSuccess: ok('Department assigned.', () => setDeptModalOpen(false)),
    onError: (err) => handleApiError(err, 'Unable to assign department.'),
  });

  const removeDeptMutation = useMutation({
    mutationFn: async (id: string) =>
      revokeDepartmentMembership(await getAccessToken(), tenantId!, membershipId, id),
    onSuccess: ok('Department assignment revoked.'),
    onError: (err) => handleApiError(err, 'Unable to revoke department assignment.'),
  });

  const addRoleMutation = useMutation({
    mutationFn: async (v: AssignRoleInput) =>
      assignRole(await getAccessToken(), tenantId!, membershipId, v),
    onSuccess: ok('Role assigned.', () => setRoleModalOpen(false)),
    onError: (err) => handleApiError(err, 'Unable to assign role.'),
  });

  const revokeRoleMutation = useMutation({
    mutationFn: async (p: { assignmentId: string; reason: string }) =>
      revokeRoleAssignment(
        await getAccessToken(),
        tenantId!,
        membershipId,
        p.assignmentId,
        p.reason,
      ),
    onSuccess: ok('Role assignment revoked.', () => setRevokeRoleTarget(null)),
    onError: (err) => handleApiError(err, 'Unable to revoke role assignment.'),
  });

  return {
    ...api,
    canUpdate,
    canAssignScope,
    canManageLifecycle,
    canAssignRoles,
    detailQuery,
    companies: companiesQuery.data?.items ?? [],
    departments: departmentsQuery.data?.items ?? [],
    roles: rolesQuery.data?.items ?? [],
    lifecycleAction,
    setLifecycleAction,
    companyModalOpen,
    setCompanyModalOpen,
    deptModalOpen,
    setDeptModalOpen,
    roleModalOpen,
    setRoleModalOpen,
    revokeRoleTarget,
    setRevokeRoleTarget,
    updateMetaMutation,
    lifecycleMutation,
    addCompanyMutation,
    removeCompanyMutation,
    addDeptMutation,
    removeDeptMutation,
    addRoleMutation,
    revokeRoleMutation,
  };
}
