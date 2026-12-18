'use client';

import { useState } from 'react';
import { App } from 'antd';
import type { UpdatePlatformSettingsInput } from '@v1-docstor/contracts';
import { usePlatformMutations, usePlatformSettings } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';

export function usePlatformSettingsController() {
  const { message } = App.useApp();
  const query = usePlatformSettings();
  const { updateSettings } = usePlatformMutations();
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const handleSave = async (values: UpdatePlatformSettingsInput) => {
    try {
      await updateSettings.mutateAsync(values);
      message.success('Platform defaults and privileged session policies updated.');
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      message.error(err instanceof ApiRequestError ? err.message : 'Unable to save settings.');
    }
  };

  const handleStepUpVerified = () => {
    setStepUpOpen(false);
    message.success('Step-up MFA verified. Click Save to apply changes.');
  };

  return {
    settings: query.data,
    isLoading: query.isLoading,
    saving: updateSettings.isPending,
    stepUpOpen,
    setStepUpOpen,
    handleSave,
    handleStepUpVerified,
  };
}
