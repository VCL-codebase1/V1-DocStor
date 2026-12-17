'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { resetPasswordSchema } from '@v1-docstor/contracts';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

export interface ResetPasswordValues {
  password: string;
  confirmPassword: string;
}

export function useResetPassword() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);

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

  return { submitting, errorMessage, completed, handleSubmit };
}
