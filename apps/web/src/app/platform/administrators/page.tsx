'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircleOutlined,
  EyeOutlined,
  PauseCircleOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  StopOutlined,
  UserAddOutlined,
} from '@ant-design/icons';
import {
  Alert,
  App,
  Button,
  Card,
  Descriptions,
  Drawer,
  Form,
  Input,
  Select,
  Spin,
  Table,
  Tag,
} from 'antd';
import type { PlatformAdminItem } from '@v1-docstor/contracts';
import { formatUtcTimestamp, ReasonConfirmModal } from '@/components/platform/platform-badges';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import { usePlatformAdministrators, usePlatformMutations } from '@/hooks/platform/use-platform-api';
import { ApiRequestError } from '@/lib/api-client';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface InviteAdminFormValues {
  firstName?: string;
  lastName?: string;
  displayName: string;
  email: string;
  platformRole: 'platform_super_admin';
  message?: string;
}

function AdminStatusTag({ status }: { status: string }) {
  switch (status) {
    case 'active':
      return <Tag color="green">Active</Tag>;
    case 'suspended':
      return <Tag color="orange">Suspended</Tag>;
    case 'revoked':
      return <Tag color="red">Revoked</Tag>;
    default:
      return <Tag>{status}</Tag>;
  }
}

function PlatformAdministratorsContent() {
  const { message } = App.useApp();
  const searchParams = useSearchParams();

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string | undefined>(undefined);

  const [selectedAdmin, setSelectedAdmin] = useState<PlatformAdminItem | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    admin: PlatformAdminItem;
    action: 'suspend' | 'reactivate' | 'revoke';
  } | null>(null);
  const [stepUpOpen, setStepUpOpen] = useState(false);

  const [inviteOpen, setInviteOpen] = useState(() => searchParams.get('invite') === '1');
  const [inviteStep, setInviteStep] = useState(0);
  const [inviteConfirmed, setInviteConfirmed] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [form] = Form.useForm<InviteAdminFormValues>();
  const watchedValues = Form.useWatch([], form);

  const { data, isLoading } = usePlatformAdministrators({
    page,
    pageSize,
    search: search.trim() || undefined,
    status: statusFilter as 'active' | 'suspended' | 'revoked' | 'expired' | undefined,
  });
  const { invitePlatformAdmin, transitionAdmin } = usePlatformMutations();

  const openInviteWizard = () => {
    form.setFieldsValue({
      firstName: '',
      lastName: '',
      displayName: '',
      email: '',
      platformRole: 'platform_super_admin',
      message: '',
    });
    setInviteStep(0);
    setInviteConfirmed(false);
    setInviteError(null);
    setInviteOpen(true);
  };

  const handleValidateInviteStep = async (stepIdx: number): Promise<boolean> => {
    setInviteError(null);
    if (stepIdx === 0) {
      try {
        await form.validateFields(['displayName', 'email', 'platformRole']);
        return true;
      } catch {
        return false;
      }
    }
    return true;
  };

  const handleInviteSubmit = async () => {
    setInviteError(null);
    const values = form.getFieldsValue(true) as InviteAdminFormValues;
    try {
      const res = await invitePlatformAdmin.mutateAsync({
        email: values.email.trim().toLowerCase(),
        displayName: values.displayName.trim(),
        firstName: values.firstName?.trim() || undefined,
        lastName: values.lastName?.trim() || undefined,
        platformRole: 'platform_super_admin',
        message: values.message?.trim() || undefined,
      });
      setInviteOpen(false);
      if (res.deliveryStatus === 'sent' || res.deliveryStatus === 'reconciled_existing_user') {
        message.success('Platform Super Administrator invitation sent.');
      } else {
        message.warning(
          `Platform invitation recorded, but email delivery status is "${res.deliveryStatus}": ${res.deliveryError ?? ''}`,
        );
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      setInviteError(err instanceof ApiRequestError ? err.message : 'Unable to send invitation.');
    }
  };

  const handleActionConfirm = async (reason: string) => {
    if (!actionTarget) return;
    try {
      await transitionAdmin.mutateAsync({
        assignmentId: actionTarget.admin.assignmentId,
        action: actionTarget.action,
        reason,
      });
      setActionTarget(null);
      setSelectedAdmin(null);
      message.success(`Administrator assignment ${actionTarget.action}ed.`);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === 'STEP_UP_MFA_REQUIRED') {
        setStepUpOpen(true);
        return;
      }
      message.error(err instanceof ApiRequestError ? err.message : 'Operation denied.');
    }
  };

  const previewValues = (watchedValues ??
    form.getFieldsValue(true)) as Partial<InviteAdminFormValues>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="m-0 text-[22px] font-bold tracking-[-0.02em] text-[#29251F]">
            Platform Administrators
          </h1>
          <p className="mt-1 mb-0 text-[13.5px] text-[#5F5F5F]">
            Govern Platform Super Administrator assignments, MFA posture, and last-administrator
            safeguards.
          </p>
        </div>
        <Button
          type="primary"
          size="large"
          icon={<UserAddOutlined />}
          onClick={openInviteWizard}
          style={{
            backgroundColor: BRAND_COLORS.brownPrimary,
            borderColor: BRAND_COLORS.brownPrimary,
          }}
        >
          Invite Platform Admin
        </Button>
      </div>

      <Alert
        type="warning"
        showIcon
        icon={<SafetyCertificateOutlined />}
        title="Mandatory Privilege Safeguards"
        description="Only Platform Super Administrator is active; Support Admin and Security Auditor remain reserved with zero permissions. The last active Platform Super Administrator cannot be suspended or revoked."
      />

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            allowClear
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search by display name"
            className="max-w-xs"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <Select
            allowClear
            placeholder="Assignment status"
            className="w-44"
            value={statusFilter}
            onChange={(v) => {
              setStatusFilter(v);
              setPage(1);
            }}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'revoked', label: 'Revoked' },
            ]}
          />
        </div>

        <Table<PlatformAdminItem>
          rowKey="assignmentId"
          loading={isLoading}
          dataSource={data?.items ?? []}
          scroll={{ x: 860 }}
          pagination={{
            current: page,
            pageSize,
            total: data?.total ?? 0,
            onChange: (nextPage, nextSize) => {
              setPage(nextPage);
              setPageSize(nextSize);
            },
          }}
          columns={[
            {
              title: 'Administrator',
              render: (_, row) => (
                <div>
                  <div className="font-semibold text-[#29251F]">{row.displayName}</div>
                  <div className="text-[12px] text-[#5F5F5F]">
                    {row.email ?? 'Identity verified via Supabase Auth'}
                  </div>
                </div>
              ),
            },
            {
              title: 'Platform Role',
              dataIndex: 'platformRole',
              render: (role: string) => (
                <Tag
                  style={{
                    backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                    color: BRAND_COLORS.sunsetYellowInk,
                    borderColor: BRAND_COLORS.sunsetYellow,
                  }}
                >
                  {role}
                </Tag>
              ),
            },
            {
              title: 'Assignment',
              dataIndex: 'assignmentStatus',
              render: (s: string) => <AdminStatusTag status={s} />,
            },
            {
              title: 'MFA Posture',
              dataIndex: 'mfaEnrolled',
              render: (enrolled: boolean | null) =>
                enrolled === true ? (
                  <Tag color="green">TOTP Verified</Tag>
                ) : enrolled === false ? (
                  <Tag color="orange">Pending TOTP</Tag>
                ) : (
                  <Tag color="default">Unknown</Tag>
                ),
            },
            {
              title: 'Last Sign-In',
              dataIndex: 'lastLoginAt',
              render: (iso: string | null) => (
                <span className="text-[12.5px] text-[#5F5F5F]">{formatUtcTimestamp(iso)}</span>
              ),
            },
            {
              title: 'Actions',
              render: (_, row) => (
                <div className="flex flex-wrap gap-1.5">
                  <Button size="small" icon={<EyeOutlined />} onClick={() => setSelectedAdmin(row)}>
                    Details
                  </Button>
                  {row.assignmentStatus === 'active' ? (
                    <Button
                      size="small"
                      onClick={() => setActionTarget({ admin: row, action: 'suspend' })}
                    >
                      Suspend
                    </Button>
                  ) : null}
                  {row.assignmentStatus === 'suspended' ? (
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => setActionTarget({ admin: row, action: 'reactivate' })}
                      style={{
                        backgroundColor: BRAND_COLORS.brownPrimary,
                        borderColor: BRAND_COLORS.brownPrimary,
                      }}
                    >
                      Reactivate
                    </Button>
                  ) : null}
                  {row.assignmentStatus !== 'revoked' ? (
                    <Button
                      size="small"
                      danger
                      onClick={() => setActionTarget({ admin: row, action: 'revoke' })}
                    >
                      Revoke
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>

      <Drawer
        open={selectedAdmin !== null}
        onClose={() => setSelectedAdmin(null)}
        title={selectedAdmin?.displayName ?? 'Administrator Details'}
        width={480}
      >
        {selectedAdmin ? (
          <div className="space-y-4">
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="Email">
                {selectedAdmin.email ?? 'Unavailable'}
              </Descriptions.Item>
              <Descriptions.Item label="Platform Role">
                <code>{selectedAdmin.platformRole}</code>
              </Descriptions.Item>
              <Descriptions.Item label="Assignment Status">
                <AdminStatusTag status={selectedAdmin.assignmentStatus} />
              </Descriptions.Item>
              <Descriptions.Item label="Account Status">
                {selectedAdmin.accountStatus}
              </Descriptions.Item>
              <Descriptions.Item label="TOTP MFA">
                {selectedAdmin.mfaEnrolled === true
                  ? 'Enrolled & verified'
                  : 'Pending / Unverified'}
              </Descriptions.Item>
              <Descriptions.Item label="Granted">
                {formatUtcTimestamp(selectedAdmin.grantedAt)}
              </Descriptions.Item>
              <Descriptions.Item label="Last Sign-In">
                {formatUtcTimestamp(selectedAdmin.lastLoginAt)}
              </Descriptions.Item>
              {selectedAdmin.revocationReason ? (
                <Descriptions.Item label="Revocation Reason">
                  {selectedAdmin.revocationReason}
                </Descriptions.Item>
              ) : null}
            </Descriptions>

            {selectedAdmin.assignmentStatus !== 'revoked' ? (
              <div className="flex flex-wrap gap-2 pt-2">
                {selectedAdmin.assignmentStatus === 'active' ? (
                  <Button
                    icon={<PauseCircleOutlined />}
                    onClick={() => setActionTarget({ admin: selectedAdmin, action: 'suspend' })}
                  >
                    Suspend assignment
                  </Button>
                ) : (
                  <Button
                    type="primary"
                    icon={<CheckCircleOutlined />}
                    onClick={() => setActionTarget({ admin: selectedAdmin, action: 'reactivate' })}
                    style={{ backgroundColor: BRAND_COLORS.brownPrimary }}
                  >
                    Reactivate assignment
                  </Button>
                )}
                <Button
                  danger
                  icon={<StopOutlined />}
                  onClick={() => setActionTarget({ admin: selectedAdmin, action: 'revoke' })}
                >
                  Revoke assignment
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>

      <ReasonConfirmModal
        open={actionTarget !== null}
        title={`${actionTarget?.action === 'suspend' ? 'Suspend' : actionTarget?.action === 'reactivate' ? 'Reactivate' : 'Revoke'} Platform Administrator`}
        description={`Confirm ${actionTarget?.action} for ${actionTarget?.admin.displayName ?? ''}. This requires fresh AAL2 step-up verification and is immutably audited.`}
        confirmLabel={`Confirm ${actionTarget?.action ?? ''}`}
        danger={actionTarget?.action !== 'reactivate'}
        loading={transitionAdmin.isPending}
        onCancel={() => setActionTarget(null)}
        onConfirm={handleActionConfirm}
      />

      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        preserve
        initialValues={{ platformRole: 'platform_super_admin' }}
      >
        <WizardModal
          open={inviteOpen}
          title="Invite Platform Administrator"
          currentStep={inviteStep}
          onStepChange={setInviteStep}
          onValidateStep={handleValidateInviteStep}
          onCancel={() => setInviteOpen(false)}
          onSubmit={handleInviteSubmit}
          submitting={invitePlatformAdmin.isPending}
          submitLabel="Send invitation"
          confirmationText="I confirm this individual is authorised for Platform Super Administrator access and mandatory MFA onboarding."
          confirmed={inviteConfirmed}
          onConfirmedChange={setInviteConfirmed}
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
                  {inviteError ? <Alert type="error" showIcon title={inviteError} /> : null}
                  <WizardReviewGrid
                    fields={[
                      { label: 'Full Name', value: previewValues.displayName || '—' },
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

export default function PlatformAdministratorsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Spin size="large" />
        </div>
      }
    >
      <PlatformAdministratorsContent />
    </Suspense>
  );
}
