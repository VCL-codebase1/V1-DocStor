'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { AuthenticatedUserContext } from '@v1-docstor/contracts';
import {
  ApiRequestError,
  fetchCurrentUserContext,
  recordLogoutAuditRequest,
} from '@/lib/api-client';
import { unregisterPushSubscription } from '@/lib/notifications-api-client';
import { isSessionExpiryError, notifySessionExpired } from '@/lib/session-expiry';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { unsubscribeBrowserPush } from '@/lib/web-push-client';

export function useAuthSession() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { modal } = App.useApp();

  const query = useQuery<AuthenticatedUserContext | null>({
    queryKey: ['auth-session-context'],
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        return null;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        return null;
      }

      try {
        return await fetchCurrentUserContext(session.access_token);
      } catch (err) {
        if (err instanceof ApiRequestError && isSessionExpiryError(err.status, err.code)) {
          notifySessionExpired({
            reason: err.code === 'SESSION_IDLE_EXPIRED' ? 'session_idle' : 'session_expired',
            message: err.message,
          });
        }
        return null;
      }
    },
  });

  const performSignOut = useCallback(async () => {
    const endpoint = await unsubscribeBrowserPush().catch(() => undefined);
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) {
        const activeTenantId = query.data?.activeWorkspace?.tenantId;
        if (activeTenantId) {
          await unregisterPushSubscription(session.access_token, activeTenantId, endpoint).catch(
            () => undefined,
          );
        }
        await recordLogoutAuditRequest(session.access_token).catch(() => undefined);
      }
      await supabase.auth.signOut();
    }
    queryClient.clear();
    router.replace('/login');
    router.refresh();
  }, [query.data?.activeWorkspace?.tenantId, queryClient, router]);

  const signOut = useCallback(() => {
    modal.confirm({
      title: 'Sign out',
      content: 'Are you sure you want to sign out?',
      okText: 'Yes',
      cancelText: 'No',
      okButtonProps: { danger: true },
      centered: true,
      mask: { closable: false },
      keyboard: false,
      onOk: performSignOut,
    });
  }, [modal, performSignOut]);

  return {
    userContext: query.data ?? null,
    loading: query.isLoading,
    signOut,
  };
}
