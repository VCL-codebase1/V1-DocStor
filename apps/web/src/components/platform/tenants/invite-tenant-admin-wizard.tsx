'use client';

import { Alert, Form, Input } from 'antd';
import type { FormInstance } from 'antd';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import type { InviteTenantAdminValues } from '@/hooks/platform/use-tenant-detail-controller';

interface InviteTenantAdminWizardProps {
  tenantName: string;
  form: FormInstance<InviteTenantAdminValues>;
  open: boolean;
  step: number;
  confirmed: boolean;
  error: string | null;
  submitting: boolean;
  previewValues: Partial<InviteTenantAdminValues>;
  onStepChange: (step: number) => void;
  onConfirmedChange: (checked: boolean) => void;
  onValidateStep: (stepIdx: number) => Promise<boolean>;
  onCancel: () => void;
  onSubmit: () => Promise<void>;
}

export function InviteTenantAdminWizard({
  tenantName,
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
}: InviteTenantAdminWizardProps) {
  return (
    <Form form={form} layout="vertical" requiredMark={false} preserve>
      <WizardModal
        open={open}
        title="Invite Tenant Administrator"
        currentStep={step}
        onStepChange={onStepChange}
        onValidateStep={onValidateStep}
        onCancel={onCancel}
        onSubmit={onSubmit}
        submitting={submitting}
        submitLabel="Send invitation"
        confirmationText={`I confirm ${previewValues.email || 'this recipient'} is authorised to administer ${tenantName}.`}
        confirmed={confirmed}
        onConfirmedChange={onConfirmedChange}
        steps={[
          {
            key: 'details',
            title: 'Administrator details',
            subtitle: `Invite an administrator for ${tenantName}. They will set their own password and activate their membership privately.`,
            warningText:
              'Never create passwords on behalf of invited administrators. Onboarding links are single-use and email-bound.',
            content: (
              <div>
                <Form.Item
                  label="Full Name"
                  name="displayName"
                  rules={[{ required: true, message: 'Enter administrator name.' }, { min: 2 }]}
                >
                  <Input size="large" placeholder="e.g. Amina Bello" />
                </Form.Item>
                <Form.Item
                  label="Work Email"
                  name="email"
                  rules={[
                    { required: true, message: 'Enter administrator email.' },
                    { type: 'email', message: 'Enter a valid email address.' },
                  ]}
                >
                  <Input size="large" placeholder="admin@organisation.com" />
                </Form.Item>
                <Form.Item label="Optional Welcome Note" name="message">
                  <Input.TextArea rows={2} placeholder="Optional instructions for the invitee" />
                </Form.Item>
              </div>
            ),
          },
          {
            key: 'review',
            title: 'Review & send',
            subtitle: 'Confirm invitation details before dispatching via Docstor Security email.',
            content: (
              <div className="space-y-4">
                {error ? <Alert type="error" showIcon title={error} /> : null}
                <WizardReviewGrid
                  fields={[
                    { label: 'Organisation', value: tenantName },
                    { label: 'Assigned Role', value: 'Tenant Admin (Workspace Admin)' },
                    { label: 'Full Name', value: previewValues.displayName || '—' },
                    { label: 'Work Email', value: previewValues.email || '—' },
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
