'use client';

import { useMemo, useState } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, App, Button, Form, Input, Modal, Select, Space, Tag } from 'antd';
import {
  TENANT_MEMBERSHIP_TYPES,
  type CreateTenantInvitationInput,
  type EmailDeliveryStatus,
  type RoleScopeType,
  type TenantMembershipType,
} from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { WizardModal, WizardReviewGrid } from '@/components/shared/wizard-modal';
import { DeliveryStatusTag } from '@/components/tenant/tenant-badges';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  createTenantInvitation,
  fetchCompanies,
  fetchDepartments,
  fetchRoles,
} from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

interface CompanyDraft {
  key: string;
  companyId?: string;
  departmentId?: string;
  jobTitle?: string;
  isPrimary: boolean;
}

interface RoleDraft {
  key: string;
  roleId?: string;
  scopeType: RoleScopeType;
  companyId?: string;
  departmentId?: string;
}

interface EmployeeInvitationWizardProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function EmployeeInvitationWizard({
  open,
  onClose,
  onSuccess,
}: EmployeeInvitationWizardProps) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { tenantId, userProfileId, getAccessToken, handleApiError, stepUpOpen, setStepUpOpen } =
    useTenantApi();

  const [step, setStep] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [membershipType, setMembershipType] = useState<TenantMembershipType>('employee');
  const [inviteMessage, setInviteMessage] = useState('');
  const [companyDrafts, setCompanyDrafts] = useState<CompanyDraft[]>([]);
  const [roleDrafts, setRoleDrafts] = useState<RoleDraft[]>([
    { key: 'role-0', scopeType: 'tenant' },
  ]);
  const [outcome, setOutcome] = useState<{
    invitationId: string;
    deliveryStatus: EmailDeliveryStatus;
    deliveryError: string | null;
    expiresAt: string;
  } | null>(null);
  const [userForm] = Form.useForm<{
    displayName: string;
    email: string;
    membershipType: TenantMembershipType;
    message?: string;
  }>();

  const companiesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'wizard-companies'],
    enabled: Boolean(tenantId && open),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });

  const departmentsQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'wizard-departments'],
    enabled: Boolean(tenantId && open),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });

  const rolesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'wizard-roles'],
    enabled: Boolean(tenantId && open),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchRoles(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });

  const companies = useMemo(() => companiesQuery.data?.items ?? [], [companiesQuery.data]);
  const departments = useMemo(() => departmentsQuery.data?.items ?? [], [departmentsQuery.data]);
  const roles = useMemo(() => rolesQuery.data?.items ?? [], [rolesQuery.data]);

  const companyMap = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const roleMap = useMemo(() => new Map(roles.map((r) => [r.id, r])), [roles]);

  const resetAll = () => {
    setStep(0);
    setConfirmed(false);
    setDisplayName('');
    setEmail('');
    setMembershipType('employee');
    setInviteMessage('');
    setCompanyDrafts([]);
    setRoleDrafts([{ key: 'role-0', scopeType: 'tenant' }]);
    setOutcome(null);
    userForm.resetFields();
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const inviteMutation = useMutation({
    mutationFn: async (payload: CreateTenantInvitationInput) => {
      const token = await getAccessToken();
      return createTenantInvitation(token, tenantId!, payload);
    },
    onSuccess: (res) => {
      setOutcome(res);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      onSuccess?.();
    },
    onError: (err) => handleApiError(err, 'Unable to create invitation.'),
  });

  const handleValidateStep = async (currentIndex: number): Promise<boolean> => {
    if (currentIndex === 0) {
      try {
        const vals = await userForm.validateFields();
        setDisplayName(vals.displayName.trim());
        setEmail(vals.email.trim().toLowerCase());
        setMembershipType(vals.membershipType);
        setInviteMessage(vals.message?.trim() ?? '');
        return true;
      } catch {
        return false;
      }
    }
    if (currentIndex === 1) {
      for (const d of companyDrafts) {
        if (!d.companyId) {
          message.warning('Select a company for each organisational assignment row or remove it.');
          return false;
        }
      }
      return true;
    }
    if (currentIndex === 2) {
      if (roleDrafts.length === 0) {
        message.warning('Assign at least one role to the invited user.');
        return false;
      }
      for (const r of roleDrafts) {
        if (!r.roleId) {
          message.warning('Select a role for every role assignment row.');
          return false;
        }
        if (r.scopeType === 'company' && !r.companyId) {
          message.warning('Select a company for every company-scoped role.');
          return false;
        }
        if (r.scopeType === 'department' && (!r.companyId || !r.departmentId)) {
          message.warning('Select both a company and department for department-scoped roles.');
          return false;
        }
      }
      return true;
    }
    return true;
  };

  const handleSubmit = async () => {
    const payload: CreateTenantInvitationInput = {
      email,
      displayName,
      membershipType,
      message: inviteMessage || undefined,
      companyAssignments: companyDrafts
        .filter((d): d is CompanyDraft & { companyId: string } => Boolean(d.companyId))
        .map((d, idx) => ({
          companyId: d.companyId,
          departmentId: d.departmentId ?? null,
          jobTitle: d.jobTitle?.trim() || undefined,
          isPrimary: d.isPrimary || idx === 0,
        })),
      roleAssignments: roleDrafts
        .filter((r): r is RoleDraft & { roleId: string } => Boolean(r.roleId))
        .map((r) => ({
          roleId: r.roleId,
          scopeType: r.scopeType,
          companyId: r.scopeType === 'tenant' ? null : (r.companyId ?? null),
          departmentId: r.scopeType === 'department' ? (r.departmentId ?? null) : null,
        })),
    };
    try {
      await inviteMutation.mutateAsync(payload);
    } catch {
      // Handled by inviteMutation.onError via handleApiError.
    }
  };

  const orgSummary =
    companyDrafts.length === 0
      ? 'Tenant-wide (no specific company selected)'
      : companyDrafts
          .map((d) => {
            const cName = d.companyId
              ? (companyMap.get(d.companyId)?.displayName ?? 'Company')
              : '—';
            const dName = d.departmentId ? deptMap.get(d.departmentId)?.name : null;
            return dName ? `${cName} / ${dName}` : cName;
          })
          .join(', ');

  const roleSummary = roleDrafts
    .map((r) => {
      const roleName = r.roleId ? (roleMap.get(r.roleId)?.name ?? 'Role') : '—';
      const target =
        r.scopeType === 'tenant'
          ? 'tenant'
          : r.scopeType === 'company'
            ? `company: ${r.companyId ? (companyMap.get(r.companyId)?.displayName ?? '') : ''}`
            : `department: ${r.departmentId ? (deptMap.get(r.departmentId)?.name ?? '') : ''}`;
      return `${roleName} (${target})`;
    })
    .join(', ');

  const steps = [
    {
      key: 'user',
      title: 'Invite user',
      subtitle: 'Enter identity details and membership classification for the invited user.',
      content: (
        <Form
          form={userForm}
          layout="vertical"
          initialValues={{ membershipType: 'employee' }}
          onValuesChange={(_, all) => {
            if (all.displayName !== undefined) setDisplayName(all.displayName);
            if (all.email !== undefined) setEmail(all.email);
            if (all.membershipType !== undefined) setMembershipType(all.membershipType);
          }}
        >
          <Form.Item
            label="Full name"
            name="displayName"
            rules={[{ required: true, min: 2, message: 'Enter the full name.' }]}
          >
            <Input placeholder="e.g. Amina Bello" />
          </Form.Item>
          <Form.Item
            label="Work email"
            name="email"
            rules={[
              { required: true, message: 'Enter a work email address.' },
              { type: 'email', message: 'Enter a valid email address.' },
            ]}
          >
            <Input placeholder="name@organisation.com" />
          </Form.Item>
          <Form.Item label="Membership type" name="membershipType" rules={[{ required: true }]}>
            <Select
              options={TENANT_MEMBERSHIP_TYPES.map((t) => ({
                value: t,
                label: t.replace(/_/g, ' '),
              }))}
            />
          </Form.Item>
          <Form.Item label="Personal note (optional)" name="message">
            <Input.TextArea
              rows={2}
              maxLength={500}
              placeholder="Included in the invitation email."
            />
          </Form.Item>
        </Form>
      ),
    },
    {
      key: 'org',
      title: 'Organisation assignment',
      subtitle: 'Optionally assign the user to one or more companies and departments.',
      content: (
        <div className="space-y-3">
          {companyDrafts.length === 0 ? (
            <Alert
              type="info"
              showIcon
              title="No company assignment added"
              description="You can proceed without company assignments for tenant-wide members, or add one or more companies below."
            />
          ) : null}

          {companyDrafts.map((draft, idx) => {
            const deptOptions = departments.filter((d) => d.companyId === draft.companyId);
            return (
              <div
                key={draft.key}
                className="space-y-2 rounded-lg border p-3"
                style={{ borderColor: UI_COLORS.border }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold">Assignment {idx + 1}</span>
                  <Button
                    size="small"
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() =>
                      setCompanyDrafts((prev) => prev.filter((item) => item.key !== draft.key))
                    }
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Select
                    placeholder="Select company"
                    value={draft.companyId}
                    onChange={(val) =>
                      setCompanyDrafts((prev) =>
                        prev.map((item) =>
                          item.key === draft.key
                            ? { ...item, companyId: val, departmentId: undefined }
                            : item,
                        ),
                      )
                    }
                    options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
                  />
                  <Select
                    allowClear
                    placeholder="Department (optional)"
                    value={draft.departmentId}
                    disabled={!draft.companyId}
                    onChange={(val) =>
                      setCompanyDrafts((prev) =>
                        prev.map((item) =>
                          item.key === draft.key ? { ...item, departmentId: val } : item,
                        ),
                      )
                    }
                    options={deptOptions.map((d) => ({ value: d.id, label: d.name }))}
                  />
                </div>
                <Input
                  placeholder="Job title (optional)"
                  value={draft.jobTitle}
                  onChange={(e) =>
                    setCompanyDrafts((prev) =>
                      prev.map((item) =>
                        item.key === draft.key ? { ...item, jobTitle: e.target.value } : item,
                      ),
                    )
                  }
                />
              </div>
            );
          })}

          <Button
            icon={<PlusOutlined />}
            onClick={() =>
              setCompanyDrafts((prev) => [
                ...prev,
                { key: `comp-${Date.now()}`, isPrimary: prev.length === 0 },
              ])
            }
          >
            Add company assignment
          </Button>
        </div>
      ),
    },
    {
      key: 'roles',
      title: 'Role & scope assignment',
      subtitle: 'Assign one or more roles strictly within your own delegation authority.',
      content: (
        <div className="space-y-3">
          {roleDrafts.map((draft, idx) => {
            const role = draft.roleId ? roleMap.get(draft.roleId) : undefined;
            const allowedScopes = role?.allowedScopes ?? ['tenant', 'company', 'department'];
            const deptOptions = departments.filter((d) => d.companyId === draft.companyId);
            return (
              <div
                key={draft.key}
                className="space-y-2 rounded-lg border p-3"
                style={{ borderColor: UI_COLORS.border }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[12px] font-semibold">Role {idx + 1}</span>
                  {roleDrafts.length > 1 ? (
                    <Button
                      size="small"
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() =>
                        setRoleDrafts((prev) => prev.filter((item) => item.key !== draft.key))
                      }
                    />
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Select
                    placeholder="Select role"
                    value={draft.roleId}
                    onChange={(val) => {
                      const picked = roleMap.get(val);
                      const defaultScope = picked?.allowedScopes[0] ?? 'tenant';
                      setRoleDrafts((prev) =>
                        prev.map((item) =>
                          item.key === draft.key
                            ? {
                                ...item,
                                roleId: val,
                                scopeType: defaultScope,
                                companyId: undefined,
                                departmentId: undefined,
                              }
                            : item,
                        ),
                      );
                    }}
                    options={roles.map((r) => ({
                      value: r.id,
                      label: `${r.name}${r.isSystemTemplate ? ' (System)' : ''}`,
                    }))}
                  />
                  <Select
                    value={draft.scopeType}
                    onChange={(val: RoleScopeType) =>
                      setRoleDrafts((prev) =>
                        prev.map((item) =>
                          item.key === draft.key
                            ? {
                                ...item,
                                scopeType: val,
                                companyId: undefined,
                                departmentId: undefined,
                              }
                            : item,
                        ),
                      )
                    }
                    options={allowedScopes.map((s) => ({ value: s, label: `${s} scope` }))}
                  />
                </div>
                {draft.scopeType === 'company' || draft.scopeType === 'department' ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Select
                      placeholder="Target company"
                      value={draft.companyId}
                      onChange={(val) =>
                        setRoleDrafts((prev) =>
                          prev.map((item) =>
                            item.key === draft.key
                              ? { ...item, companyId: val, departmentId: undefined }
                              : item,
                          ),
                        )
                      }
                      options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
                    />
                    {draft.scopeType === 'department' ? (
                      <Select
                        placeholder="Target department"
                        value={draft.departmentId}
                        disabled={!draft.companyId}
                        onChange={(val) =>
                          setRoleDrafts((prev) =>
                            prev.map((item) =>
                              item.key === draft.key ? { ...item, departmentId: val } : item,
                            ),
                          )
                        }
                        options={deptOptions.map((d) => ({ value: d.id, label: d.name }))}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}

          <Button
            icon={<PlusOutlined />}
            onClick={() =>
              setRoleDrafts((prev) => [...prev, { key: `role-${Date.now()}`, scopeType: 'tenant' }])
            }
          >
            Add another role
          </Button>
        </div>
      ),
    },
    {
      key: 'review',
      title: 'Review & confirm',
      subtitle:
        'Verify the recipient identity, organisational scope, and assigned roles before sending.',
      warningText:
        'Single-use activation links are verified server-side. Users receiving privileged permissions will be required to enrol TOTP MFA on first sign-in.',
      content: (
        <WizardReviewGrid
          fields={[
            { label: 'Full name', value: displayName || '—' },
            { label: 'Work email', value: email || '—' },
            { label: 'Membership type', value: membershipType.replace(/_/g, ' ') },
            { label: 'Organisation scope', value: orgSummary },
            { label: 'Role assignments', value: roleSummary || '—' },
            { label: 'Delivery channel', value: 'Branded Docstor Email (Resend)' },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <WizardModal
        open={open && outcome === null}
        title="Invite employee"
        steps={steps}
        currentStep={step}
        onStepChange={setStep}
        onCancel={handleClose}
        onValidateStep={handleValidateStep}
        onSubmit={handleSubmit}
        submitting={inviteMutation.isPending}
        submitLabel="Send invitation"
        confirmationText="I confirm this user is authorised to join the tenant with the selected roles and scopes."
        confirmed={confirmed}
        onConfirmedChange={setConfirmed}
        width={640}
      />

      <Modal
        open={open && outcome !== null}
        title="Invitation recorded"
        onCancel={handleClose}
        centered
        maskClosable={false}
        keyboard={false}
        width={540}
        footer={
          <Button type="primary" onClick={handleClose}>
            Done
          </Button>
        }
      >
        {outcome ? (
          <div className="space-y-3 pt-2">
            <Alert
              type={
                outcome.deliveryStatus === 'sent' ||
                outcome.deliveryStatus === 'reconciled_existing_user'
                  ? 'success'
                  : 'warning'
              }
              showIcon
              title={
                outcome.deliveryStatus === 'sent'
                  ? 'Invitation email dispatched'
                  : outcome.deliveryStatus === 'reconciled_existing_user'
                    ? 'Existing account notification processed'
                    : 'Invitation saved — email delivery needs attention'
              }
              description={
                outcome.deliveryError ??
                `Invitation ID: ${outcome.invitationId}. Expires at ${outcome.expiresAt}.`
              }
            />
            <Space wrap>
              <span className="text-[13px]" style={{ color: UI_COLORS.textSecondary }}>
                Delivery status:
              </span>
              <DeliveryStatusTag status={outcome.deliveryStatus} />
              <Tag>{email}</Tag>
            </Space>
          </div>
        ) : null}
      </Modal>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Identity verified. Please retry sending the invitation.');
        }}
      />
    </>
  );
}
