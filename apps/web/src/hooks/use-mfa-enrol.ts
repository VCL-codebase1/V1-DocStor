'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { sanitizeRedirectPath } from '@v1-docstor/contracts';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

const FRIENDLY_NAME = 'Docstor Authenticator';

interface EnrolmentResult {
  alreadyVerified: boolean;
  factorId?: string;
  qrCodeUri?: string;
  totpSecret?: string;
  error?: string;
}

// Deduplicates concurrent enrolment calls (e.g. React StrictMode double-mount in dev)
// so two simultaneous enroll() requests never race into mfa_factor_name_conflict.
let inFlightEnrolment: Promise<EnrolmentResult> | null = null;

async function unenrollStaleUnverifiedTotpFactors(
  supabase: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>,
  onlyMatchingName = false,
): Promise<void> {
  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const stale = (factorsData?.all ?? []).filter(
    (factor) =>
      factor.factor_type === 'totp' &&
      factor.status === 'unverified' &&
      (!onlyMatchingName || factor.friendly_name === FRIENDLY_NAME),
  );
  for (const factor of stale) {
    await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }
}

async function runEnrolmentSetup(): Promise<EnrolmentResult> {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) {
    return { alreadyVerified: false, error: 'Authentication service is not configured.' };
  }

  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const verifiedTotp =
    factorsData?.totp.find((f) => f.status === 'verified') ??
    factorsData?.all.find((f) => f.factor_type === 'totp' && f.status === 'verified');
  if (verifiedTotp) {
    return { alreadyVerified: true };
  }

  // Clean up any stale unverified TOTP factors before enrolling a fresh one.
  await unenrollStaleUnverifiedTotpFactors(supabase, false);

  let attempt = await supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: FRIENDLY_NAME,
  });

  if (attempt.error?.code === 'mfa_factor_name_conflict') {
    await unenrollStaleUnverifiedTotpFactors(supabase, true);
    attempt = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: FRIENDLY_NAME,
    });
  }

  if (attempt.error || !attempt.data) {
    return {
      alreadyVerified: false,
      error: attempt.error?.message ?? 'Unable to initialise authenticator enrolment.',
    };
  }

  return {
    alreadyVerified: false,
    factorId: attempt.data.id,
    qrCodeUri: attempt.data.totp.qr_code,
    totpSecret: attempt.data.totp.secret,
  };
}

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
      if (!inFlightEnrolment) {
        inFlightEnrolment = runEnrolmentSetup().finally(() => {
          inFlightEnrolment = null;
        });
      }
      const result = await inFlightEnrolment;
      if (cancelled) return;

      if (result.alreadyVerified) {
        router.replace(`/auth/mfa/verify?next=${encodeURIComponent(nextTarget)}`);
        return;
      }
      if (result.error) {
        setErrorMessage(result.error);
      } else {
        setFactorId(result.factorId ?? null);
        setQrCodeUri(result.qrCodeUri ?? null);
        setTotpSecret(result.totpSecret ?? null);
      }
      setLoading(false);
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
