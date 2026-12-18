'use client';

import { Alert, Form, Input, Select } from 'antd';
import type { FormInstance } from 'antd';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import type { InviteAdminFormValues } from '@/hooks/platform/use-administrators-controller';

interface InvitePlatformAdminWizardProps {
  form: FormInstance<InviteAdminFormValues>;
  open: boolean;
  step: number;
  confirmed: boolean;
  error: string | null;
  submitting: boolean;
  previewValues: Partial<InviteAdminFormValues>;
  onStepChange: (step: number) => void;
  onConfirmedChange: (checked: boolean) => void;
  onValidateStep: (stepIdx: number) => Promise<boolean>;
  onCancel: () => void;
  onSubmit: () => Promise<void>;
}

export function InvitePlatformAdminWizard({
  form,
  open,
  step,
  confirmed,
  error,
  submitting,
  previewValues,
  onStepChange,
  onConfirmedChange,
  onValidateStep,
  onCancel,
  onSubmit,
}: InvitePlatformAdminWizardProps) {
  return (
    <Form
      form={form}
      layout="vertical"
      requiredMark={false}
      preserve
      initialValues={{ platformRole: 'platform_super_admin' }}
    >
      <WizardModal
        open={open}
        title="Invite Platform Administrator"
        currentStep={step}
        onStepChange={onStepChange}
        onValidateStep={onValidateStep}
        onCancel={onCancel}
        onSubmit={onSubmit}
        submitting={submitting}
        submitLabel="Send invitation"
        confirmationText="I confirm this individual is authorised for Platform Super Administrator access and mandatory MFA onboarding."
        confirmed={confirmed}
        onConfirmedChange={onConfirmedChange}
        steps={[
          {
            key: 'details',
            title: 'Administrator details',
            subtitle:
              'Invite an additional Platform Super Administrator. Invitees create their own private password and must enrol TOTP MFA.',
            warningText:
              'Granting platform administration allows lifecycle governance across all customer tenants, while preserving strict document-data boundaries.',
            content: (
              <div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Form.Item label="First Name" name="firstName">
                    <Input size="large" placeholder="First name" />
                  </Form.Item>
                  <Form.Item label="Last Name" name="lastName">
                    <Input size="large" placeholder="Last name" />
                  </Form.Item>
                </div>
                <Form.Item
                  label="Display Name"
                  name="displayName"
                  rules={[{ required: true, message: 'Enter display name.' }, { min: 2 }]}
                >
                  <Input size="large" placeholder="Full display name" />
                </Form.Item>
                <Form.Item
                  label="Work Email"
                  name="email"
                  rules={[
                    { required: true, message: 'Enter work email.' },
                    { type: 'email', message: 'Enter a valid email.' },
                  ]}
                >
                  <Input size="large" placeholder="operator@company.com" />
                </Form.Item>
                <Form.Item label="Platform Role" name="platformRole" rules={[{ required: true }]}>
                  <Select
                    size="large"
                    options={[
                      {
                        value: 'platform_super_admin',
                        label: 'Platform Super Administrator (Active)',
                      },
                      {
                        value: 'platform_support_admin',
                        label: 'Platform Support Admin (Reserved — Inactive)',
                        disabled: true,
                      },
                      {
                        value: 'platform_security_auditor',
                        label: 'Platform Security Auditor (Reserved — Inactive)',
                        disabled: true,
                      },
                    ]}
                  />
                </Form.Item>
                <Form.Item label="Invitation Note (Optional)" name="message">
                  <Input.TextArea rows={2} placeholder="Security context or onboarding note" />
                </Form.Item>
              </div>
            ),
          },
          {
            key: 'review',
            title: 'Review & send',
            subtitle:
              'Verify operator identity and role before dispatching the single-use invitation link.',
            content: (
              <div className="space-y-4">
                {error ? <Alert type="error" showIcon title={error} /> : null}
                <WizardReviewGrid
                  fields={[
                    {
                      label: 'Full Name',
                      value:
                        `${previewValues.firstName || ''} ${previewValues.lastName || ''}`.trim() ||
                        '—',
                    },
                    { label: 'Work Email', value: previewValues.email || '—' },
                    {
                      label: 'Platform Role',
                      value: 'platform_super_admin',
                      secondaryValue: 'Mandatory TOTP MFA (AAL2)',
                    },
                    {
                      label: 'Delivery Channel',
                      value: 'Docstor Security Email',
                      secondaryValue: 'Single-use verified activation link',
                    },
                  ]}
                />
              </div>
            ),
          },
        ]}
      />
    </Form>
  );
}
