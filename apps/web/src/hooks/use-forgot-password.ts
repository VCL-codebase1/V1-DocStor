'use client';

import { useState } from 'react';
import { forgotPasswordSchema } from '@v1-docstor/contracts';
import { ApiRequestError, requestPasswordRecovery } from '@/lib/api-client';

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

      await requestPasswordRecovery({ email: parsed.data.email });
      setSubmitted(true);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Unable to process your request right now. Please try again shortly.');
      }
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
