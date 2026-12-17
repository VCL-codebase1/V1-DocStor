'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export function useMfaEnrol() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qrCodeUri, setQrCodeUri] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nextTarget = sanitizeRedirectPath(searchParams.get('next'), '/auth/select-workspace');

  useEffect(() => {
    let cancelled = false;
    async function prepareEnrolment() {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (!cancelled) {
          setErrorMessage('Authentication service is not configured.');
          setLoading(false);
        }
        return;
      }

      const { data: factorsData } = await supabase.auth.mfa.listFactors();
      const verifiedTotp = factorsData?.totp.find((factor) => factor.status === 'verified');
      if (verifiedTotp) {
        router.replace(`/auth/mfa/verify?next=${encodeURIComponent(nextTarget)}`);
        return;
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Docstor Authenticator',
      });

      if (!cancelled) {
        if (error || !data) {
          setErrorMessage(error?.message ?? 'Unable to initialise authenticator enrolment.');
        } else {
          setFactorId(data.id);
          setQrCodeUri(data.totp.qr_code);
          setTotpSecret(data.totp.secret);
        }
        setLoading(false);
      }
    }
    void prepareEnrolment();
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
        setErrorMessage('Verification code is invalid or expired. Check your authenticator app.');
        return;
      }

      await supabase.auth.refreshSession();
      router.replace(nextTarget);
      router.refresh();
    } catch {
      setErrorMessage('Unable to verify MFA code right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    loading,
    qrCodeUri,
    totpSecret,
    submitting,
    errorMessage,
    verifyCode,
  };
}
