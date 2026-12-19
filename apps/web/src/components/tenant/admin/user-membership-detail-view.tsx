'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftOutlined, PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Card,
  Descriptions,
  Form,
  Input,
  Modal,
  Select,
  Skeleton,
  Space,
  Table,
  Tag,
} from 'antd';
import {
  TENANT_MEMBERSHIP_TYPES,
  type AssignRoleInput,
  type RoleScopeType,
  type UpdateMembershipInput,
} from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { formatDateShort, OrgStatusTag } from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  assignCompanyMembership,
  assignDepartmentMembership,
  assignRole,
  fetchCompanies,
  fetchDepartments,
  fetchMembershipDetail,
  fetchRoles,
  revokeCompanyMembership,
  revokeDepartmentMembership,
  revokeRoleAssignment,
  transitionMembershipStatus,
  updateMembership,
} from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

export function UserMembershipDetailView({ membershipId }: { membershipId: string }) {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const {
    tenantId,
    userProfileId,
    hasPermission,
    getAccessToken,
    handleApiError,
    stepUpOpen,
    setStepUpOpen,
  } = useTenantApi();

  const [metaForm] = Form.useForm<UpdateMembershipInput>();
  const [companyForm] = Form.useForm<{ companyId: string; jobTitle?: string }>();
  const [deptForm] = Form.useForm<{ companyId: string; departmentId: string }>();
  const [roleForm] = Form.useForm<{
    roleId: string;
    scopeType: RoleScopeType;
    companyId?: string;
    departmentId?: string;
  }>();

  const [lifecycleAction, setLifecycleAction] = useState<
    'suspend' | 'reactivate' | 'revoke' | null
  >(null);
  const [reason, setReason] = useState('');
  const [companyModalOpen, setCompanyModalOpen] = useState(false);
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [revokeRoleTarget, setRevokeRoleTarget] = useState<string | null>(null);
  const [selectedDeptCompany, setSelectedDeptCompany] = useState<string | undefined>(undefined);
  const [selectedRoleScope, setSelectedRoleScope] = useState<RoleScopeType>('tenant');
  const [selectedRoleCompany, setSelectedRoleCompany] = useState<string | undefined>(undefined);

  const canUpdate = hasPermission('membership:manage');
  const canAssignScope = hasPermission('membership:assign_scope', 'membership:manage');
  const canManageLifecycle = hasPermission('membership:suspend', 'membership:manage');
  const canAssignRoles = hasPermission('rbac:role_assign', 'rbac:manage');

  const detailQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'membership-detail', membershipId],
    enabled: Boolean(tenantId && membershipId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchMembershipDetail(token, tenantId!, membershipId);
    },
  });

  const companiesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-lite'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });

  const departmentsQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'departments-lite'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });

  const rolesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'roles-lite'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchRoles(token, tenantId!, { page: 1, pageSize: 100, status: 'active' });
    },
  });

  useEffect(() => {
    if (detailQuery.data) {
      metaForm.setFieldsValue({
        membershipType: detailQuery.data.membershipType,
        employeeReference: detailQuery.data.employeeReference ?? undefined,
        jobTitle: detailQuery.data.jobTitle ?? undefined,
      });
    }
  }, [detailQuery.data, metaForm]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
  };

  const updateMetaMutation = useMutation({
    mutationFn: async (values: UpdateMembershipInput) => {
      const token = await getAccessToken();
      return updateMembership(token, tenantId!, membershipId, values);
    },
    onSuccess: () => {
      message.success('Membership details updated.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to update membership.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (params: { action: 'suspend' | 'reactivate' | 'revoke'; reason: string }) => {
      const token = await getAccessToken();
      return transitionMembershipStatus(
        token,
        tenantId!,
        membershipId,
        params.action,
        params.reason,
      );
    },
    onSuccess: () => {
      message.success('Membership status updated.');
      setLifecycleAction(null);
      setReason('');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to update membership status.'),
  });

  const addCompanyMutation = useMutation({
    mutationFn: async (values: { companyId: string; jobTitle?: string }) => {
      const token = await getAccessToken();
      return assignCompanyMembership(token, tenantId!, membershipId, {
        companyId: values.companyId,
        jobTitle: values.jobTitle,
        isPrimary: false,
      });
    },
    onSuccess: () => {
      message.success('Company assigned.');
      setCompanyModalOpen(false);
      companyForm.resetFields();
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to assign company.'),
  });

  const removeCompanyMutation = useMutation({
    mutationFn: async (companyMembershipId: string) => {
      const token = await getAccessToken();
      return revokeCompanyMembership(token, tenantId!, membershipId, companyMembershipId);
    },
    onSuccess: () => {
      message.success('Company assignment revoked.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to revoke company assignment.'),
  });

  const addDeptMutation = useMutation({
    mutationFn: async (values: { companyId: string; departmentId: string }) => {
      const token = await getAccessToken();
      return assignDepartmentMembership(token, tenantId!, membershipId, values);
    },
    onSuccess: () => {
      message.success('Department assigned.');
      setDeptModalOpen(false);
      deptForm.resetFields();
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to assign department.'),
  });

  const removeDeptMutation = useMutation({
    mutationFn: async (departmentMembershipId: string) => {
      const token = await getAccessToken();
      return revokeDepartmentMembership(token, tenantId!, membershipId, departmentMembershipId);
    },
    onSuccess: () => {
      message.success('Department assignment revoked.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to revoke department assignment.'),
  });

  const addRoleMutation = useMutation({
    mutationFn: async (values: AssignRoleInput) => {
      const token = await getAccessToken();
      return assignRole(token, tenantId!, membershipId, values);
    },
    onSuccess: () => {
      message.success('Role assigned.');
      setRoleModalOpen(false);
      roleForm.resetFields();
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to assign role.'),
  });

  const revokeRoleMutation = useMutation({
    mutationFn: async (params: { assignmentId: string; reason: string }) => {
      const token = await getAccessToken();
      return revokeRoleAssignment(
        token,
        tenantId!,
        membershipId,
        params.assignmentId,
        params.reason,
      );
    },
    onSuccess: () => {
      message.success('Role assignment revoked.');
      setRevokeRoleTarget(null);
      setReason('');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to revoke role assignment.'),
  });

  if (detailQuery.isLoading) {
    return (
      <div>
        <AdministrationTabs />
        <Skeleton active paragraph={{ rows: 10 }} />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div>
        <AdministrationTabs />
        <ErrorState
          title="Unable to load member details"
          description={
            detailQuery.error instanceof Error ? detailQuery.error.message : 'Unexpected error.'
          }
          onRetry={() => void detailQuery.refetch()}
        />
      </div>
    );
  }

  const member = detailQuery.data;
  const companies = companiesQuery.data?.items ?? [];
  const departments = departmentsQuery.data?.items ?? [];
  const roles = rolesQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        title={member.displayName}
        description={member.email ?? 'Member account'}
        actions={
          <>
            <Link href="/administration/users">
              <Button icon={<ArrowLeftOutlined />}>Back to users</Button>
            </Link>
            <OrgStatusTag status={member.status} />
            {canManageLifecycle && member.status === 'active' ? (
              <Button
                onClick={() => {
                  setLifecycleAction('suspend');
                  setReason('');
                }}
              >
                Suspend
              </Button>
            ) : null}
            {canManageLifecycle && member.status === 'suspended' ? (
              <Button
                type="primary"
                onClick={() => {
                  setLifecycleAction('reactivate');
                  setReason('');
                }}
              >
                Reactivate
              </Button>
            ) : null}
            {canManageLifecycle && member.status !== 'revoked' ? (
              <Button
                danger
                onClick={() => {
                  setLifecycleAction('revoke');
                  setReason('');
                }}
              >
                Revoke membership
              </Button>
            ) : null}
          </>
        }
      />

      <AdministrationTabs />

      <Card title="Profile & membership details" style={{ borderColor: UI_COLORS.border }}>
        <Descriptions column={{ xs: 1, sm: 2, lg: 3 }} size="small" bordered className="mb-4">
          <Descriptions.Item label="Account status">{member.accountStatus}</Descriptions.Item>
          <Descriptions.Item label="Joined">{formatDateShort(member.joinedAt)}</Descriptions.Item>
          <Descriptions.Item label="Last login">
            {formatDateShort(member.lastLoginAt)}
          </Descriptions.Item>
        </Descriptions>

        <Form
          form={metaForm}
          layout="vertical"
          disabled={!canUpdate}
          onFinish={(values) => updateMetaMutation.mutate(values)}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Form.Item label="Membership type" name="membershipType">
              <Select
                options={TENANT_MEMBERSHIP_TYPES.map((t) => ({
                  value: t,
                  label: t.replace(/_/g, ' '),
                }))}
              />
            </Form.Item>
            <Form.Item label="Employee reference" name="employeeReference">
              <Input placeholder="Optional internal reference" />
            </Form.Item>
            <Form.Item label="Job title" name="jobTitle">
              <Input placeholder="Optional job title" />
            </Form.Item>
          </div>
          {canUpdate ? (
            <Button type="primary" htmlType="submit" loading={updateMetaMutation.isPending}>
              Save metadata
            </Button>
          ) : null}
        </Form>
      </Card>

      <Card
        title="Organisational memberships"
        style={{ borderColor: UI_COLORS.border }}
        extra={
          canAssignScope ? (
            <Space>
              <Button
                size="small"
                icon={<PlusOutlined />}
                onClick={() => setCompanyModalOpen(true)}
              >
                Add company
              </Button>
              <Button size="small" icon={<PlusOutlined />} onClick={() => setDeptModalOpen(true)}>
                Add department
              </Button>
            </Space>
          ) : null
        }
      >
        <div className="space-y-3">
          {member.companyMemberships.length === 0 ? (
            <span style={{ color: UI_COLORS.textSecondary }}>
              No company-level memberships assigned.
            </span>
          ) : (
            member.companyMemberships.map((cm) => (
              <div
                key={cm.id}
                className="rounded-lg border p-3"
                style={{ borderColor: UI_COLORS.border }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold">{cm.companyName}</span>{' '}
                    <code className="text-[12px]">{cm.companyCode}</code>{' '}
                    {cm.isPrimary ? <Tag color="gold">Primary</Tag> : null}
                    <OrgStatusTag status={cm.status} />
                  </div>
                  {canAssignScope && cm.status === 'active' ? (
                    <Button size="small" danger onClick={() => removeCompanyMutation.mutate(cm.id)}>
                      Remove
                    </Button>
                  ) : null}
                </div>
                {cm.departments.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {cm.departments.map((dm) => (
                      <Tag
                        key={dm.id}
                        closable={canAssignScope && dm.status === 'active'}
                        onClose={(e) => {
                          e.preventDefault();
                          removeDeptMutation.mutate(dm.id);
                        }}
                      >
                        {dm.departmentName}
                      </Tag>
                    ))}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </div>
      </Card>

      <Card
        title="Scoped role assignments"
        style={{ borderColor: UI_COLORS.border }}
        extra={
          canAssignRoles ? (
            <Button
              size="small"
              type="primary"
              icon={<PlusOutlined />}
              onClick={() => setRoleModalOpen(true)}
            >
              Assign role
            </Button>
          ) : null
        }
      >
        <Table
          rowKey="id"
          size="small"
          pagination={false}
          scroll={{ x: 700 }}
          dataSource={member.roleAssignments}
          columns={[
            {
              title: 'Role',
              key: 'role',
              render: (_, ra) => (
                <div>
                  <span className="font-semibold">{ra.roleName}</span>
                  <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                    <code>{ra.roleCode}</code>
                  </div>
                </div>
              ),
            },
            {
              title: 'Scope',
              key: 'scope',
              render: (_, ra) => (
                <Space size={4} wrap>
                  <Tag>{ra.scopeType}</Tag>
                  {ra.companyName ? <span>{ra.companyName}</span> : null}
                  {ra.departmentName ? <span>/ {ra.departmentName}</span> : null}
                </Space>
              ),
            },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (s: string) => <OrgStatusTag status={s} />,
            },
            {
              title: 'Granted',
              dataIndex: 'grantedAt',
              render: (v: string) => formatDateShort(v),
            },
            {
              title: 'Action',
              key: 'action',
              render: (_, ra) =>
                canAssignRoles && ra.status === 'active' ? (
                  <Button
                    size="small"
                    danger
                    onClick={() => {
                      setRevokeRoleTarget(ra.id);
                      setReason('');
                    }}
                  >
                    Revoke
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>

      <Modal
        open={lifecycleAction !== null}
        onCancel={() => setLifecycleAction(null)}
        title={`Confirm membership ${lifecycleAction ?? ''}`}
        maskClosable={false}
        keyboard={false}
        okText="Confirm"
        okButtonProps={{
          danger: lifecycleAction !== 'reactivate',
          disabled: reason.trim().length < 3,
        }}
        confirmLoading={lifecycleMutation.isPending}
        onOk={() => {
          if (!lifecycleAction) return;
          lifecycleMutation.mutate({ action: lifecycleAction, reason: reason.trim() });
        }}
      >
        <p className="text-[13px]" style={{ color: UI_COLORS.textSecondary }}>
          Provide a reason for the immutable audit log. The last active eligible Tenant
          Administrator cannot be suspended or revoked.
        </p>
        <Input.TextArea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for this status change..."
        />
      </Modal>

      <Modal
        open={companyModalOpen}
        onCancel={() => setCompanyModalOpen(false)}
        title="Assign company membership"
        maskClosable={false}
        keyboard={false}
        confirmLoading={addCompanyMutation.isPending}
        onOk={() => void companyForm.submit()}
      >
        <Form form={companyForm} layout="vertical" onFinish={(v) => addCompanyMutation.mutate(v)}>
          <Form.Item label="Company" name="companyId" rules={[{ required: true }]}>
            <Select options={companies.map((c) => ({ value: c.id, label: c.displayName }))} />
          </Form.Item>
          <Form.Item label="Job title (optional)" name="jobTitle">
            <Input />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={deptModalOpen}
        onCancel={() => setDeptModalOpen(false)}
        title="Assign department membership"
        maskClosable={false}
        keyboard={false}
        confirmLoading={addDeptMutation.isPending}
        onOk={() => void deptForm.submit()}
      >
        <Form form={deptForm} layout="vertical" onFinish={(v) => addDeptMutation.mutate(v)}>
          <Form.Item label="Company" name="companyId" rules={[{ required: true }]}>
            <Select
              onChange={(val) => {
                setSelectedDeptCompany(val);
                deptForm.setFieldValue('departmentId', undefined);
              }}
              options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
          <Form.Item label="Department" name="departmentId" rules={[{ required: true }]}>
            <Select
              disabled={!selectedDeptCompany}
              options={departments
                .filter((d) => d.companyId === selectedDeptCompany)
                .map((d) => ({ value: d.id, label: d.name }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={roleModalOpen}
        onCancel={() => setRoleModalOpen(false)}
        title="Assign scoped role"
        maskClosable={false}
        keyboard={false}
        confirmLoading={addRoleMutation.isPending}
        onOk={() => void roleForm.submit()}
      >
        <Form
          form={roleForm}
          layout="vertical"
          initialValues={{ scopeType: 'tenant' }}
          onFinish={(v) =>
            addRoleMutation.mutate({
              roleId: v.roleId,
              scopeType: v.scopeType,
              companyId: v.scopeType === 'tenant' ? null : (v.companyId ?? null),
              departmentId: v.scopeType === 'department' ? (v.departmentId ?? null) : null,
            })
          }
        >
          <Form.Item label="Role" name="roleId" rules={[{ required: true }]}>
            <Select
              options={roles.map((r) => ({
                value: r.id,
                label: `${r.name}${r.isSystemTemplate ? ' (System)' : ''}`,
              }))}
            />
          </Form.Item>
          <Form.Item label="Scope type" name="scopeType" rules={[{ required: true }]}>
            <Select
              onChange={(val: RoleScopeType) => {
                setSelectedRoleScope(val);
                roleForm.setFieldsValue({ companyId: undefined, departmentId: undefined });
              }}
              options={[
                { value: 'tenant', label: 'Tenant scope' },
                { value: 'company', label: 'Company scope' },
                { value: 'department', label: 'Department scope' },
              ]}
            />
          </Form.Item>
          {selectedRoleScope !== 'tenant' ? (
            <Form.Item label="Company" name="companyId" rules={[{ required: true }]}>
              <Select
                onChange={(val) => {
                  setSelectedRoleCompany(val);
                  roleForm.setFieldValue('departmentId', undefined);
                }}
                options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
              />
            </Form.Item>
          ) : null}
          {selectedRoleScope === 'department' ? (
            <Form.Item label="Department" name="departmentId" rules={[{ required: true }]}>
              <Select
                disabled={!selectedRoleCompany}
                options={departments
                  .filter((d) => d.companyId === selectedRoleCompany)
                  .map((d) => ({ value: d.id, label: d.name }))}
              />
            </Form.Item>
          ) : null}
        </Form>
      </Modal>

      <Modal
        open={revokeRoleTarget !== null}
        onCancel={() => setRevokeRoleTarget(null)}
        title="Revoke role assignment"
        maskClosable={false}
        keyboard={false}
        okText="Revoke role"
        okButtonProps={{ danger: true, disabled: reason.trim().length < 3 }}
        confirmLoading={revokeRoleMutation.isPending}
        onOk={() => {
          if (!revokeRoleTarget) return;
          revokeRoleMutation.mutate({ assignmentId: revokeRoleTarget, reason: reason.trim() });
        }}
      >
        <Input.TextArea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for revoking this role assignment..."
        />
      </Modal>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => {
          setStepUpOpen(false);
          message.success('Identity verified. Please retry your action.');
        }}
      />
    </div>
  );
}
