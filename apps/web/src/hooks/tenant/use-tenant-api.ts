'use client';

import { useCallback, useMemo, useState } from 'react';
import { App } from 'antd';
import { useWorkspaceScope } from '@/hooks/use-sidebar-state';
import { useAuthSession } from '@/hooks/use-auth-session';
import { ApiRequestError } from '@/lib/api-client';
import { notifySessionExpired } from '@/lib/session-expiry';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export function useTenantApi() {
  const { selectedCompanyId } = useWorkspaceScope();
  const { userContext } = useAuthSession();
  const { message } = App.useApp();
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const tenantId =
    userContext?.activeWorkspace?.workspaceType === 'tenant'
      ? userContext.activeWorkspace.tenantId
      : null;

  const userProfileId = userContext?.userProfileId ?? '';
  const permissions = useMemo(
    () => userContext?.effectivePermissions ?? [],
    [userContext?.effectivePermissions],
  );

  const hasPermission = useCallback(
    (...requiredAny: string[]) => requiredAny.some((code) => permissions.includes(code)),
    [permissions],
  );

  const getAccessToken = useCallback(async (): Promise<string> => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      throw new ApiRequestError('Authentication service is not configured.', 503);
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.access_token) {
      notifySessionExpired({ reason: 'session_expired' });
      throw new ApiRequestError('Your session has expired. Please sign in again.', 401);
    }
    return session.access_token;
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallback = 'Operation could not be completed.') => {
      if (err instanceof ApiRequestError) {
        if (err.code === 'STEP_UP_MFA_REQUIRED') {
          setStepUpOpen(true);
          return;
        }
        message.error(err.message || fallback);
        return;
      }
      message.error(fallback);
    },
    [message],
  );

  return {
    companyId: selectedCompanyId === 'all' ? undefined : selectedCompanyId,
    workspaceRoles: userContext?.activeWorkspace?.roles ?? [],
    contextKey: [userContext?.activeWorkspace, permissions, selectedCompanyId],
    tenantId,
    userProfileId,
    permissions,
    hasPermission,
    getAccessToken,
    handleApiError,
    stepUpOpen,
    setStepUpOpen,
  };
}
