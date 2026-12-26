import type {
  AdminListQuery,
  AuthenticatedUserContext,
  CreateTenantInput,
  EmailDeliveryStatus,
  InvitationListQuery,
  InvitePlatformAdminInput,
  InviteTenantAdminInput,
  LivePlatformOverview,
  PaginatedResponse,
  PermissionsResponse,
  PlatformAdminItem,
  PlatformAuditEventItem,
  PlatformAuditQuery,
  PlatformInvitationItem,
  PlatformSettingsState,
  TenantDetailItem,
  TenantListQuery,
  TenantSummaryItem,
  UpdatePlatformSettingsInput,
  UpdateTenantInput,
  WorkspacesResponse,
} from '@v1-docstor/contracts';
import { fetchWithStepUp } from './step-up';
import { webEnv } from '@/config/env';
import { isSessionExpiryError, notifySessionExpired } from '@/lib/session-expiry';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

export function authenticatedFetch(url: string, token: string, init: RequestInit) {
  return fetchWithStepUp(
    url,
    token,
    init,
    (message) => new ApiRequestError(message, 403, 'STEP_UP_INTERRUPTED'),
  );
}

export async function apiFetch<T>(
  path: string,
  accessToken: string,
  options?: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    tenantId?: string | null;
    workspaceScope?: 'platform' | 'tenant';
  },
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };

  if (options?.tenantId) {
    headers['X-Tenant-Id'] = options.tenantId;
  }
  if (options?.workspaceScope) {
    headers['X-Workspace-Scope'] = options.workspaceScope;
  }

  const baseUrl = webEnv.NEXT_PUBLIC_API_URL.replace(/\/$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const response = await authenticatedFetch(`${baseUrl}${normalizedPath}`, accessToken, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  if (!response.ok) {
    let message = 'Unable to complete request.';
    let code: string | undefined;
    try {
      const payload = (await response.json()) as {
        message?: string | string[];
        code?: string;
      };
      if (typeof payload.message === 'string') {
        message = payload.message;
      } else if (Array.isArray(payload.message) && payload.message.length > 0) {
        message = payload.message.join(', ');
      }
      if (typeof payload.code === 'string') {
        code = payload.code;
      }
    } catch {
      // Fall back to safe generic message.
    }
    if (normalizedPath !== '/auth/logout-audit' && isSessionExpiryError(response.status, code)) {
      notifySessionExpired({
        reason: code === 'SESSION_IDLE_EXPIRED' ? 'session_idle' : 'session_expired',
        message,
      });
    }
    throw new ApiRequestError(message, response.status, code);
  }

  return (await response.json()) as T;
}

export function fetchCurrentUserContext(accessToken: string, tenantId?: string | null) {
  const query = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
  return apiFetch<AuthenticatedUserContext>(`/me${query}`, accessToken);
}

export function fetchWorkspaces(accessToken: string) {
  return apiFetch<WorkspacesResponse>('/me/workspaces', accessToken);
}

export function fetchEffectivePermissions(accessToken: string, tenantId: string) {
  return apiFetch<PermissionsResponse>(
    `/me/permissions?tenantId=${encodeURIComponent(tenantId)}`,
    accessToken,
  );
}

export function activateProfileRequest(
  accessToken: string,
  payload: { displayName?: string; firstName?: string; lastName?: string },
) {
  return apiFetch<{ id: string; status: string; displayName: string }>(
    '/auth/activate',
    accessToken,
    { method: 'POST', body: payload },
  );
}

export function acceptInvitationRequest(
  accessToken: string,
  payload: {
    invitationId?: string;
    scope?: 'auto' | 'tenant' | 'platform';
    displayName?: string;
  },
) {
  return apiFetch<{
    scope?: 'platform' | 'tenant';
    userProfileId: string;
    tenantId?: string;
    membershipId?: string;
    assignmentId?: string;
    invitationId: string;
  }>('/auth/accept-invitation', accessToken, { method: 'POST', body: payload });
}

export function selectWorkspaceRequest(
  accessToken: string,
  payload: { workspaceType: 'platform' | 'tenant'; tenantId?: string },
) {
  return apiFetch<{ workspaceType: 'platform' | 'tenant'; tenantId: string | null }>(
    '/auth/workspace',
    accessToken,
    { method: 'POST', body: payload },
  );
}

export function recordLogoutAuditRequest(accessToken: string) {
  return apiFetch<{ status: 'recorded' }>('/auth/logout-audit', accessToken, {
    method: 'POST',
    body: {},
  });
}

export async function requestPasswordRecovery(payload: {
  email: string;
}): Promise<{ status: 'accepted' }> {
  const baseUrl = webEnv.NEXT_PUBLIC_API_URL.replace(/\/$/, '');
  const response = await fetch(`${baseUrl}/auth/forgot-password`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
  });

  if (!response.ok) {
    let message = 'Unable to process your request right now. Please try again shortly.';
    let code: string | undefined;
    try {
      const errorPayload = (await response.json()) as {
        message?: string | string[];
        code?: string;
      };
      if (typeof errorPayload.message === 'string') {
        message = errorPayload.message;
      } else if (Array.isArray(errorPayload.message) && errorPayload.message.length > 0) {
        message = errorPayload.message.join(', ');
      }
      if (typeof errorPayload.code === 'string') {
        code = errorPayload.code;
      }
    } catch {
      // Fall back to safe generic message.
    }
    throw new ApiRequestError(message, response.status, code);
  }

  return (await response.json()) as { status: 'accepted' };
}

