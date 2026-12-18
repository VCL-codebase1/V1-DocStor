'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useParams } from 'next/navigation';
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  DeleteOutlined,
  PauseCircleOutlined,
  PlusOutlined,
  SafetyCertificateOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Form,
  Input,
  InputNumber,
  Progress,
  Result,
  Row,
  Skeleton,
  Table,
  Tag,
} from 'antd';
import type { PlatformInvitationItem } from '@v1-docstor/contracts';
import {
  DeliveryStatusTag,
  formatStorageBytes,
  formatUtcTimestamp,
  InvitationAcceptanceTag,
  ReasonConfirmModal,
  TenantStatusTag,
} from '@/components/platform/platform-badges';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import {
  usePlatformInvitations,
  usePlatformMutations,
  usePlatformTenant,
} from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface EditTenantValues {
  displayName: string;
  legalName: string;
  countryCode: string;
  timezone: string;
  locale: string;
  storageQuotaGb: number;
  sessionTimeoutMinutes: number;
  defaultReviewCycleDays: number;
}

interface InviteTenantAdminValues {
  displayName: string;
  email: string;
  message?: string;
}

export default function PlatformTenantDetailPage() {
  const { message } = App.useApp();
  const params = useParams<{ tenantId: string }>();
  const tenantId = params.tenantId;

  const { data: tenant, isLoading, error } = usePlatformTenant(tenantId);
  const { data: invitationsData } = usePlatformInvitations({ tenantId, page: 1, pageSize: 20 });
  const {
    updateTenant,
    transitionTenantStatus,
    inviteTenantAdmin,
    resendInvitation,
    revokeInvitation,
  } = usePlatformMutations();

  const [lifecycleModal, setLifecycleModal] = useState<'suspend' | 'reactivate' | 'archive' | null>(
    null,
  );
  const [revokeInviteId, setRevokeInviteId] = useState<string | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteStep, setInviteStep] = useState(0);
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteValues, setInviteValues] = useState<InviteTenantAdminValues>({
    displayName: '',
    email: '',
    message: '',
  });
  const [inviteForm] = Form.useForm<InviteTenantAdminValues>();

  if (isLoading) {
    return <Skeleton active paragraph={{ rows: 8 }} />;
  }

  if (error || !tenant) {
    return (
      <Result
        status="404"
        title="Tenant not found"
        subTitle={error instanceof Error ? error.message : 'Unable to locate this tenant.'}
        extra={
          <Link href="/platform/tenants">
            <Button>Back to Tenants</Button>
          </Link>
        }
      />
    );
  }

  const quotaBytes = Number(tenant.allocatedQuotaBytes);
  const usedBytes = Number(tenant.usedBytes);
  const quotaGb = Math.max(1, Math.round(quotaBytes / (1024 * 1024 * 1024)));
  const usedPct = quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

  const handleEditSave = async (values: EditTenantValues) => {
    try {
      await updateTenant.mutateAsync({ tenantId, payload: values });
      message.success('Tenant configuration updated.');
    } catch (err) {
      message.error(err instanceof ApiRequestError ? err.message : 'Update failed.');
    }
  };

  const handleLifecycleConfirm = async (reason: string) => {
    if (!lifecycleModal) return;
    try {
      await transitionTenantStatus.mutateAsync({ tenantId, action: lifecycleModal, reason });
      setLifecycleModal(null);
      message.success(`Tenant status transitioned (${lifecycleModal}).`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      message.error(err instanceof ApiRequestError ? err.message : 'Action failed.');
    }
  };

  const handleValidateInviteStep = async (stepIdx: number): Promise<boolean> => {
    setInviteError(null);
    if (stepIdx === 0) {
      try {
        const vals = await inviteForm.validateFields();
        setInviteValues(vals);
        return true;
      } catch {
        return false;
      }
    }
    return true;
  };

  const handleInviteSubmit = async () => {
    setInviteError(null);
    try {
      const res = await inviteTenantAdmin.mutateAsync({
        tenantId,
        payload: {
          displayName: inviteValues.displayName.trim(),
          email: inviteValues.email.trim().toLowerCase(),
          message: inviteValues.message?.trim() || undefined,
        },
      });
      setInviteOpen(false);
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Tenant Administrator invitation dispatched.');
      } else {
        message.warning(
          `Invitation saved, but email status is "${res.deliveryStatus}": ${res.deliveryError ?? ''}`,
        );
      }
    } catch (err) {
      setInviteError(err instanceof ApiRequestError ? err.message : 'Unable to send invitation.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/platform/tenants"
            className="mb-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-[#764E01]"
          >
            <ArrowLeftOutlined /> All Tenants
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="m-0 text-[24px] font-bold tracking-[-0.02em] text-[#29251F]">
              {tenant.displayName}
            </h1>
            <TenantStatusTag status={tenant.status} />
            {tenant.isDemoFixture ? <Tag>Synthetic Demo</Tag> : null}
          </div>
          <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
            {tenant.legalName} · Slug: <code>{tenant.slug}</code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon={<PlusOutlined />}
            onClick={() => {
              inviteForm.resetFields();
              setInviteValues({ displayName: '', email: '', message: '' });
              setInviteStep(0);
              setInviteConfirmed(false);
              setInviteError(null);
              setInviteOpen(true);
            }}
          >
            Invite Tenant Admin
          </Button>
          {tenant.status === 'active' || tenant.status === 'provisioning' ? (
            <Button
              danger
              icon={<PauseCircleOutlined />}
              onClick={() => setLifecycleModal('suspend')}
            >
              Suspend
            </Button>
          ) : null}
          {tenant.status === 'suspended' ? (
            <Button
              type="primary"
              icon={<CheckCircleOutlined />}
              onClick={() => setLifecycleModal('reactivate')}
              style={{
                backgroundColor: BRAND_COLORS.brownPrimary,
                borderColor: BRAND_COLORS.brownPrimary,
              }}
            >
              Reactivate
            </Button>
          ) : null}
          {tenant.status !== 'archived' ? (
            <Button icon={<DeleteOutlined />} onClick={() => setLifecycleModal('archive')}>
              Archive
            </Button>
          ) : null}
        </div>
      </div>

      <Alert
        type="info"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="Customer Data Boundary"
        description="Platform management inspects tenant lifecycle metadata, storage quotas, and administrator invitations only. Tenant documents and internal records remain strictly inaccessible."
      />

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card title="Governance Summary & Quota" className="h-full border-[#E8E4DD]">
            <Descriptions column={1} size="small" bordered>
              <Descriptions.Item label="Tenant Type">{tenant.tenantType}</Descriptions.Item>
              <Descriptions.Item label="Jurisdiction">
                {tenant.countryCode} · {tenant.timezone} ({tenant.locale})
              </Descriptions.Item>
              <Descriptions.Item label="Active Members">
                {tenant.activeMemberCount}
              </Descriptions.Item>
              <Descriptions.Item label="Pending Invites">
                {tenant.pendingAdminInvitations}
              </Descriptions.Item>
              <Descriptions.Item label="MFA Enforcement">
                {tenant.mfaRequired ? 'Required' : 'Optional'}
              </Descriptions.Item>
              <Descriptions.Item label="Created">
                {formatUtcTimestamp(tenant.createdAt)}
              </Descriptions.Item>
            </Descriptions>

            <div className="mt-5 rounded-xl border border-[#E8E4DD] bg-[#FCF9F2] p-4">
              <div className="flex justify-between text-[13px] font-semibold text-[#29251F]">
                <span>Storage Allocation</span>
                <span>
                  {formatStorageBytes(tenant.usedBytes)} /{' '}
                  {formatStorageBytes(tenant.allocatedQuotaBytes)}
                </span>
              </div>
              <Progress
                percent={usedPct}
                strokeColor={BRAND_COLORS.brownPrimary}
                className="mt-2 mb-0"
              />
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={14}>
          <Card title="Edit Tenant Configuration" className="h-full border-[#E8E4DD]">
            <Form<EditTenantValues>
              layout="vertical"
              requiredMark={false}
              initialValues={{
                displayName: tenant.displayName,
                legalName: tenant.legalName,
                countryCode: tenant.countryCode,
                timezone: tenant.timezone,
                locale: tenant.locale,
                storageQuotaGb: quotaGb,
                sessionTimeoutMinutes: tenant.sessionTimeoutMinutes,
                defaultReviewCycleDays: tenant.defaultReviewCycleDays,
              }}
              onFinish={handleEditSave}
            >
              <Row gutter={16}>
                <Col xs={24} sm={12}>
                  <Form.Item
                    label="Display Name"
                    name="displayName"
                    rules={[{ required: true }, { min: 2 }]}
                  >
                    <Input />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={12}>
                  <Form.Item
                    label="Legal Name"
                    name="legalName"
                    rules={[{ required: true }, { min: 2 }]}
                  >
                    <Input />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    label="Country Code"
                    name="countryCode"
                    rules={[{ required: true }, { len: 2 }]}
                  >
                    <Input maxLength={2} />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item label="Timezone" name="timezone" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item label="Locale" name="locale" rules={[{ required: true }]}>
                    <Input />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    label="Storage Quota (GB)"
                    name="storageQuotaGb"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} max={100000} className="w-full" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    label="Session Timeout (min)"
                    name="sessionTimeoutMinutes"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={15} max={1440} className="w-full" />
                  </Form.Item>
                </Col>
                <Col xs={24} sm={8}>
                  <Form.Item
                    label="Review Cycle (days)"
                    name="defaultReviewCycleDays"
                    rules={[{ required: true }]}
                  >
                    <InputNumber min={1} max={3650} className="w-full" />
                  </Form.Item>
                </Col>
              </Row>

              <Button
                type="primary"
                htmlType="submit"
                loading={updateTenant.isPending}
                style={{
                  backgroundColor: BRAND_COLORS.brownPrimary,
                  borderColor: BRAND_COLORS.brownPrimary,
                }}
              >
                Save configuration
              </Button>
            </Form>
          </Card>
        </Col>
      </Row>

      <Card title="Tenant Onboarding Invitations" className="border-[#E8E4DD]">
        <Table<PlatformInvitationItem>
          rowKey="id"
          pagination={false}
          dataSource={invitationsData?.items ?? []}
          scroll={{ x: 820 }}
          columns={[
            {
              title: 'Recipient',
              render: (_, row) => (
                <div>
                  <div className="font-semibold text-[#29251F]">
                    {row.invitedDisplayName ?? row.emailNormalized}
                  </div>
                  <div className="text-[12px] text-[#5F5F5F]">{row.emailNormalized}</div>
                </div>
              ),
            },
            { title: 'Role', dataIndex: 'intendedRole' },
            {
              title: 'Acceptance',
              dataIndex: 'status',
              render: (status: string) => <InvitationAcceptanceTag status={status} />,
            },
            {
              title: 'Email Delivery',
              render: (_, row) => (
                <div>
                  <DeliveryStatusTag status={row.deliveryStatus} />
                  {row.deliveryError ? (
                    <div className="mt-1 text-[11px] text-[#B91C1C]">{row.deliveryError}</div>
                  ) : null}
                </div>
              ),
            },
            {
              title: 'Expires',
              dataIndex: 'expiresAt',
              render: (iso: string) => formatUtcTimestamp(iso),
            },
            {
              title: 'Actions',
              render: (_, row) =>
                row.status === 'pending' ? (
                  <div className="flex gap-2">
                    <Button
                      size="small"
                      loading={resendInvitation.isPending}
                      onClick={async () => {
                        try {
                          const r = await resendInvitation.mutateAsync(row.id);
                          message.info(`Resend status: ${r.deliveryStatus}`);
                        } catch (err) {
                          message.error(
                            err instanceof ApiRequestError ? err.message : 'Resend failed.',
                          );
                        }
                      }}
                    >
                      Resend
                    </Button>
                    <Button size="small" danger onClick={() => setRevokeInviteId(row.id)}>
                      Revoke
                    </Button>
                  </div>
                ) : (
                  <span className="text-[12px] text-[#5F5F5F]">Closed</span>
                ),
            },
          ]}
        />
      </Card>

      <ReasonConfirmModal
        open={lifecycleModal !== null}
        title={`${lifecycleModal === 'suspend' ? 'Suspend' : lifecycleModal === 'reactivate' ? 'Reactivate' : 'Archive'} tenant`}
        description={`Confirm lifecycle change for ${tenant.displayName}. This sensitive governance action requires an audit reason and fresh MFA verification.`}
        confirmLabel={
          lifecycleModal === 'suspend'
            ? 'Suspend tenant'
            : lifecycleModal === 'reactivate'
              ? 'Reactivate tenant'
              : 'Archive tenant'
        }
        danger={lifecycleModal === 'suspend' || lifecycleModal === 'archive'}
        loading={transitionTenantStatus.isPending}
        onCancel={() => setLifecycleModal(null)}
        onConfirm={handleLifecycleConfirm}
      />

      <ReasonConfirmModal
        open={revokeInviteId !== null}
        title="Revoke tenant invitation"
        description="Revoking a pending invitation immediately blocks the recipient from onboarding with this invitation."
        confirmLabel="Revoke invitation"
        danger
        loading={revokeInvitation.isPending}
        onCancel={() => setRevokeInviteId(null)}
        onConfirm={async (reason) => {
          if (!revokeInviteId) return;
          await revokeInvitation.mutateAsync({ invitationId: revokeInviteId, reason });
          setRevokeInviteId(null);
          message.success('Invitation revoked.');
        }}
      />

      <WizardModal
        open={inviteOpen}
        title="Invite Tenant Administrator"
        currentStep={inviteStep}
        onStepChange={setInviteStep}
        onValidateStep={handleValidateInviteStep}
        onCancel={() => setInviteOpen(false)}
        onSubmit={handleInviteSubmit}
        submitting={inviteTenantAdmin.isPending}
        submitLabel="Send invitation"
        confirmationText={`I confirm ${inviteValues.email || 'this recipient'} is authorised to administer ${tenant.displayName}.`}
        confirmed={inviteConfirmed}
        onConfirmedChange={setInviteConfirmed}
        steps={[
          {
            key: 'details',
            title: 'Administrator details',
            subtitle: `Invite an administrator for ${tenant.displayName}. They will set their own password and activate their membership privately.`,
            warningText:
              'Never create passwords on behalf of invited administrators. Onboarding links are single-use and email-bound.',
            content: (
              <Form form={inviteForm} layout="vertical" requiredMark={false}>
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
              </Form>
            ),
          },
          {
            key: 'review',
            title: 'Review & send',
            subtitle: 'Confirm invitation details before dispatching via Docstor Security email.',
            content: (
              <div className="space-y-4">
                {inviteError ? <Alert type="error" showIcon title={inviteError} /> : null}
                <WizardReviewGrid
                  fields={[
                    { label: 'Organisation', value: tenant.displayName },
                    { label: 'Assigned Role', value: 'Tenant Admin (Workspace Admin)' },
                    { label: 'Full Name', value: inviteValues.displayName || '—' },
                    { label: 'Work Email', value: inviteValues.email || '—' },
                  ]}
                />
              </div>
            ),
          },
        ]}
      />

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Step-up MFA verified. Retry your action now.');
        }}
      />
    </div>
  );
}
