import type {
  AssignCompanyMembershipInput,
  AssignDepartmentMembershipInput,
  AssignRoleInput,
  BranchListQuery,
  BranchSummaryItem,
  CompanyListQuery,
  CompanySummaryItem,
  CreateBranchInput,
  CreateCompanyInput,
  CreateDepartmentInput,
  CreateRoleInput,
  CreateTenantInvitationInput,
  DepartmentListQuery,
  DepartmentSummaryItem,
  DuplicateRoleInput,
  EmailDeliveryStatus,
  MembershipListQuery,
  PaginatedResponse,
  PermissionCatalogueItem,
  PermissionCatalogueQuery,
  RoleAssignmentItem,
  RoleDetailItem,
  RoleListQuery,
  RoleSummaryItem,
  TenantAdminOverview,
  TenantAuditEventItem,
  TenantAuditQuery,
  TenantDashboardOverview,
  TenantInvitationItem,
  TenantInvitationListQuery,
  TenantMembershipDetailItem,
  TenantMembershipSummaryItem,
  TenantOnboardingChecklist,
  TenantSettingsItem,
  UpdateBranchInput,
  UpdateCompanyInput,
  UpdateDepartmentInput,
  UpdateMembershipInput,
  UpdateRoleInput,
  UpdateTenantSettingsInput,
} from '@v1-docstor/contracts';
import { apiFetch } from '@/lib/api-client';