function buildQueryString(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim().length > 0) {
      sp.set(key, String(value));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function fetchPlatformOverview(accessToken: string) {
  return apiFetch<LivePlatformOverview>('/platform/overview', accessToken, {
    workspaceScope: 'platform',
  });
}

export function fetchPlatformTenants(accessToken: string, query: Partial<TenantListQuery> = {}) {
  const qs = buildQueryString(query);
  return apiFetch<PaginatedResponse<TenantSummaryItem>>(`/platform/tenants${qs}`, accessToken, {
    workspaceScope: 'platform',
  });
}

export function fetchPlatformTenant(accessToken: string, tenantId: string) {
  return apiFetch<TenantDetailItem>(`/platform/tenants/${tenantId}`, accessToken, {
    workspaceScope: 'platform',
  });
}

export function createPlatformTenantRequest(accessToken: string, payload: CreateTenantInput) {
  return apiFetch<{
    tenant: TenantDetailItem;
    initialInvitation: {
      invitationId: string;
      deliveryStatus: EmailDeliveryStatus;
      deliveryError: string | null;
    } | null;
  }>('/platform/tenants', accessToken, {
    method: 'POST',
    body: payload,
    workspaceScope: 'platform',
  });
}

export function updatePlatformTenantRequest(
  accessToken: string,
  tenantId: string,
  payload: UpdateTenantInput,
) {
  return apiFetch<TenantDetailItem>(`/platform/tenants/${tenantId}`, accessToken, {
    method: 'PATCH',
    body: payload,
    workspaceScope: 'platform',
  });
}

export function transitionPlatformTenantStatusRequest(
  accessToken: string,
  tenantId: string,
  action: 'suspend' | 'reactivate' | 'archive',
  reason: string,
) {
  return apiFetch<{ tenantId: string; status: string }>(
    `/platform/tenants/${tenantId}/${action}`,
    accessToken,
    {
      method: 'POST',
      body: { reason },
      workspaceScope: 'platform',
    },
  );
}

export function inviteTenantAdminRequest(
  accessToken: string,
  tenantId: string,
  payload: InviteTenantAdminInput,
) {
  return apiFetch<{
    invitationId: string;
    tenantId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }>(`/platform/tenants/${tenantId}/invitations/tenant-admin`, accessToken, {
    method: 'POST',
    body: payload,
    workspaceScope: 'platform',
  });
}

export function fetchPlatformAdministrators(
  accessToken: string,
  query: Partial<AdminListQuery> = {},
) {
  const qs = buildQueryString(query);
  return apiFetch<PaginatedResponse<PlatformAdminItem>>(
    `/platform/administrators${qs}`,
    accessToken,
    { workspaceScope: 'platform' },
  );
}

export function invitePlatformAdminRequest(accessToken: string, payload: InvitePlatformAdminInput) {
  return apiFetch<{
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }>('/platform/administrators/invite', accessToken, {
    method: 'POST',
    body: payload,
    workspaceScope: 'platform',
  });
}

export function transitionPlatformAdminRequest(
  accessToken: string,
  assignmentId: string,
  action: 'suspend' | 'reactivate' | 'revoke',
  reason: string,
) {
  return apiFetch<{ assignmentId: string; status: string }>(
    `/platform/administrators/${assignmentId}/${action}`,
    accessToken,
    {
      method: 'POST',
      body: { reason },
      workspaceScope: 'platform',
    },
  );
}

export function fetchPlatformInvitations(
  accessToken: string,
  query: Partial<InvitationListQuery> = {},
) {
  const qs = buildQueryString(query);
  return apiFetch<PaginatedResponse<PlatformInvitationItem>>(
    `/platform/invitations${qs}`,
    accessToken,
    { workspaceScope: 'platform' },
  );
}

export function resendPlatformInvitationRequest(accessToken: string, invitationId: string) {
  return apiFetch<{
    invitationId: string;
    scope: 'platform' | 'tenant';
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
  }>(`/platform/invitations/${invitationId}/resend`, accessToken, {
    method: 'POST',
    body: {},
    workspaceScope: 'platform',
  });
}

export function revokePlatformInvitationRequest(
  accessToken: string,
  invitationId: string,
  reason: string,
) {
  return apiFetch<{ invitationId: string; scope: string; status: 'revoked' }>(
    `/platform/invitations/${invitationId}/revoke`,
    accessToken,
    {
      method: 'POST',
      body: { reason },
      workspaceScope: 'platform',
    },
  );
}

export function fetchPlatformAuditEvents(
  accessToken: string,
  query: Partial<PlatformAuditQuery> = {},
) {
  const qs = buildQueryString(query);
  return apiFetch<PaginatedResponse<PlatformAuditEventItem>>(
    `/platform/audit-events${qs}`,
    accessToken,
    { workspaceScope: 'platform' },
  );
}

export function fetchPlatformSettings(accessToken: string) {
  return apiFetch<PlatformSettingsState>('/platform/settings', accessToken, {
    workspaceScope: 'platform',
  });
}

export function updatePlatformSettingsRequest(
  accessToken: string,
  payload: UpdatePlatformSettingsInput,
) {
  return apiFetch<PlatformSettingsState>('/platform/settings', accessToken, {
    method: 'PATCH',
    body: payload,
    workspaceScope: 'platform',
  });
}
