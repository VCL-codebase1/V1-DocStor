'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { resetPasswordSchema } from '@v1-docstor/contracts';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { verifyAuthLinkFromBrowser } from '@/lib/supabase/link-verification';

export interface ResetPasswordValues {
  password: string;
  confirmPassword: string;
}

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

      const currentParams =
        typeof window !== 'undefined'
          ? new URL(window.location.href).searchParams
          : new URLSearchParams(searchParams.toString());
      const currentHash = typeof window !== 'undefined' ? window.location.hash : '';

      try {
        const { attempted, errorMessage: linkError } = await verifyAuthLinkFromBrowser(supabase, {
          searchParams: currentParams,
          hash: currentHash,
          mode: 'recovery',
          invalidOtpMessage:
            'This password reset link is invalid or has expired. Request a new password recovery email.',
          invalidCodeMessage:
            'This password reset link is invalid or has expired. Request a new password recovery email.',
          onStart: () => {
            if (!cancelled) {
              setVerifyingLink(true);
            }
          },
        });

        if (!attempted) {
          return;
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!cancelled && linkError && !session) {
          setErrorMessage(linkError);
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
