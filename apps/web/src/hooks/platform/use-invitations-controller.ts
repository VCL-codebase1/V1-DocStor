'use client';

import { useState } from 'react';
import { App } from 'antd';
import type { INVITATION_STATUSES } from '@v1-docstor/contracts';
import { usePlatformInvitations, usePlatformMutations } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';

export function useInvitationsController() {
  const { message } = App.useApp();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'platform' | 'tenant' | undefined>(undefined);
  const [status, setStatus] = useState<(typeof INVITATION_STATUSES)[number] | undefined>(undefined);
  const [revokeId, setRevokeId] = useState<string | null>(null);

  const query = usePlatformInvitations({
    page,
    pageSize,
    search: search.trim() || undefined,
    scope,
    status,
  });
  const { resendInvitation, revokeInvitation } = usePlatformMutations();

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleScopeChange = (value: 'platform' | 'tenant' | undefined) => {
    setScope(value);
    setPage(1);
  };

  const handleStatusChange = (value: (typeof INVITATION_STATUSES)[number] | undefined) => {
    setStatus(value);
    setPage(1);
  };

  const handleResend = async (invitationId: string) => {
    try {
      const res = await resendInvitation.mutateAsync(invitationId);
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Invitation resent via Docstor Security email.');
      } else {
        message.warning(`Delivery status: ${res.deliveryStatus}. ${res.deliveryError ?? ''}`);
      }
    } catch (err) {
      message.error(err instanceof ApiRequestError ? err.message : 'Unable to resend invitation.');
    }
  };

  const handleConfirmRevoke = async (reason: string) => {
    if (!revokeId) return;
    try {
      await revokeInvitation.mutateAsync({ invitationId: revokeId, reason });
      setRevokeId(null);
      message.success('Invitation revoked.');
    } catch (err) {
      message.error(err instanceof ApiRequestError ? err.message : 'Unable to revoke.');
    }
  };

  return {
    page,
    pageSize,
    setPage,
    setPageSize,
    search,
    handleSearchChange,
    scope,
    handleScopeChange,
    status,
    handleStatusChange,
    revokeId,
    setRevokeId,
    items: query.data?.items ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
    resending: resendInvitation.isPending,
    revoking: revokeInvitation.isPending,
    handleResend,
    handleConfirmRevoke,
  };
}
