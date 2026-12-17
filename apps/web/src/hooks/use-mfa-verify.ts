'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { fetchCurrentUserContext } from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export function useMfaVerify() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nextTarget = sanitizeRedirectPath(searchParams.get('next'), '/dashboard');

  useEffect(() => {
    let cancelled = false;
    async function loadFactors() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) {
          setErrorMessage('Authentication service is not configured.');
          setLoading(false);
        }
        return;
      }

      const { data } = await supabase.auth.mfa.listFactors();
      const totpFactor = data?.totp.find((factor) => factor.status === 'verified');
      if (!totpFactor) {
        router.replace(`/auth/mfa/enrol?next=${encodeURIComponent(nextTarget)}`);
        return;
      }

      if (!cancelled) {
        setFactorId(totpFactor.id);
        setLoading(false);
      }
    }
    void loadFactors();
    return () => {
      cancelled = true;
    };
  }, [nextTarget, router]);

  const verifyCode = async (code: string) => {
    if (!factorId) {
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage('Authentication service is not configured.');
        return;
      }

      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: code.trim(),
      });
      if (error) {
        setErrorMessage('Invalid or expired verification code. Please try again.');
        return;
      }

      await supabase.auth.refreshSession();
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session) {
        const context = await fetchCurrentUserContext(session.access_token);
        if (context.availableWorkspaces.length > 1) {
          router.replace(`/auth/select-workspace?next=${encodeURIComponent(nextTarget)}`);
          return;
        }
        if (context.activeWorkspace?.workspaceType === 'platform') {
          router.replace('/platform');
          return;
        }
      }

      router.replace(nextTarget);
      router.refresh();
    } catch {
      setErrorMessage('Unable to complete MFA verification.');
    } finally {
      setSubmitting(false);
    }
  };

  return { loading, submitting, errorMessage, verifyCode };
}
