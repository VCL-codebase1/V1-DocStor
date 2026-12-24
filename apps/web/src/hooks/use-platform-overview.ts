'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { App } from 'antd';
import type { LivePlatformOverview } from '@v1-docstor/contracts';
import { ApiRequestError, fetchPlatformOverview, recordLogoutAuditRequest } from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export function usePlatformOverview() {
  const router = useRouter();
  const { modal } = App.useApp();
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<LivePlatformOverview | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) {
          setErrorMessage('Authentication service is unavailable.');
          setLoading(false);
        }
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        router.replace('/login?next=%2Fplatform');
        return;
      }

      try {
        const data = await fetchPlatformOverview(session.access_token);
        if (!cancelled) {
          setOverview(data);
        }
      } catch (err) {
        if (!cancelled) {
          if (err instanceof ApiRequestError) {
            setErrorCode(err.code ?? null);
            setErrorMessage(err.message);
            if (err.code === 'MFA_VERIFICATION_REQUIRED') {
              router.replace('/auth/mfa/verify?next=%2Fplatform');
              return;
            }
          } else {
            setErrorMessage('Unable to verify Platform Console authority.');
          }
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

  const performSignOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      router.replace('/login');
      return;
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session) {
      await recordLogoutAuditRequest(session.access_token).catch(() => undefined);
    }
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  };

  const signOut = () => {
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
  };

  return { loading, overview, errorCode, errorMessage, signOut };
}
