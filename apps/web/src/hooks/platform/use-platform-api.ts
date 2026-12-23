'use client';
import { liveRefresh } from '@/lib/query-refresh';

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminListQuery,
  CreateTenantInput,
  InvitationListQuery,
  InvitePlatformAdminInput,
  InviteTenantAdminInput,
  PlatformAuditQuery,
  TenantListQuery,
  UpdatePlatformSettingsInput,
  UpdateTenantInput,
} from '@v1-docstor/contracts';
import {
  ApiRequestError,
  createPlatformTenantRequest,
  fetchCurrentUserContext,
  fetchPlatformAdministrators,
  fetchPlatformAuditEvents,
  fetchPlatformInvitations,
  fetchPlatformOverview,
  fetchPlatformSettings,
  fetchPlatformTenant,
  fetchPlatformTenants,
  invitePlatformAdminRequest,
  inviteTenantAdminRequest,
  resendPlatformInvitationRequest,
  revokePlatformInvitationRequest,
  transitionPlatformAdminRequest,
  transitionPlatformTenantStatusRequest,
  updatePlatformSettingsRequest,
  updatePlatformTenantRequest,
} from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export const platformQueryKeys = {
  all: ['platform'] as const,
  me: ['platform', 'me'] as const,
  overview: ['platform', 'overview'] as const,
  tenants: (q: Partial<TenantListQuery>) => ['platform', 'tenants', q] as const,
  tenant: (id: string) => ['platform', 'tenant', id] as const,
  administrators: (q: Partial<AdminListQuery>) => ['platform', 'administrators', q] as const,
  invitations: (q: Partial<InvitationListQuery>) => ['platform', 'invitations', q] as const,
  audit: (q: Partial<PlatformAuditQuery>) => ['platform', 'audit', q] as const,
  settings: ['platform', 'settings'] as const,
};

export async function requireBrowserAccessToken(): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    throw new ApiRequestError('Authentication client unavailable.', 503, 'AUTH_UNAVAILABLE');
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new ApiRequestError('Your session has expired. Sign in again.', 401, 'SESSION_EXPIRED');
  }
  return session.access_token;
}

export function usePlatformSessionContext() {
  return useQuery({
    queryKey: platformQueryKeys.me,
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchCurrentUserContext(token);
    },
    retry: false,
  });
}

export function useLivePlatformOverview(enabled = true) {
  return useQuery({
    queryKey: platformQueryKeys.overview,
    ...liveRefresh,
    enabled,
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformOverview(token);
    },
    retry: false,
  });
}

export function usePlatformTenants(query: Partial<TenantListQuery>) {
  return useQuery({
    queryKey: platformQueryKeys.tenants(query),
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformTenants(token, query);
    },
  });
}

export function usePlatformTenant(tenantId: string) {
  return useQuery({
    queryKey: platformQueryKeys.tenant(tenantId),
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformTenant(token, tenantId);
    },
  });
}

export function usePlatformAdministrators(query: Partial<AdminListQuery>) {
  return useQuery({
    queryKey: platformQueryKeys.administrators(query),
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformAdministrators(token, query);
    },
  });
}

export function usePlatformInvitations(query: Partial<InvitationListQuery>) {
  return useQuery({
    queryKey: platformQueryKeys.invitations(query),
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformInvitations(token, query);
    },
  });
}

export function usePlatformAuditEvents(query: Partial<PlatformAuditQuery>) {
  return useQuery({
    queryKey: platformQueryKeys.audit(query),
    ...liveRefresh,
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformAuditEvents(token, query);
    },
  });
}

export function usePlatformSettings() {
  return useQuery({
    queryKey: platformQueryKeys.settings,
    queryFn: async () => {
      const token = await requireBrowserAccessToken();
      return fetchPlatformSettings(token);
    },
  });
}

export function usePlatformMutations() {
  const queryClient = useQueryClient();

  const invalidatePlatform = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: platformQueryKeys.all });
  }, [queryClient]);

  const createTenant = useMutation({
    mutationFn: async (payload: CreateTenantInput) => {
      const token = await requireBrowserAccessToken();
      return createPlatformTenantRequest(token, payload);
    },
    onSuccess: invalidatePlatform,
  });

  const updateTenant = useMutation({
    mutationFn: async ({ tenantId, payload }: { tenantId: string; payload: UpdateTenantInput }) => {
      const token = await requireBrowserAccessToken();
      return updatePlatformTenantRequest(token, tenantId, payload);
    },
    onSuccess: invalidatePlatform,
  });

  const transitionTenantStatus = useMutation({
    mutationFn: async ({
      tenantId,
      action,
      reason,
    }: {
      tenantId: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await requireBrowserAccessToken();
      return transitionPlatformTenantStatusRequest(token, tenantId, action, reason);
    },
    onSuccess: invalidatePlatform,
  });

  const inviteTenantAdmin = useMutation({
    mutationFn: async ({
      tenantId,
      payload,
    }: {
      tenantId: string;
      payload: InviteTenantAdminInput;
    }) => {
      const token = await requireBrowserAccessToken();
      return inviteTenantAdminRequest(token, tenantId, payload);
    },
    onSuccess: invalidatePlatform,
  });

  const invitePlatformAdmin = useMutation({
    mutationFn: async (payload: InvitePlatformAdminInput) => {
      const token = await requireBrowserAccessToken();
      return invitePlatformAdminRequest(token, payload);
    },
    onSuccess: invalidatePlatform,
  });

  const transitionAdmin = useMutation({
    mutationFn: async ({
      assignmentId,
      action,
      reason,
    }: {
      assignmentId: string;
      action: 'suspend' | 'reactivate' | 'revoke';
      reason: string;
    }) => {
      const token = await requireBrowserAccessToken();
      return transitionPlatformAdminRequest(token, assignmentId, action, reason);
    },
    onSuccess: invalidatePlatform,
  });

  const resendInvitation = useMutation({
    mutationFn: async (invitationId: string) => {
      const token = await requireBrowserAccessToken();
      return resendPlatformInvitationRequest(token, invitationId);
    },
    onSuccess: invalidatePlatform,
  });

  const revokeInvitation = useMutation({
    mutationFn: async ({ invitationId, reason }: { invitationId: string; reason: string }) => {
      const token = await requireBrowserAccessToken();
      return revokePlatformInvitationRequest(token, invitationId, reason);
    },
    onSuccess: invalidatePlatform,
  });

  const updateSettings = useMutation({
    mutationFn: async (payload: UpdatePlatformSettingsInput) => {
      const token = await requireBrowserAccessToken();
      return updatePlatformSettingsRequest(token, payload);
    },
    onSuccess: invalidatePlatform,
  });

  return {
    createTenant,
    updateTenant,
    transitionTenantStatus,
    inviteTenantAdmin,
    invitePlatformAdmin,
    transitionAdmin,
    resendInvitation,
    revokeInvitation,
    updateSettings,
  };
}