function buildQs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim().length > 0) {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function fetchTenantOverview(token: string, tenantId: string) {
  return apiFetch<TenantAdminOverview>('/tenant/overview', token, { tenantId });
}

export function fetchTenantSettings(token: string, tenantId: string) {
  return apiFetch<TenantSettingsItem>('/tenant/settings', token, { tenantId });
}

export function updateTenantSettings(
  token: string,
  tenantId: string,
  payload: UpdateTenantSettingsInput,
) {
  return apiFetch<TenantSettingsItem>('/tenant/settings', token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function fetchTenantOnboarding(token: string, tenantId: string) {
  return apiFetch<TenantOnboardingChecklist>('/tenant/onboarding', token, { tenantId });
}

export function fetchDashboardOverview(
  token: string,
  tenantId: string,
  companyId?: string,
  report = false,
) {
  return apiFetch<TenantDashboardOverview>(
    `/dashboard/overview${buildQs({ report: report ? 'true' : undefined, companyId: companyId && companyId !== 'all' ? companyId : undefined })}`,
    token,
    { tenantId },
  );
}

export function fetchTenantAuditEvents(
  token: string,
  tenantId: string,
  query: Partial<TenantAuditQuery> = {},
) {
  return apiFetch<PaginatedResponse<TenantAuditEventItem>>(
    `/audit/events${buildQs(query)}`,
    token,
    { tenantId },
  );
}

// Companies
export function fetchCompanies(
  token: string,
  tenantId: string,
  query: Partial<CompanyListQuery> = {},
) {
  return apiFetch<PaginatedResponse<CompanySummaryItem>>(`/companies${buildQs(query)}`, token, {
    tenantId,
  });
}

export function fetchCompany(token: string, tenantId: string, companyId: string) {
  return apiFetch<CompanySummaryItem>(`/companies/${companyId}`, token, { tenantId });
}

export function createCompany(token: string, tenantId: string, payload: CreateCompanyInput) {
  return apiFetch<CompanySummaryItem>('/companies', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function updateCompany(
  token: string,
  tenantId: string,
  companyId: string,
  payload: UpdateCompanyInput,
) {
  return apiFetch<CompanySummaryItem>(`/companies/${companyId}`, token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function transitionCompanyStatus(
  token: string,
  tenantId: string,
  companyId: string,
  action: 'suspend' | 'reactivate' | 'archive',
  reason: string,
) {
  return apiFetch<CompanySummaryItem>(`/companies/${companyId}/${action}`, token, {
    tenantId,
    method: 'POST',
    body: { reason },
  });
}

// Departments
export function fetchDepartments(
  token: string,
  tenantId: string,
  query: Partial<DepartmentListQuery> = {},
) {
  return apiFetch<PaginatedResponse<DepartmentSummaryItem>>(
    `/departments${buildQs(query)}`,
    token,
    { tenantId },
  );
}

export function createDepartment(token: string, tenantId: string, payload: CreateDepartmentInput) {
  return apiFetch<DepartmentSummaryItem>('/departments', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function updateDepartment(
  token: string,
  tenantId: string,
  departmentId: string,
  payload: UpdateDepartmentInput,
) {
  return apiFetch<DepartmentSummaryItem>(`/departments/${departmentId}`, token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function transitionDepartmentStatus(
  token: string,
  tenantId: string,
  departmentId: string,
  action: 'suspend' | 'reactivate' | 'archive',
  reason: string,
) {
  return apiFetch<DepartmentSummaryItem>(`/departments/${departmentId}/${action}`, token, {
    tenantId,
    method: 'POST',
    body: { reason },
  });
}

// Branches
export function fetchBranches(
  token: string,
  tenantId: string,
  query: Partial<BranchListQuery> = {},
) {
  return apiFetch<PaginatedResponse<BranchSummaryItem>>(`/branches${buildQs(query)}`, token, {
    tenantId,
  });
}

export function createBranch(token: string, tenantId: string, payload: CreateBranchInput) {
  return apiFetch<BranchSummaryItem>('/branches', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function updateBranch(
  token: string,
  tenantId: string,
  branchId: string,
  payload: UpdateBranchInput,
) {
  return apiFetch<BranchSummaryItem>(`/branches/${branchId}`, token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function transitionBranchStatus(
  token: string,
  tenantId: string,
  branchId: string,
  action: 'suspend' | 'reactivate' | 'archive',
  reason: string,
) {
  return apiFetch<BranchSummaryItem>(`/branches/${branchId}/${action}`, token, {
    tenantId,
    method: 'POST',
    body: { reason },
  });
}

// Memberships
export function fetchMemberships(
  token: string,
  tenantId: string,
  query: Partial<MembershipListQuery> = {},
) {
  return apiFetch<PaginatedResponse<TenantMembershipSummaryItem>>(
    `/memberships${buildQs(query)}`,
    token,
    { tenantId },
  );
}

export function fetchMembershipDetail(token: string, tenantId: string, membershipId: string) {
  return apiFetch<TenantMembershipDetailItem>(`/memberships/${membershipId}`, token, { tenantId });
}

export function updateMembership(
  token: string,
  tenantId: string,
  membershipId: string,
  payload: UpdateMembershipInput,
) {
  return apiFetch<{ id: string; status: string }>(`/memberships/${membershipId}`, token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function transitionMembershipStatus(
  token: string,
  tenantId: string,
  membershipId: string,
  action: 'suspend' | 'reactivate' | 'revoke',
  reason: string,
) {
  return apiFetch<{ id: string; status: string }>(`/memberships/${membershipId}/${action}`, token, {
    tenantId,
    method: 'POST',
    body: { reason },
  });
}

export function assignCompanyMembership(
  token: string,
  tenantId: string,
  membershipId: string,
  payload: AssignCompanyMembershipInput,
) {
  return apiFetch<{ id: string; companyId: string; status: string }>(
    `/memberships/${membershipId}/companies`,
    token,
    { tenantId, method: 'POST', body: payload },
  );
}

export function revokeCompanyMembership(
  token: string,
  tenantId: string,
  membershipId: string,
  companyMembershipId: string,
) {
  return apiFetch<{ id: string; status: string }>(
    `/memberships/${membershipId}/companies/${companyMembershipId}`,
    token,
    { tenantId, method: 'DELETE' },
  );
}

export function assignDepartmentMembership(
  token: string,
  tenantId: string,
  membershipId: string,
  payload: AssignDepartmentMembershipInput,
) {
  return apiFetch<{ id: string; departmentId: string; status: string }>(
    `/memberships/${membershipId}/departments`,
    token,
    { tenantId, method: 'POST', body: payload },
  );
}

export function revokeDepartmentMembership(
  token: string,
  tenantId: string,
  membershipId: string,
  departmentMembershipId: string,
) {
  return apiFetch<{ id: string; status: string }>(
    `/memberships/${membershipId}/departments/${departmentMembershipId}`,
    token,
    { tenantId, method: 'DELETE' },
  );
}

// Permissions & Roles
export function fetchPermissionsCatalogue(
  token: string,
  tenantId: string,
  query: PermissionCatalogueQuery = {},
) {
  return apiFetch<PermissionCatalogueItem[]>('/permissions' + buildQs(query), token, { tenantId });
}

export function fetchRoles(token: string, tenantId: string, query: Partial<RoleListQuery> = {}) {
  return apiFetch<PaginatedResponse<RoleSummaryItem>>(`/roles${buildQs(query)}`, token, {
    tenantId,
  });
}

export function fetchRoleDetail(token: string, tenantId: string, roleId: string) {
  return apiFetch<RoleDetailItem>(`/roles/${roleId}`, token, { tenantId });
}

export function createRole(token: string, tenantId: string, payload: CreateRoleInput) {
  return apiFetch<RoleDetailItem>('/roles', token, { tenantId, method: 'POST', body: payload });
}

export function updateRole(
  token: string,
  tenantId: string,
  roleId: string,
  payload: UpdateRoleInput,
) {
  return apiFetch<RoleDetailItem>(`/roles/${roleId}`, token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function duplicateRole(
  token: string,
  tenantId: string,
  roleId: string,
  payload: DuplicateRoleInput,
) {
  return apiFetch<RoleDetailItem>(`/roles/${roleId}/duplicate`, token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function archiveRole(token: string, tenantId: string, roleId: string, reason: string) {
  return apiFetch<{ id: string; status: string }>(`/roles/${roleId}/archive`, token, {
    tenantId,
    method: 'POST',
    body: { reason },
  });
}

export function fetchMembershipRoleAssignments(
  token: string,
  tenantId: string,
  membershipId: string,
) {
  return apiFetch<RoleAssignmentItem[]>(`/memberships/${membershipId}/role-assignments`, token, {
    tenantId,
  });
}

export function assignRole(
  token: string,
  tenantId: string,
  membershipId: string,
  payload: AssignRoleInput,
) {
  return apiFetch<{ id: string; status: string }>(
    `/memberships/${membershipId}/role-assignments`,
    token,
    { tenantId, method: 'POST', body: payload },
  );
}

export function revokeRoleAssignment(
  token: string,
  tenantId: string,
  membershipId: string,
  assignmentId: string,
  reason: string,
) {
  return apiFetch<{ id: string; status: string }>(
    `/memberships/${membershipId}/role-assignments/${assignmentId}${buildQs({ reason })}`,
    token,
    { tenantId, method: 'DELETE' },
  );
}

// Invitations
export function fetchTenantInvitations(
  token: string,
  tenantId: string,
  query: Partial<TenantInvitationListQuery> = {},
) {
  return apiFetch<PaginatedResponse<TenantInvitationItem>>(`/invitations${buildQs(query)}`, token, {
    tenantId,
  });
}

export function createTenantInvitation(
  token: string,
  tenantId: string,
  payload: CreateTenantInvitationInput,
) {
  return apiFetch<{
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
    expiresAt: string;
  }>('/invitations', token, { tenantId, method: 'POST', body: payload });
}

export function resendTenantInvitation(token: string, tenantId: string, invitationId: string) {
  return apiFetch<{
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }>(`/invitations/${invitationId}/resend`, token, { tenantId, method: 'POST', body: {} });
}

export function revokeTenantInvitation(
  token: string,
  tenantId: string,
  invitationId: string,
  reason: string,
) {
  return apiFetch<{ id: string; status: 'revoked' }>(`/invitations/${invitationId}/revoke`, token, {
    tenantId,
    method: 'POST',
    body: { reason },
  });
}
