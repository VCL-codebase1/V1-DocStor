'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { EmailOtpType } from '@supabase/supabase-js';
import { resetPasswordSchema } from '@v1-docstor/contracts';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export interface ResetPasswordValues {
  password: string;
  confirmPassword: string;
}

// Deduplicate single-use recovery token verification across React StrictMode double-mounts.
const verificationPromises = new Map<string, Promise<string | null>>();

export function useResetPassword() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [verifyingLink, setVerifyingLink] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function verifyRecoveryLink() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        return;
      }

      const hasHashTokens =
        typeof window !== 'undefined' &&
        window.location.hash.length > 1 &&
        (window.location.hash.includes('access_token=') ||
          window.location.hash.includes('refresh_token='));

      const currentUrl = typeof window !== 'undefined' ? new URL(window.location.href) : null;
      const tokenHash =
        currentUrl?.searchParams.get('token_hash') ?? searchParams.get('token_hash');
      const otpType = currentUrl?.searchParams.get('type') ?? searchParams.get('type');
      const code = currentUrl?.searchParams.get('code') ?? searchParams.get('code');

      if (!hasHashTokens && !tokenHash && !code) {
        return;
      }

      if (!cancelled) {
        setVerifyingLink(true);
      }

      let linkError: string | null = null;

      try {
        if (hasHashTokens && typeof window !== 'undefined') {
          const hashParams = new URLSearchParams(window.location.hash.slice(1));
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (accessToken && refreshToken) {
            await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
          }
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }

        if (tokenHash && (!otpType || otpType === 'recovery')) {
          const cacheKey = `recovery:${tokenHash}`;
          let pending = verificationPromises.get(cacheKey);
          if (!pending) {
            pending = supabase.auth
              .verifyOtp({
                token_hash: tokenHash,
                type: 'recovery' as EmailOtpType,
              })
              .then(({ error }) =>
                error
                  ? 'This password reset link is invalid or has expired. Request a new password recovery email.'
                  : null,
              );
            verificationPromises.set(cacheKey, pending);
          }
          linkError = await pending;
        }

        if (code) {
          const cacheKey = `code:${code}`;
          let pending = verificationPromises.get(cacheKey);
          if (!pending) {
            pending = supabase.auth
              .exchangeCodeForSession(code)
              .then(({ error }) =>
                error
                  ? 'This password reset link is invalid or has expired. Request a new password recovery email.'
                  : null,
              );
            verificationPromises.set(cacheKey, pending);
          }
          const codeError = await pending;
          if (!linkError && codeError) {
            linkError = codeError;
          }
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!cancelled) {
          if (linkError && !session) {
            setErrorMessage(linkError);
          }

          if (typeof window !== 'undefined' && (tokenHash || code || otpType)) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete('token_hash');
            cleanUrl.searchParams.delete('type');
            cleanUrl.searchParams.delete('code');
            window.history.replaceState(null, '', cleanUrl.pathname + cleanUrl.search);
          }
        }
      } finally {
        if (!cancelled) {
          setVerifyingLink(false);
        }
      }
    }

    void verifyRecoveryLink();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  const handleSubmit = async (values: ResetPasswordValues) => {
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const parsed = resetPasswordSchema.safeParse(values);
      if (!parsed.success) {
        setErrorMessage(parsed.error.issues[0]?.message ?? 'Choose a stronger password.');
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage('Authentication service is unavailable.');
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setErrorMessage(
          'Your recovery link is missing or expired. Request a new password recovery email.',
        );
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (error) {
        setErrorMessage(error.message);
        return;
      }

      // Sign out the recovery session so the user signs in cleanly (including MFA if required).
      await supabase.auth.signOut().catch(() => undefined);

      setCompleted(true);
      setTimeout(() => {
        router.replace('/login');
      }, 1500);
    } catch {
      setErrorMessage('Unable to update password right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return { verifyingLink, submitting, errorMessage, completed, handleSubmit };
}
