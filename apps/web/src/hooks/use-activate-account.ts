'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
  type AuthenticatedUserContext,
  passwordPolicySchema,
  sanitizeRedirectPath,
} from '@v1-docstor/contracts';
import {
  acceptInvitationRequest,
  activateProfileRequest,
  ApiRequestError,
  fetchCurrentUserContext,
} from '@/lib/api-client';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';
import { verifyAuthLinkFromBrowser } from '@/lib/supabase/link-verification';

export interface ActivateAccountValues {
  displayName: string;
  password: string;
  confirmPassword: string;
}

function resolvePostActivationTarget(
  context: AuthenticatedUserContext,
  options: {
    acceptedScope?: 'platform' | 'tenant';
    acceptedTenantId?: string;
    explicitNext: string | null;
  },
): string {
  const safeTenantDest =
    options.explicitNext && !options.explicitNext.startsWith('/auth/mfa')
      ? options.explicitNext
      : '/dashboard';

  if (options.acceptedScope === 'platform') {
    if (!context.mfaVerified) {
      return `/auth/mfa/enrol?next=${encodeURIComponent('/platform')}`;
    }
    return context.availableWorkspaces.length > 1 ? '/auth/select-workspace' : '/platform';
  }

  if (options.acceptedScope === 'tenant' && options.acceptedTenantId) {
    const targetWs = context.availableWorkspaces.find(
      (w) => w.workspaceType === 'tenant' && w.tenantId === options.acceptedTenantId,
    );
    if (targetWs?.mfaRequired && !context.mfaVerified) {
      return `/auth/mfa/enrol?next=${encodeURIComponent(safeTenantDest)}`;
    }
    return context.availableWorkspaces.length > 1
      ? `/auth/select-workspace?next=${encodeURIComponent(safeTenantDest)}`
      : safeTenantDest;
  }

  if (context.availableWorkspaces.length > 1) {
    return '/auth/select-workspace';
  }

  if (context.activeWorkspace?.workspaceType === 'platform') {
    return !context.mfaVerified
      ? `/auth/mfa/enrol?next=${encodeURIComponent('/platform')}`
      : '/platform';
  }

  if (context.activeWorkspace?.workspaceType === 'tenant') {
    return context.activeWorkspace.mfaRequired && !context.mfaVerified
      ? `/auth/mfa/enrol?next=${encodeURIComponent(safeTenantDest)}`
      : safeTenantDest;
  }

  if (context.platformAssignment?.platformRole === 'platform_super_admin' && !context.mfaVerified) {
    return `/auth/mfa/enrol?next=${encodeURIComponent('/platform')}`;
  }

  return safeTenantDest;
}

export function useActivateAccount() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [loadingSession, setLoadingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [isExistingActiveUser, setIsExistingActiveUser] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activated, setActivated] = useState(false);

  const invitationId = searchParams.get('invitation') ?? undefined;
  const rawScope = searchParams.get('scope');
  const invitationScope: 'auto' | 'tenant' | 'platform' =
    rawScope === 'platform' || rawScope === 'tenant' ? rawScope : 'auto';
  const rawNext = searchParams.get('next');
  const explicitNext = rawNext ? sanitizeRedirectPath(rawNext, '/dashboard') : null;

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

      const currentParams =
        typeof window !== 'undefined'
          ? new URL(window.location.href).searchParams
          : new URLSearchParams(searchParams.toString());
      const currentHash = typeof window !== 'undefined' ? window.location.hash : '';

      const { errorMessage: linkError } = await verifyAuthLinkFromBrowser(supabase, {
        searchParams: currentParams,
        hash: currentHash,
        mode: 'activation',
        invalidOtpMessage:
          'This activation link is invalid or has already been used/expired. Ask your administrator to resend the invitation.',
        invalidCodeMessage:
          'This verification code is invalid or expired. Ask your administrator to resend the invitation.',
      });

      const {
        data: { session },
      } = await supabase.auth.getSession();

      let existingActive = false;
      if (session && invitationId) {
        const ctx = await fetchCurrentUserContext(session.access_token).catch(() => null);
        if (ctx?.accountStatus === 'active') {
          existingActive = true;
        }
      }

      if (!cancelled) {
        if (linkError && !session) {
          setErrorMessage(linkError);
        }
        setHasSession(Boolean(session));
        setIsExistingActiveUser(existingActive);
        setEmail(session?.user.email ?? null);
        setLoadingSession(false);
      }
    }

    void inspect();
    return () => {
      cancelled = true;
    };
  }, [invitationId, searchParams]);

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

      let acceptedScope: 'platform' | 'tenant' | undefined;
      let acceptedTenantId: string | undefined;

      if (invitationId) {
        const res = await acceptInvitationRequest(accessToken, {
          invitationId,
          scope: invitationScope,
          displayName: values.displayName.trim(),
        });
        acceptedScope = res.scope;
        acceptedTenantId = res.tenantId;
      } else {
        try {
          await activateProfileRequest(accessToken, {
            displayName: values.displayName.trim(),
          });
        } catch (err) {
          if (err instanceof ApiRequestError && err.code === 'IDENTITY_UNLINKED') {
            const res = await acceptInvitationRequest(accessToken, {
              scope: invitationScope,
              displayName: values.displayName.trim(),
            });
            acceptedScope = res.scope;
            acceptedTenantId = res.tenantId;
          } else {
            throw err;
          }
        }
      }

      const context = await fetchCurrentUserContext(accessToken);
      queryClient.setQueryData(['auth-session-context'], context);
      setActivated(true);

      const target = resolvePostActivationTarget(context, {
        acceptedScope,
        acceptedTenantId,
        explicitNext,
      });
      router.replace(target);
      router.refresh();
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

  const handleAcceptExistingUserInvitation = async () => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage('Authentication service is not configured.');
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        setErrorMessage('Sign in first to accept this invitation.');
        return;
      }

      const accepted = await acceptInvitationRequest(session.access_token, {
        invitationId,
        scope: invitationScope,
      });

      const context = await fetchCurrentUserContext(session.access_token);
      queryClient.setQueryData(['auth-session-context'], context);
      setActivated(true);

      const target = resolvePostActivationTarget(context, {
        acceptedScope: accepted.scope,
        acceptedTenantId: accepted.tenantId,
        explicitNext,
      });
      router.replace(target);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof ApiRequestError ? err.message : 'Unable to accept invitation right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return {
    loadingSession,
    hasSession,
    isExistingActiveUser,
    email,
    submitting,
    errorMessage,
    activated,
    handleSubmit,
    handleAcceptExistingUserInvitation,
  };
}
