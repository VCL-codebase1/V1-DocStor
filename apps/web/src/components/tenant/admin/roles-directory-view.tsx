'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CopyOutlined, PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Button,
  Card,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  type TableColumnsType,
} from 'antd';
import {
  ROLE_SCOPE_TYPES,
  type CreateRoleInput,
  type DuplicateRoleInput,
  type RoleSummaryItem,
} from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { OrgStatusTag } from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { archiveRole, createRole, duplicateRole, fetchRoles } from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

export function RolesDirectoryView() {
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

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'system' | 'custom'>('all');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [duplicateTarget, setDuplicateTarget] = useState<RoleSummaryItem | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<RoleSummaryItem | null>(null);
  const [reason, setReason] = useState('');

  const [createForm] = Form.useForm<CreateRoleInput>();
  const [duplicateForm] = Form.useForm<DuplicateRoleInput>();

  const canCreate = hasPermission('rbac:role_create', 'rbac:manage');
  const canArchive = hasPermission('rbac:role_update', 'rbac:manage');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'roles', { page, search, typeFilter }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchRoles(token, tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        type: typeFilter,
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: CreateRoleInput) => {
      const token = await getAccessToken();
      return createRole(token, tenantId!, { ...values, permissionCodes: [] });
    },
    onSuccess: () => {
      message.success('Custom role created. Open it to configure permissions.');
      setCreateOpen(false);
      createForm.resetFields();
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to create role.'),
  });

  const duplicateMutation = useMutation({
    mutationFn: async (params: { roleId: string; values: DuplicateRoleInput }) => {
      const token = await getAccessToken();
      return duplicateRole(token, tenantId!, params.roleId, params.values);
    },
    onSuccess: () => {
      message.success('Role duplicated as a custom role.');
      setDuplicateTarget(null);
      duplicateForm.resetFields();
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to duplicate role.'),
  });

  const archiveMutation = useMutation({
    mutationFn: async (params: { roleId: string; reason: string }) => {
      const token = await getAccessToken();
      return archiveRole(token, tenantId!, params.roleId, params.reason);
    },
    onSuccess: () => {
      message.success('Custom role archived.');
      setArchiveTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to archive role.'),
  });

  const columns: TableColumnsType<RoleSummaryItem> = [
    {
      title: 'Role',
      key: 'name',
      render: (_, r) => (
        <div>
          <Link href={`/administration/roles/${r.id}`} className="font-semibold">
            {r.name}
          </Link>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            <code>{r.code}</code>
          </div>
        </div>
      ),
    },
    {
      title: 'Type',
      dataIndex: 'isSystemTemplate',
      width: 140,
      render: (isSystem: boolean) =>
        isSystem ? <Tag color="gold">System template</Tag> : <Tag color="blue">Custom</Tag>,
    },
    {
      title: 'Allowed scopes',
      dataIndex: 'allowedScopes',
      render: (scopes: string[]) => (
        <Space size={4} wrap>
          {scopes.map((s) => (
            <Tag key={s}>{s}</Tag>
          ))}
        </Space>
      ),
    },
    {
      title: 'Permissions',
      dataIndex: 'permissionCount',
      width: 110,
      align: 'right',
    },
    {
      title: 'Assignments',
      dataIndex: 'activeAssignmentCount',
      width: 110,
      align: 'right',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (s: string) => <OrgStatusTag status={s} />,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 240,
      render: (_, r) => (
        <Space size="small" wrap>
          <Link href={`/administration/roles/${r.id}`}>
            <Button size="small">{r.isSystemTemplate ? 'Inspect' : 'Edit'}</Button>
          </Link>
          {canCreate ? (
            <Button
              size="small"
              icon={<CopyOutlined />}
              onClick={() => {
                setDuplicateTarget(r);
                duplicateForm.setFieldsValue({
                  name: `${r.name} Copy`,
                  code: `${r.code}_copy`,
                  description: r.description ?? undefined,
                });
              }}
            >
              Duplicate
            </Button>
          ) : null}
          {canArchive && !r.isSystemTemplate && r.status === 'active' ? (
            <Button
              size="small"
              danger
              onClick={() => {
                setArchiveTarget(r);
                setReason('');
              }}
            >
              Archive
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roles & Permissions"
        description="System role templates are protected from direct edits; duplicate any template to create a custom tenant role."
        actions={
          canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
              New custom role
            </Button>
          ) : null
        }
      />

      <AdministrationTabs />

      <Card style={{ borderColor: UI_COLORS.border }}>
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Search roles by name or code..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            value={typeFilter}
            onChange={(v) => {
              setTypeFilter(v);
              setPage(1);
            }}
            className="w-full sm:w-44"
            options={[
              { value: 'all', label: 'All role types' },
              { value: 'system', label: 'System templates' },
              { value: 'custom', label: 'Custom roles' },
            ]}
          />
        </div>

        {query.isError ? (
          <ErrorState
            title="Unable to load roles"
            description={query.error instanceof Error ? query.error.message : 'Unexpected error.'}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <Table<RoleSummaryItem>
            rowKey="id"
            loading={query.isLoading}
            columns={columns}
            dataSource={query.data?.items ?? []}
            scroll={{ x: 860 }}
            size="middle"
            pagination={{
              current: page,
              pageSize: 20,
              total: query.data?.total ?? 0,
              onChange: setPage,
            }}
          />
        )}
      </Card>

      <Modal
        open={createOpen}
        onCancel={() => {
          setCreateOpen(false);
          createForm.resetFields();
        }}
        title="Create custom role"
        maskClosable={false}
        keyboard={false}
        okText="Create role"
        confirmLoading={createMutation.isPending}
        onOk={() => void createForm.submit()}
      >
        <Form
          form={createForm}
          layout="vertical"
          initialValues={{ allowedScopes: ['tenant', 'company'] }}
          onFinish={(values) => createMutation.mutate(values)}
        >
          <Form.Item
            label="Role name"
            name="name"
            rules={[{ required: true, min: 2, message: 'Enter a role name.' }]}
          >
            <Input placeholder="e.g. Regional Compliance Reviewer" />
          </Form.Item>
          <Form.Item
            label="Role code"
            name="code"
            rules={[{ required: true, min: 2, message: 'Enter a unique role code.' }]}
          >
            <Input placeholder="e.g. regional_compliance_reviewer" />
          </Form.Item>
          <Form.Item
            label="Allowed scopes"
            name="allowedScopes"
            rules={[{ required: true, message: 'Select at least one scope.' }]}
          >
            <Select
              mode="multiple"
              options={ROLE_SCOPE_TYPES.map((s) => ({ value: s, label: s }))}
            />
          </Form.Item>
          <Form.Item label="Description" name="description">
            <Input.TextArea rows={3} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={duplicateTarget !== null}
        onCancel={() => {
          setDuplicateTarget(null);
          duplicateForm.resetFields();
        }}
        title={duplicateTarget ? `Duplicate "${duplicateTarget.name}"` : 'Duplicate role'}
        maskClosable={false}
        keyboard={false}
        okText="Create copy"
        confirmLoading={duplicateMutation.isPending}
        onOk={() => void duplicateForm.submit()}
      >
        <Form
          form={duplicateForm}
          layout="vertical"
          onFinish={(values) => {
            if (!duplicateTarget) return;
            duplicateMutation.mutate({ roleId: duplicateTarget.id, values });
          }}
        >
          <Form.Item label="New role name" name="name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item label="New role code" name="code" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item label="Description" name="description">
            <Input.TextArea rows={3} maxLength={500} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={archiveTarget !== null}
        onCancel={() => setArchiveTarget(null)}
        title={archiveTarget ? `Archive "${archiveTarget.name}"` : 'Archive role'}
        maskClosable={false}
        keyboard={false}
        okText="Archive role"
        okButtonProps={{ danger: true, disabled: reason.trim().length < 3 }}
        confirmLoading={archiveMutation.isPending}
        onOk={() => {
          if (!archiveTarget) return;
          archiveMutation.mutate({ roleId: archiveTarget.id, reason: reason.trim() });
        }}
      >
        <p className="text-[13px]" style={{ color: UI_COLORS.textSecondary }}>
          Archiving prevents new assignments of this role. Provide a reason for the audit record.
        </p>
        <Input.TextArea
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Reason for archiving this custom role..."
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
