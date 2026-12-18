'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { sanitizeRedirectPath, type AuthenticatedUserContext } from '@v1-docstor/contracts';
import { ApiRequestError, fetchCurrentUserContext, selectWorkspaceRequest } from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export function useSelectWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [selecting, setSelecting] = useState<string | null>(null);
  const [context, setContext] = useState<AuthenticatedUserContext | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nextTarget = sanitizeRedirectPath(searchParams.get('next'), '/dashboard');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) {
          setErrorMessage('Authentication service is not configured.');
          setLoading(false);
        }
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.replace('/login');
        return;
      }

      try {
        const me = await fetchCurrentUserContext(session.access_token);
        if (!cancelled) {
          setContext(me);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof ApiRequestError ? err.message : 'Unable to load authorised workspaces.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [router]);

  const chooseWorkspace = async (
    workspaceType: 'platform' | 'tenant',
    tenantId?: string | null,
  ) => {
    setSelecting(workspaceType === 'platform' ? 'platform' : (tenantId ?? 'tenant'));
    setErrorMessage(null);

    try {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.replace('/login');
        return;
      }

      const selectedWs = context?.availableWorkspaces.find((ws) =>
        workspaceType === 'platform' ? ws.workspaceType === 'platform' : ws.tenantId === tenantId,
      );
      const targetDest = workspaceType === 'platform' ? '/platform' : nextTarget;

      if (
        (workspaceType === 'platform' || Boolean(selectedWs?.mfaRequired)) &&
        !context?.mfaVerified
      ) {
        router.replace(`/auth/mfa/enrol?next=${encodeURIComponent(targetDest)}`);
        return;
      }

      await selectWorkspaceRequest(session.access_token, {
        workspaceType,
        tenantId: tenantId ?? undefined,
      });

      if (workspaceType === 'platform') {
        router.replace('/platform');
      } else {
        router.replace(nextTarget);
      }
      router.refresh();
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'MFA_VERIFICATION_REQUIRED') {
        const targetDest = workspaceType === 'platform' ? '/platform' : nextTarget;
        router.replace(`/auth/mfa/enrol?next=${encodeURIComponent(targetDest)}`);
        return;
      }
      setErrorMessage(
        err instanceof ApiRequestError ? err.message : 'Unable to switch workspace context.',
      );
    } finally {
      setSelecting(null);
    }
  };

  return { loading, selecting, context, errorMessage, chooseWorkspace };
}
