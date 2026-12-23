'use client';
import { departmentOwner } from '@/lib/department-options';

import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  CreateTenantInvitationInput,
  EmailDeliveryStatus,
  RoleScopeType,
  TenantMembershipType,
} from '@v1-docstor/contracts';
import { useCompaniesLite } from '@/hooks/tenant/use-companies';
import { useDepartmentsLite } from '@/hooks/tenant/use-departments';
import { useRolesLite } from '@/hooks/tenant/use-roles';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { createTenantInvitation } from '@/lib/tenant-api-client';

export interface CompanyDraft {
  key: string;
  companyId?: string;
  departmentId?: string;
  jobTitle?: string;
  isPrimary: boolean;
}

export interface RoleDraft {
  key: string;
  roleId?: string;
  scopeType: RoleScopeType;
  companyId?: string;
  departmentId?: string;
}

export interface InvitationOutcome {
  invitationId: string;
  deliveryStatus: EmailDeliveryStatus;
  deliveryError: string | null;
  expiresAt: string;
}

export function useEmployeeInvitationWizard(
  open: boolean,
  onClose: () => void,
  onSuccess?: () => void,
) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, getAccessToken, handleApiError } = api;

  const [step, setStep] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [membershipType, setMembershipType] = useState<TenantMembershipType>('employee');
  const [inviteMessage, setInviteMessage] = useState('');
  const [groupDepartmentIds, setGroupDepartmentIds] = useState<string[]>([]);
  const [companyDrafts, setCompanyDrafts] = useState<CompanyDraft[]>([]);
  const [roleDrafts, setRoleDrafts] = useState<RoleDraft[]>([
    { key: 'role-0', scopeType: 'tenant' },
  ]);
  const [outcome, setOutcome] = useState<InvitationOutcome | null>(null);

  const companiesQuery = useCompaniesLite(open);
  const departmentsQuery = useDepartmentsLite(open);
  const rolesQuery = useRolesLite(open);

  const companies = useMemo(() => companiesQuery.data?.items ?? [], [companiesQuery.data]);
  const departments = useMemo(() => departmentsQuery.data?.items ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data?.items ?? [], [rolesQuery.data]);

  const companyMap = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  const handleClose = () => {
    setStep(0);
    setConfirmed(false);
    setDisplayName('');
    setEmail('');
    setMembershipType('employee');
    setInviteMessage('');
    setCompanyDrafts([]);
    setGroupDepartmentIds([]);
    setRoleDrafts([{ key: 'role-0', scopeType: 'tenant' }]);
    setOutcome(null);
    onClose();
  };

  const inviteMutation = useMutation({
    mutationFn: async (payload: CreateTenantInvitationInput) =>
      createTenantInvitation(await getAccessToken(), tenantId!, payload),
    onSuccess: (res) => {
      setOutcome(res);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      onSuccess?.();
    },
    onError: (err) => handleApiError(err, 'Unable to create invitation.'),
  });

  const validateDraftStep = (currentIndex: number): boolean => {
    if (currentIndex === 1) {
      if (companyDrafts.some((d) => !d.companyId)) {
        message.warning('Select a company for each organisational assignment row or remove it.');
        return false;
      }
      return true;
    }
    if (currentIndex === 2) {
      if (roleDrafts.length === 0) {
        message.warning('Assign at least one role to the invited user.');
        return false;
      }
      for (const r of roleDrafts) {
        if (!r.roleId) {
          message.warning('Select a role for every role assignment row.');
          return false;
        }
        if (r.scopeType === 'company' && !r.companyId) {
          message.warning('Select a company for every company-scoped role.');
          return false;
        }
        if (r.scopeType === 'department' && (!r.companyId || !r.departmentId)) {
          message.warning('Choose an organisation and department for department-scoped roles.');
          return false;
        }
      }
    }
    return true;
  };

  const submitInvitation = async () => {
    const payload: CreateTenantInvitationInput = {
      email,
      displayName,
      membershipType,
      message: inviteMessage || undefined,
      groupDepartmentIds,
      companyAssignments: companyDrafts
        .filter((d): d is CompanyDraft & { companyId: string } => Boolean(d.companyId))
        .map((d, idx) => ({
          companyId: d.companyId,
          departmentId: d.departmentId ?? null,
          jobTitle: d.jobTitle?.trim() || undefined,
          isPrimary: d.isPrimary || idx === 0,
        })),
      roleAssignments: roleDrafts
        .filter((r): r is RoleDraft & { roleId: string } => Boolean(r.roleId))
        .map((r) => ({
          roleId: r.roleId,
          scopeType: r.scopeType,
          companyId: r.scopeType === 'tenant' ? null : (departmentOwner(r.companyId) ?? null),
          departmentId: r.scopeType === 'department' ? (r.departmentId ?? null) : null,
        })),
    };
    try {
      await inviteMutation.mutateAsync(payload);
    } catch {
      // Handled by inviteMutation.onError via handleApiError.
    }
  };

  const companySummary =
    companyDrafts.length === 0
      ? ''
      : companyDrafts
          .map((d) => {
            const cName = d.companyId
              ? (companyMap.get(d.companyId)?.displayName ?? 'Company')
              : '—';
            const dName = d.departmentId ? deptMap.get(d.departmentId)?.name : null;
            return dName ? `${cName} / ${dName}` : cName;
          })
          .join(', ');

  const orgSummary =
    [
      ...groupDepartmentIds.map((id) => 'Group / ' + (deptMap.get(id)?.name ?? 'Department')),
      companySummary,
    ]
      .filter(Boolean)
      .join(', ') || 'No organisational placement';
  const roleSummary = roleDrafts
    .map((r) => {
      const roleName = r.roleId ? (roleMap.get(r.roleId)?.name ?? 'Role') : '—';
      const target =
        r.scopeType === 'tenant'
          ? 'tenant'
          : r.scopeType === 'company'
            ? `company: ${r.companyId ? (companyMap.get(r.companyId)?.displayName ?? '') : ''}`
            : `department: ${r.departmentId ? (deptMap.get(r.departmentId)?.name ?? '') : ''}`;
      return `${roleName} (${target})`;
    })
    .join(', ');

  return {
    ...api,
    step,
    setStep,
    confirmed,
    setConfirmed,
    displayName,
    setDisplayName,
    email,
    setEmail,
    membershipType,
    setMembershipType,
    inviteMessage,
    setInviteMessage,
    groupDepartmentIds,
    setGroupDepartmentIds,
    companyDrafts,
    setCompanyDrafts,
    roleDrafts,
    setRoleDrafts,
    outcome,
    companies,
    departments,
    roles,
    roleMap,
    orgSummary,
    roleSummary,
    inviteMutation,
    handleClose,
    validateDraftStep,
    submitInvitation,
  };
}
