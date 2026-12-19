'use client';

import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AuthenticatedUserContext } from '@v1-docstor/contracts';
import { fetchCurrentUserContext, recordLogoutAuditRequest } from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export function useAuthSession() {
  const router = useRouter();
  const queryClient = useQueryClient();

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
      } catch {
        return null;
      }
    },
  });

  const signOut = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) {
        await recordLogoutAuditRequest(session.access_token).catch(() => undefined);
      }
      await supabase.auth.signOut();
    }
    queryClient.removeQueries({ queryKey: ['auth-session-context'] });
    router.replace('/login');
    router.refresh();
  }, [queryClient, router]);

  return {
    userContext: query.data ?? null,
    loading: query.isLoading,
    signOut,
  };
}
