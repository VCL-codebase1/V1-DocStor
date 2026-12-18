'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { EyeOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Progress,
  Row,
  Select,
  Spin,
  Switch,
  Table,
  Tag,
} from 'antd';
import {
  TENANT_LIFECYCLE_STATUSES,
  TENANT_TYPES,
  type CreateTenantInput,
  type TenantSummaryItem,
} from '@v1-docstor/contracts';
import {
  formatStorageBytes,
  formatUtcTimestamp,
  TenantStatusTag,
} from '@/components/platform/platform-badges';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import {
  usePlatformMutations,
  usePlatformSettings,
  usePlatformTenants,
} from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface TenantWizardValues {
  displayName: string;
  legalName: string;
  slug: string;
  tenantType: CreateTenantInput['tenantType'];
  countryCode: string;
  timezone: string;
  locale: string;
  storageQuotaGb: number;
  mfaRequired: boolean;
  sessionTimeoutMinutes: number;
  defaultReviewCycleDays: number;
  includeInitialAdmin: boolean;
  initialAdminName?: string;
  initialAdminEmail?: string;
  initialAdminMessage?: string;
}

function slugifyName(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function PlatformTenantsContent() {
  const { message } = App.useApp();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);

  const [wizardOpen, setWizardOpen] = useState(() => searchParams.get('create') === '1');
  const [wizardStep, setWizardStep] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [form] = Form.useForm<TenantWizardValues>();
  const includeInitialAdmin = Form.useWatch('includeInitialAdmin', form) ?? true;
  const watchedValues = Form.useWatch([], form);

  const { data: settings } = usePlatformSettings();
  const { data, isLoading } = usePlatformTenants({
    page,
    pageSize,
    search: search.trim() || undefined,
    status: statusFilter as (typeof TENANT_LIFECYCLE_STATUSES)[number] | undefined,
  });
  const { createTenant } = usePlatformMutations();

  const openWizard = () => {
    setWizardError(null);
    setWizardStep(0);
    setConfirmed(false);
    setSlugTouched(false);
    form.setFieldsValue({
      displayName: '',
      legalName: '',
      slug: '',
      tenantType: 'enterprise',
      countryCode: 'NG',
      timezone: 'Africa/Lagos',
      locale: 'en-GB',
      storageQuotaGb: settings?.defaultTenantQuotaGb ?? 50,
      mfaRequired: true,
      sessionTimeoutMinutes: 480,
      defaultReviewCycleDays: 365,
      includeInitialAdmin: true,
      initialAdminName: '',
      initialAdminEmail: '',
      initialAdminMessage: '',
    });
    setWizardOpen(true);
  };

  const handleValidateStep = async (stepIndex: number): Promise<boolean> => {
    setWizardError(null);
    try {
      if (stepIndex === 0) {
        await form.validateFields(['displayName', 'legalName', 'slug', 'tenantType']);
      } else if (stepIndex === 1) {
        await form.validateFields(['countryCode', 'timezone', 'locale', 'storageQuotaGb']);
      } else if (stepIndex === 2) {
        const fields: Array<keyof TenantWizardValues> = [
          'sessionTimeoutMinutes',
          'defaultReviewCycleDays',
        ];
        if (form.getFieldValue('includeInitialAdmin')) {
          fields.push('initialAdminName', 'initialAdminEmail');
        }
        await form.validateFields(fields);
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleCreateTenantSubmit = async () => {
    setWizardError(null);
    const values = form.getFieldsValue(true) as TenantWizardValues;
    const payload: CreateTenantInput = {
      displayName: values.displayName.trim(),
      legalName: values.legalName.trim(),
      slug: values.slug.trim().toLowerCase(),
      tenantType: values.tenantType,
      countryCode: values.countryCode.trim().toUpperCase(),
      timezone: values.timezone.trim(),
      locale: values.locale.trim(),
      storageQuotaGb: Number(values.storageQuotaGb ?? 50),
      mfaRequired: Boolean(values.mfaRequired),
      sessionTimeoutMinutes: Number(values.sessionTimeoutMinutes ?? 480),
      defaultReviewCycleDays: Number(values.defaultReviewCycleDays ?? 365),
      primaryBrandColor: BRAND_COLORS.brownPrimary,
      secondaryBrandColor: BRAND_COLORS.sunsetYellow,
      ...(values.includeInitialAdmin && values.initialAdminEmail
        ? {
            initialAdmin: {
              email: values.initialAdminEmail.trim().toLowerCase(),
              displayName: (values.initialAdminName ?? '').trim(),
              message: values.initialAdminMessage?.trim() || undefined,
            },
          }
        : {}),
    };

    try {
      const result = await createTenant.mutateAsync(payload);
      setWizardOpen(false);
      if (result.initialInvitation) {
        if (
          result.initialInvitation.deliveryStatus === 'sent' ||
          result.initialInvitation.deliveryStatus === 'reconciled_existing_user'
        ) {
          message.success(
            `Tenant "${result.tenant.displayName}" provisioned and administrator invitation sent.`,
          );
        } else {
          message.warning(
            `Tenant "${result.tenant.displayName}" provisioned, but invitation email status is "${result.initialInvitation.deliveryStatus}": ${result.initialInvitation.deliveryError ?? 'Retry from Invitations.'}`,
          );
        }
      } else {
        message.success(`Tenant "${result.tenant.displayName}" provisioned.`);
      }
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'Unable to provision tenant right now.';
      setWizardError(msg);
    }
  };

  const reviewValues = (watchedValues ?? form.getFieldsValue(true)) as Partial<TenantWizardValues>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F]">
            Tenant Directory &amp; Provisioning
          </h1>
          <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
            Create isolated customer workspaces, configure storage quotas, and govern tenant
            lifecycles.
          </p>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          size="large"
          onClick={openWizard}
          style={{
            backgroundColor: BRAND_COLORS.brownPrimary,
            borderColor: BRAND_COLORS.brownPrimary,
          }}
        >
          Create Tenant
        </Button>
      </div>

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search by display name, legal name, or slug"
            className="max-w-sm"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="Lifecycle status"
            className="w-44"
            value={statusFilter}
            onChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
            options={TENANT_LIFECYCLE_STATUSES.map((s) => ({
              value: s,
              label: s.replace('_', ' '),
            }))}
          />
        </div>

        <Table<TenantSummaryItem>
          rowKey="id"
          loading={isLoading}
          dataSource={data?.items ?? []}
          scroll={{ x: 960 }}
          pagination={{
            current: page,
            pageSize,
            total: data?.total ?? 0,
            showSizeChanger: true,
            onChange: (nextPage, nextSize) => {
              setPage(nextPage);
              setPageSize(nextSize);
            },
          }}
          columns={[
            {
              title: 'Organisation',
              render: (_, row) => (
                <div>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/platform/tenants/${row.id}`}
                      className="font-semibold text-[#29251F] hover:text-[#764E01]"
                    >
                      {row.displayName}
                    </Link>
                    {row.isDemoFixture ? <Tag color="default">Demo</Tag> : null}
                  </div>
                  <div className="text-[12px] text-[#5F5F5F]">
                    {row.legalName} · <code className="text-[11.5px]">{row.slug}</code>
                  </div>
                </div>
              ),
            },
            {
              title: 'Type & Country',
              render: (_, row) => (
                <div>
                  <div className="text-[13px] text-[#29251F]">
                    {row.tenantType.replace(/_/g, ' ')}
                  </div>
                  <div className="text-[12px] text-[#5F5F5F]">
                    {row.countryCode} · {row.timezone}
                  </div>
                </div>
              ),
            },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (status: string) => <TenantStatusTag status={status} />,
            },
            {
              title: 'Onboarding',
              render: (_, row) => {
                if (row.onboardingStatus === 'active_admin') {
                  return (
                    <Tag color="green">
                      {row.activeMemberCount} active member{row.activeMemberCount === 1 ? '' : 's'}
                    </Tag>
                  );
                }
                if (row.onboardingStatus === 'invitation_pending') {
                  return <Tag color="gold">Admin invite pending</Tag>;
                }
                return <Tag color="default">Unassigned</Tag>;
              },
            },
            {
              title: 'Storage Quota',
              width: 190,
              render: (_, row) => {
                const quota = Number(row.allocatedQuotaBytes);
                const used = Number(row.usedBytes);
                const pct = quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : 0;
                return (
                  <div>
                    <div className="flex justify-between text-[12px] text-[#5F5F5F]">
                      <span>{formatStorageBytes(row.usedBytes)}</span>
                      <span>{formatStorageBytes(row.allocatedQuotaBytes)}</span>
                    </div>
                    <Progress
                      percent={pct}
                      showInfo={false}
                      size="small"
                      strokeColor={BRAND_COLORS.brownPrimary}
                    />
                  </div>
                );
              },
            },
            {
              title: 'Created',
              dataIndex: 'createdAt',
              render: (iso: string) => (
                <span className="text-[12.5px] text-[#5F5F5F]">{formatUtcTimestamp(iso)}</span>
              ),
            },
            {
              title: 'Action',
              width: 110,
              render: (_, row) => (
                <Link href={`/platform/tenants/${row.id}`}>
                  <Button size="small" icon={<EyeOutlined />}>
                    Manage
                  </Button>
                </Link>
              ),
            },
          ]}
        />
      </Card>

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
          onSubmit={handleCreateTenantSubmit}
          submitting={createTenant.isPending}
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
                      onChange={(e) => {
                        if (!slugTouched) {
                          form.setFieldValue('slug', slugifyName(e.target.value));
                        }
                      }}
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
                      <Form.Item label="Enforce MFA" name="mfaRequired" valuePropName="checked">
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
                      <Form.Item
                        name="includeInitialAdmin"
                        valuePropName="checked"
                        className="mb-0"
                      >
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
    </div>
  );
}

export default function PlatformTenantsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spin size="large" />
        </div>
      }
    >
      <PlatformTenantsContent />
    </Suspense>
  );
}
