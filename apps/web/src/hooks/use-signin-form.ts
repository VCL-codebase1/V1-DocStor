'use client';

import { useState } from 'react';

export interface SignInFormValues {
  email: string;
  password: string;
}

export function useSignInForm() {
  const [submitting, setSubmitting] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const handleSubmit = async () => {
    // Deliberately never log credentials or simulate authentication success.
    setSubmitting(true);
    setAuthNotice(null);
    await new Promise((resolve) => setTimeout(resolve, 250));
    setSubmitting(false);
    setAuthNotice(
      'Sign-in is currently unavailable in preview mode. Please contact your organisation administrator once workspace authentication is enabled.',
    );
  };

  return {
    submitting,
    authNotice,
    dismissNotice: () => setAuthNotice(null),
    handleSubmit,
  };
}
