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
      'Authentication service is not yet connected. Supabase Auth integration is scheduled for PROMPT-003.',
    );
  };

  return {
    submitting,
    authNotice,
    dismissNotice: () => setAuthNotice(null),
    handleSubmit,
  };
}
