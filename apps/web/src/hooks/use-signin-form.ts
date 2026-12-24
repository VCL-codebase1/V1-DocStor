'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { sanitizeRedirectPath, signInSchema } from '@v1-docstor/contracts';
import { ApiRequestError, fetchCurrentUserContext } from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export interface SignInFormValues {
  email: string;
  password: string;
}

export function useSignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const nextTarget = sanitizeRedirectPath(searchParams.get('next'), '/dashboard');
  const reasonParam = searchParams.get('reason');
  const sessionTimeoutNotice =
    reasonParam === 'session_idle'
      ? 'Your session timed out due to inactivity. Please sign in again to continue.'
      : reasonParam === 'session_expired'
        ? 'Your session has expired. Please sign in again to continue.'
        : null;

  const handleSubmit = async (values: SignInFormValues) => {
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const parsed = signInSchema.safeParse(values);
      if (!parsed.success) {
        setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter valid credentials.');
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage(
          'Authentication is not configured in this environment. Contact your administrator.',
        );
        return;
      }

      // Deliberately never log passwords or raw tokens.
      const { data, error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
      });

      if (error || !data.session) {
        setErrorMessage('Invalid work email or password.');
        return;
      }

      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2') {
        router.replace(`/auth/mfa/verify?next=${encodeURIComponent(nextTarget)}`);
        return;
      }

      if (nextTarget.startsWith('/auth/activate')) {
        router.replace(nextTarget);
        return;
      }

      const context = await fetchCurrentUserContext(data.session.access_token);
      queryClient.setQueryData(['auth-session-context'], context);

      if (context.accountStatus === 'pending_activation') {
        router.replace(`/auth/activate?next=${encodeURIComponent(nextTarget)}`);
        return;
      }

      if (
        context.platformAssignment?.platformRole === 'platform_super_admin' &&
        !context.mfaVerified
      ) {
        router.replace(`/auth/mfa/enrol?next=${encodeURIComponent('/platform')}`);
        return;
      }

      if (
        context.availableWorkspaces.length === 1 &&
        context.activeWorkspace?.workspaceType === 'tenant' &&
        context.activeWorkspace.mfaRequired &&
        !context.mfaVerified
      ) {
        router.replace(`/auth/mfa/enrol?next=${encodeURIComponent(nextTarget)}`);
        return;
      }

      if (context.availableWorkspaces.length === 0) {
        await supabase.auth.signOut();
        setErrorMessage(
          'No active workspace or platform role is assigned to your account. Contact your administrator.',
        );
        return;
      }

      if (context.availableWorkspaces.length > 1) {
        router.replace(`/auth/select-workspace?next=${encodeURIComponent(nextTarget)}`);
        return;
      }

      if (context.activeWorkspace?.workspaceType === 'platform') {
        router.replace('/platform');
        return;
      }

      router.replace(nextTarget);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        if (err.code === 'IDENTITY_UNLINKED') {
          router.replace(nextTarget.startsWith('/auth/activate') ? nextTarget : '/auth/activate');
          return;
        }
        setErrorMessage(err.message);
        return;
      }
      setErrorMessage('Unable to sign in right now. Please try again shortly.');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    errorMessage,
    sessionTimeoutNotice,
    dismissError: () => setErrorMessage(null),
    handleSubmit,
  };
}
