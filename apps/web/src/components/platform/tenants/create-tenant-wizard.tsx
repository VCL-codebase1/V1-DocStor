'use client';

import { Alert, Col, Form, Input, InputNumber, Row, Select, Switch } from 'antd';
import { TENANT_TYPES } from '@v1-docstor/contracts';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import type { useCreateTenantWizard } from '@/hooks/platform/use-create-tenant-wizard';

interface CreateTenantWizardProps {
  wizard: ReturnType<typeof useCreateTenantWizard>;
}

export function CreateTenantWizard({ wizard }: CreateTenantWizardProps) {
  const {
    form,
    wizardOpen,
    setWizardOpen,
    wizardStep,
    setWizardStep,
    confirmed,
    setConfirmed,
    setSlugTouched,
    wizardError,
    includeInitialAdmin,
    reviewValues,
    submitting,
    handleDisplayNameChange,
    handleValidateStep,
    handleSubmit,
  } = wizard;

  return (
    <Form
      form={form}
      layout="vertical"
      requiredMark={false}
      preserve
      initialValues={{
        tenantType: 'enterprise',
        countryCode: 'NG',
        timezone: 'Africa/Lagos',
        locale: 'en-GB',
        storageQuotaGb: 50,
        mfaRequired: true,
        sessionTimeoutMinutes: 480,
        defaultReviewCycleDays: 365,
        includeInitialAdmin: true,
      }}
    >
      <WizardModal
        open={wizardOpen}
        title="Provision Tenant"
        currentStep={wizardStep}
        onStepChange={setWizardStep}
        onValidateStep={handleValidateStep}
        onCancel={() => setWizardOpen(false)}
        onSubmit={handleSubmit}
        submitting={submitting}
        submitLabel="Provision tenant"
        confirmationText="I confirm this tenant configuration is accurate and authorised for provisioning on V1-DocStor."
        confirmed={confirmed}
        onConfirmedChange={setConfirmed}
        width={620}
        steps={[
          {
            key: 'identity',
            title: 'Organisation identity',
            subtitle:
              'Provide the tenant organisation names and unique workspace slug used for logical multi-tenant isolation.',
            content: (
              <div>
                <Form.Item
                  label="Display Name"
                  name="displayName"
                  rules={[
                    { required: true, message: 'Enter organisation display name.' },
                    { min: 2, message: 'Display name must be at least 2 characters.' },
                  ]}
                >
                  <Input
                    size="large"
                    placeholder="e.g. Apex Energy Group"
                    onChange={(e) => handleDisplayNameChange(e.target.value)}
                  />
                </Form.Item>

                <Form.Item
                  label="Legal Name"
                  name="legalName"
                  rules={[
                    { required: true, message: 'Enter registered legal name.' },
                    { min: 2, message: 'Legal name must be at least 2 characters.' },
                  ]}
                >
                  <Input size="large" placeholder="e.g. Apex Energy Group Limited" />
                </Form.Item>

                <Row gutter={14}>
                  <Col xs={24} sm={14}>
                    <Form.Item
                      label="Tenant Slug"
                      name="slug"
                      rules={[
                        { required: true, message: 'Enter lowercase slug.' },
                        {
                          pattern: /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
                          message: 'Use lowercase letters, numbers, and hyphens only.',
                        },
                      ]}
                    >
                      <Input
                        size="large"
                        placeholder="apex-energy-group"
                        onChange={() => setSlugTouched(true)}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={10}>
                    <Form.Item label="Tenant Type" name="tenantType" rules={[{ required: true }]}>
                      <Select
                        size="large"
                        options={TENANT_TYPES.map((t) => ({
                          value: t,
                          label: t.replace(/_/g, ' '),
                        }))}
                      />
                    </Form.Item>
                  </Col>
                </Row>
              </div>
            ),
          },
          {
            key: 'regional',
            title: 'Region & storage quota',
            subtitle:
              'Configure jurisdictional country code, primary timezone, and storage quota allocation.',
            content: (
              <Row gutter={14}>
                <Col xs={24} sm={8}>
                  <Form.Item
                    label="Country Code"
                    name="countryCode"
                    rules={[
                      { required: true, message: 'ISO 2-letter code.' },
                      { len: 2, message: 'Exactly 2 characters (e.g. NG, GB).' },
                    ]}
                  >
                    <Input size="large" maxLength={2} placeholder="NG" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={16}>
                  <Form.Item
                    label="Timezone"
                    name="timezone"
                    rules={[{ required: true, message: 'Enter IANA timezone.' }]}
                  >
                    <Input size="large" placeholder="Africa/Lagos" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    label="Locale"
                    name="locale"
                    rules={[{ required: true, message: 'Enter locale (e.g. en-GB).' }]}
                  >
                    <Input size="large" placeholder="en-GB" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    label="Storage Quota (GB)"
                    name="storageQuotaGb"
                    rules={[{ required: true, message: 'Specify storage quota in GB.' }]}
                  >
                    <InputNumber size="large" min={1} max={100000} className="w-full" />
                  </Form.Item>
                </Col>
              </Row>
            ),
          },
          {
            key: 'governance',
            title: 'Governance & initial administrator',
            subtitle:
              'Set baseline session governance and optionally invite the first Workspace Administrator via branded email.',
            warningText:
              'Platform administrators do not gain implicit membership or document access inside newly provisioned tenants.',
            content: (
              <div className="space-y-3">
                <Row gutter={14}>
                  <Col xs={24} sm={8}>
                    <Form.Item
                      label="Enforce MFA"
                      name="mfaRequired"
                      valuePropName="checked"
                      extra="Privileged Workspace Administrators always require MFA even when tenant-wide MFA is disabled."
                    >
                      <Switch />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item
                      label="Session Timeout (min)"
                      name="sessionTimeoutMinutes"
                      rules={[{ required: true }]}
                    >
                      <InputNumber size="large" min={15} max={1440} className="w-full" />
                    </Form.Item>
                  </Col>
                  <Col xs={24} sm={8}>
                    <Form.Item
                      label="Review Cycle (days)"
                      name="defaultReviewCycleDays"
                      rules={[{ required: true }]}
                    >
                      <InputNumber size="large" min={1} max={3650} className="w-full" />
                    </Form.Item>
                  </Col>
                </Row>

                <div className="rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-[13.5px] font-semibold text-[#29251F]">
                      Invite Initial Tenant Administrator now
                    </span>
                    <Form.Item name="includeInitialAdmin" valuePropName="checked" className="mb-0">
                      <Switch />
                    </Form.Item>
                  </div>

                  {includeInitialAdmin ? (
                    <div>
                      <Row gutter={12}>
                        <Col xs={24} sm={12}>
                          <Form.Item
                            label="Administrator Name"
                            name="initialAdminName"
                            rules={[{ required: true, message: 'Enter full name.' }, { min: 2 }]}
                          >
                            <Input placeholder="Full name" />
                          </Form.Item>
                        </Col>
                        <Col xs={24} sm={12}>
                          <Form.Item
                            label="Administrator Email"
                            name="initialAdminEmail"
                            rules={[
                              { required: true, message: 'Enter email address.' },
                              { type: 'email', message: 'Enter valid email.' },
                            ]}
                          >
                            <Input placeholder="admin@organisation.com" />
                          </Form.Item>
                        </Col>
                      </Row>
                      <Form.Item
                        label="Optional Welcome Note"
                        name="initialAdminMessage"
                        className="mb-0"
                      >
                        <Input.TextArea rows={2} placeholder="Welcome instructions (optional)" />
                      </Form.Item>
                    </div>
                  ) : null}
                </div>
              </div>
            ),
          },
          {
            key: 'review',
            title: 'Review & provision',
            subtitle:
              'Verify all provisioning parameters before creating the isolated tenant workspace and system role templates.',
            content: (
              <div className="space-y-4">
                {wizardError ? <Alert type="error" showIcon title={wizardError} /> : null}
                <WizardReviewGrid
                  fields={[
                    { label: 'Display Name', value: reviewValues.displayName || '—' },
                    { label: 'Legal Name', value: reviewValues.legalName || '—' },
                    {
                      label: 'Tenant Slug & Type',
                      value: reviewValues.slug || '—',
                      secondaryValue: reviewValues.tenantType?.replace(/_/g, ' '),
                    },
                    {
                      label: 'Locale & Storage Quota',
                      value: `${reviewValues.storageQuotaGb ?? 50} GB`,
                      secondaryValue: `${reviewValues.countryCode ?? 'NG'} · ${reviewValues.timezone ?? 'Africa/Lagos'}`,
                    },
                    {
                      label: 'Governance Defaults',
                      value: `${reviewValues.mfaRequired ? 'MFA Enforced' : 'MFA Optional'} · ${reviewValues.sessionTimeoutMinutes ?? 480}m session`,
                      secondaryValue: `Review cycle: ${reviewValues.defaultReviewCycleDays ?? 365} days`,
                    },
                    {
                      label: 'Initial Tenant Admin',
                      value:
                        reviewValues.includeInitialAdmin && reviewValues.initialAdminName
                          ? reviewValues.initialAdminName
                          : 'Not invited during setup',
                      secondaryValue:
                        reviewValues.includeInitialAdmin && reviewValues.initialAdminEmail
                          ? reviewValues.initialAdminEmail
                          : undefined,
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
