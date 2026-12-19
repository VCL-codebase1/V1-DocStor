'use client';

import { Col, Row, Skeleton } from 'antd';
import { PlatformPageHeader } from '@/components/platform/platform-page-header';
import { EmailPostureCard } from '@/components/platform/settings/email-posture-card';
import { PlatformDefaultsFormCard } from '@/components/platform/settings/platform-defaults-form-card';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { usePlatformSettingsController } from '@/hooks/platform/use-platform-settings-controller';

export function PlatformSettingsView() {
  const {
    settings,
    isLoading,
    saving,
    stepUpOpen,
    setStepUpOpen,
    handleSave,
    handleStepUpVerified,
  } = usePlatformSettingsController();

  if (isLoading || !settings) {
    return <Skeleton active paragraph={{ rows: 6 }} />;
  }

  return (
    <div className="space-y-6">
      <PlatformPageHeader
        title="Platform Settings & Email Configuration"
        subtitle="Configure tenant provisioning defaults, privileged session controls, and verify Resend sender identity posture."
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <PlatformDefaultsFormCard settings={settings} saving={saving} onSave={handleSave} />
        </Col>
        <Col xs={24} lg={10}>
          <EmailPostureCard settings={settings} />
        </Col>
      </Row>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={handleStepUpVerified}
      />
    </div>
  );
}
