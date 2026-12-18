'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { passwordPolicySchema, sanitizeRedirectPath } from '@v1-docstor/contracts';
import type { EmailOtpType } from '@supabase/supabase-js';
import {
  acceptInvitationRequest,
  activateProfileRequest,
  ApiRequestError,
  fetchCurrentUserContext,
} from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export interface ActivateAccountValues {
  displayName: string;
  password: string;
  confirmPassword: string;
}

const VALID_OTP_TYPES = new Set<string>(['invite', 'signup', 'recovery', 'magiclink', 'email']);

export function useActivateAccount() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loadingSession, setLoadingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activated, setActivated] = useState(false);

  const invitationId = searchParams.get('invitation') ?? undefined;
  const rawScope = searchParams.get('scope');
  const invitationScope: 'auto' | 'tenant' | 'platform' =
    rawScope === 'platform' || rawScope === 'tenant' ? rawScope : 'auto';
  const nextTarget = sanitizeRedirectPath(searchParams.get('next'), '/auth/mfa/enrol');

  useEffect(() => {
    let cancelled = false;

    async function inspect() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) {
          setLoadingSession(false);
          setHasSession(false);
        }
        return;
      }

      // 1. Handle implicit/hash invite redirect (#access_token=...&refresh_token=...) safely.
      if (typeof window !== 'undefined' && window.location.hash.length > 1) {
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
        }
        // Always strip auth tokens from browser address bar immediately.
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }

      // 2. Handle OTP token_hash query parameters (?token_hash=...&type=invite).
      const tokenHash = searchParams.get('token_hash');
      const otpType = searchParams.get('type');
      if (tokenHash && otpType && VALID_OTP_TYPES.has(otpType)) {
        await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: otpType as EmailOtpType,
        });
      }

      // 3. Handle PKCE authorization code (?code=...).
      const code = searchParams.get('code');
      if (code) {
        await supabase.auth.exchangeCodeForSession(code);
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!cancelled) {
        setHasSession(Boolean(session));
        setEmail(session?.user.email ?? null);
        setLoadingSession(false);
      }
    }

    void inspect();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const handleSubmit = async (values: ActivateAccountValues) => {
    setSubmitting(true);
    setErrorMessage(null);

    try {
      if (values.password !== values.confirmPassword) {
        setErrorMessage('Passwords do not match.');
        return;
      }

      const parsedPassword = passwordPolicySchema.safeParse(values.password);
      if (!parsedPassword.success) {
        setErrorMessage(parsedPassword.error.issues[0]?.message ?? 'Choose a stronger password.');
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage('Authentication service is not configured.');
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setErrorMessage(
          'Your invitation or activation session has expired. Open your invitation link again or request a new invite from your administrator.',
        );
        return;
      }

      const { error: pwError } = await supabase.auth.updateUser({
        password: parsedPassword.data,
        data: { display_name: values.displayName.trim() },
      });
      if (pwError) {
        setErrorMessage(pwError.message);
        return;
      }

      const {
        data: { session: activeSession },
      } = await supabase.auth.getSession();
      const accessToken = activeSession?.access_token ?? session.access_token;

      if (invitationId) {
        await acceptInvitationRequest(accessToken, {
          invitationId,
          scope: invitationScope,
          displayName: values.displayName.trim(),
        });
      } else {
        try {
          await activateProfileRequest(accessToken, {
            displayName: values.displayName.trim(),
          });
        } catch (err) {
          if (err instanceof ApiRequestError && err.code === 'IDENTITY_UNLINKED') {
            await acceptInvitationRequest(accessToken, {
              scope: invitationScope,
              displayName: values.displayName.trim(),
            });
          } else {
            throw err;
          }
        }
      }

      const context = await fetchCurrentUserContext(accessToken);
      setActivated(true);

      if (
        context.platformAssignment?.platformRole === 'platform_super_admin' &&
        !context.mfaVerified
      ) {
        router.replace(`/auth/mfa/enrol?next=${encodeURIComponent('/platform')}`);
        return;
      }

      router.replace(nextTarget);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unable to complete account activation right now.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return {
    loadingSession,
    hasSession,
    email,
    submitting,
    errorMessage,
    activated,
    handleSubmit,
  };
}
