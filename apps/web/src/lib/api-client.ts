import type {
  AuthenticatedUserContext,
  PermissionsResponse,
  PlatformOverviewResponse,
  WorkspacesResponse,
} from '@v1-docstor/contracts';
import { webEnv } from '@/config/env';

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

export async function apiFetch<T>(
  path: string,
  accessToken: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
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

  const response = await fetch(`${baseUrl}${normalizedPath}`, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  if (!response.ok) {
    let message = 'Unable to complete request.';
    let code: string | undefined;
    try {
      const payload = (await response.json()) as { message?: string; code?: string };
      if (typeof payload.message === 'string') {
        message = payload.message;
      }
      if (typeof payload.code === 'string') {
        code = payload.code;
      }
    } catch {
      // Fall back to safe generic message.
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
  payload: { invitationId?: string; displayName?: string },
) {
  return apiFetch<{
    userProfileId: string;
    tenantId: string;
    membershipId: string;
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

export function fetchPlatformOverview(accessToken: string) {
  return apiFetch<PlatformOverviewResponse>('/platform/overview', accessToken, {
    workspaceScope: 'platform',
  });
}
