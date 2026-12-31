'use client';

import { SetupHistory } from '@/components/dashboard/setup-status';
import { useEffect } from 'react';
import Link from 'next/link';
import { SaveOutlined } from '@ant-design/icons';
import { Alert, App, Button, Form, Result, Skeleton } from 'antd';
import type { UpdateTenantSettingsInput } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { PlatformControlledCard } from '@/components/tenant/settings/platform-controlled-card';
import { TenantControlledFormCard } from '@/components/tenant/settings/tenant-controlled-form-card';
import { AiGovernanceCard } from '@/components/ai/ai-governance-card';
import { useTenantSettings } from '@/hooks/tenant/use-tenant-settings';

function TenantSettingsContent({
  vm,
  settings,
}: {
  vm: ReturnType<typeof useTenantSettings>;
  settings: NonNullable<ReturnType<typeof useTenantSettings>['query']['data']>;
}) {
  const { message } = App.useApp();
  const [form] = Form.useForm<UpdateTenantSettingsInput>();

  useEffect(() => {
    form.setFieldsValue({
      displayName: settings.displayName,
      legalName: settings.legalName,
      timezone: settings.timezone,
      locale: settings.locale,
      mfaRequired: settings.mfaRequired,
      sessionTimeoutMinutes: settings.sessionTimeoutMinutes,
      defaultReviewCycleDays: settings.defaultReviewCycleDays,
      invitationExpiryHours: settings.invitationExpiryHours,
      allowCompanyBrandingOverride: settings.allowCompanyBrandingOverride,
      allowCompanyReviewOverride: settings.allowCompanyReviewOverride,
    });
  }, [settings, form]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Tenant Settings"
        description="Configure tenant identity, onboarding defaults, and session governance."
        actions={
          vm.canEdit ? (
            <Button
              type="primary"
              icon={<SaveOutlined />}
              loading={vm.mutation.isPending}
              onClick={() => void form.submit()}
            >
              {settings.settingsReviewedAt ? 'Save settings' : 'Save & mark reviewed'}
            </Button>
          ) : null
        }
      />

      {vm.canEdit && <SetupHistory />}
      <PlatformControlledCard settings={settings} />

      <Alert
        type="warning"
        showIcon
        title="System-enforced security policy"
        description="Accounts holding privileged tenant administration permissions must always authenticate with TOTP MFA (AAL2) and complete fresh step-up verification for sensitive operations, even when tenant-wide MFA is toggled off for standard members."
      />

      <TenantControlledFormCard
        form={form}
        canEdit={vm.canEdit}
        onSubmit={(vals) => vm.mutation.mutate(vals)}
      />

      <AiGovernanceCard canEdit={vm.canEdit} />

      <StepUpMfaModal
        open={vm.stepUpOpen}
        onCancel={() => vm.setStepUpOpen(false)}
        onVerified={() => {
          vm.setStepUpOpen(false);
          message.success('Identity verified. Please retry saving settings.');
        }}
      />
    </div>
  );
}

export function TenantSettingsView() {
  const vm = useTenantSettings();

  if (vm.query.isLoading) {
    return (
      <div>
        <PageHeader
          title="Tenant Settings"
          description="Review platform-controlled boundaries and manage your tenant-level configuration."
        />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (vm.query.isError || !vm.query.data) {
    const errMsg = vm.query.error instanceof Error ? vm.query.error.message : 'Unexpected error.';
    const isForbidden = /tenant|permission|forbidden|access/i.test(errMsg);
    return (
      <div>
        <PageHeader
          title="Tenant Settings"
          description="Review platform-controlled boundaries and manage your tenant-level configuration."
        />
        {isForbidden ? (
          <Result
            status="403"
            title="Workspace settings require tenant-level access"
            subTitle="Tenant settings are managed by Workspace Administrators. For your own email and browser push alerts, visit Notifications."
            extra={[
              <Link key="dashboard" href="/dashboard">
                <Button type="primary">Back to Overview</Button>
              </Link>,
              <Link key="notifications" href="/notifications">
                <Button>Notification preferences</Button>
              </Link>,
            ]}
          />
        ) : (
          <ErrorState
            title="Unable to load tenant settings"
            description={errMsg}
            onRetry={() => void vm.query.refetch()}
          />
        )}
      </div>
    );
  }

  return <TenantSettingsContent vm={vm} settings={vm.query.data} />;
}
