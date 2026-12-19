'use client';

import { useState } from 'react';
import { forgotPasswordSchema } from '@v1-docstor/contracts';
import { webEnv } from '@/config/env';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export interface ForgotPasswordValues {
  email: string;
}

export function useForgotPassword() {
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (values: ForgotPasswordValues) => {
    setSubmitting(true);
    setErrorMessage(null);

    try {
      const parsed = forgotPasswordSchema.safeParse(values);
      if (!parsed.success) {
        setErrorMessage(parsed.error.issues[0]?.message ?? 'Enter a valid work email address.');
        return;
      }

      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setErrorMessage('Password recovery is unavailable because authentication is unconfigured.');
        return;
      }

      const appBase = webEnv.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
      const redirectTo = `${appBase}/auth/callback?next=${encodeURIComponent('/reset-password')}`;

      // Non-enumerating behaviour: always report generic confirmation on valid email submission.
      await supabase.auth.resetPasswordForEmail(parsed.data.email, { redirectTo });
      setSubmitted(true);
    } catch {
      setErrorMessage('Unable to process your request right now. Please try again shortly.');
    } finally {
      setSubmitting(false);
    }
  };

  return {
    submitting,
    submitted,
    errorMessage,
    handleSubmit,
  };
}
