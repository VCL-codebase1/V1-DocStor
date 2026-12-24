'use client';

import { useEffect, useState } from 'react';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { registerStepUp } from '@/lib/step-up';
import { getSupabaseBrowserClient } from '@/lib/supabase/client';

interface Challenge {
  finish: (verified: boolean) => void;
}

export function StepUpProvider() {
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  useEffect(() => {
    let active = true;
    let pending: Challenge | undefined;
    const unregister = registerStepUp(async (token) => {
      const client = getSupabaseBrowserClient();
      if (!client || pending) return null;
      const before = (await client.auth.getSession()).data.session;
      if (!active || pending || before?.access_token !== token) return null;
      const verified = await new Promise<boolean>((resolve) => {
        const current: Challenge = {
          finish: (ok) => {
            if (pending !== current) return;
            pending = undefined;
            if (active) setChallenge(null);
            resolve(ok);
          },
        };
        pending = current;
        setChallenge(current);
      });
      if (!verified || !active) return null;
      const after = (await client.auth.getSession()).data.session;
      return active && after?.user.id === before.user.id ? after.access_token : null;
    });
    return () => {
      active = false;
      unregister();
      pending?.finish(false);
    };
  }, []);

  return challenge ? (
    <StepUpMfaModal
      open
      onCancel={() => challenge.finish(false)}
      onVerified={() => challenge.finish(true)}
    />
  ) : null;
}
