'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { TenantInvitationItem } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  fetchTenantInvitations,
  resendTenantInvitation,
  revokeTenantInvitation,
} from '@/lib/tenant-api-client';

export function useTenantInvitations() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const api = useTenantApi();
  const { tenantId, userProfileId, hasPermission, getAccessToken, handleApiError } = api;

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'pending' | 'accepted' | 'expired' | 'revoked' | undefined>(
    undefined,
  );
  const [page, setPage] = useState(1);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inspected, setInspected] = useState<TenantInvitationItem | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<TenantInvitationItem | null>(null);

  const canCreate = hasPermission('membership:invite', 'invitation:manage');
  const canRevoke = hasPermission('invitation:manage', 'membership:invite');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'invitations', { page, search, status }],
    enabled: Boolean(tenantId),
    queryFn: async () =>
      fetchTenantInvitations(await getAccessToken(), tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        status,
      }),
  });

  const resendMutation = useMutation({
    mutationFn: async (invitationId: string) =>
      resendTenantInvitation(await getAccessToken(), tenantId!, invitationId),
    onSuccess: (res) => {
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Invitation resent.');
      } else {
        message.warning(res.deliveryError ?? `Resend recorded with status: ${res.deliveryStatus}`);
      }
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to resend invitation.'),
  });

  const revokeMutation = useMutation({
    mutationFn: async (p: { invitationId: string; reason: string }) =>
      revokeTenantInvitation(await getAccessToken(), tenantId!, p.invitationId, p.reason),
    onSuccess: () => {
      message.success('Invitation revoked.');
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to revoke invitation.'),
  });

  return {
    ...api,
    search,
    setSearch,
    status,
    setStatus,
    page,
    setPage,
    inviteOpen,
    setInviteOpen,
    inspected,
    setInspected,
    revokeTarget,
    setRevokeTarget,
    canCreate,
    canRevoke,
    query,
    resendMutation,
    revokeMutation,
  };
}
