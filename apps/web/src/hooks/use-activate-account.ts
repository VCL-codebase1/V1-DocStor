'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { passwordPolicySchema, sanitizeRedirectPath } from '@v1-docstor/contracts';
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
  }, []);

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

      try {
        await activateProfileRequest(session.access_token, {
          displayName: values.displayName.trim(),
        });
      } catch (err) {
        if (err instanceof ApiRequestError && err.code === 'IDENTITY_UNLINKED') {
          await acceptInvitationRequest(session.access_token, {
            invitationId,
            displayName: values.displayName.trim(),
          });
        } else {
          throw err;
        }
      }

      const context = await fetchCurrentUserContext(session.access_token);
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
