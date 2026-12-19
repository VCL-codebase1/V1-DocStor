'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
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
  type TableColumnsType,
} from 'antd';
import {
  COMPANY_TYPES,
  type CompanySummaryItem,
  type CreateCompanyInput,
} from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { OrgStatusTag } from '@/components/tenant/tenant-badges';
import { OrganisationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { createCompany, fetchCompanies, transitionCompanyStatus } from '@/lib/tenant-api-client';

export function CompaniesView() {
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
  const [status, setStatus] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    company: CompanySummaryItem;
    action: 'suspend' | 'reactivate' | 'archive';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [form] = Form.useForm<CreateCompanyInput>();

  const canCreate = hasPermission('company:create', 'organisation:manage');
  const canManageLifecycle = hasPermission('company:manage_lifecycle', 'organisation:manage');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies', { page, search, status }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, {
        page,
        pageSize: 15,
        search: search || undefined,
        status: status as 'active' | 'suspended' | 'inactive' | 'archived' | undefined,
      });
    },
  });

  const allCompaniesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-all-lite'],
    enabled: Boolean(tenantId && createOpen),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100 });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: CreateCompanyInput) => {
      const token = await getAccessToken();
      return createCompany(token, tenantId!, values);
    },
    onSuccess: () => {
      message.success('Company created.');
      setCreateOpen(false);
      form.resetFields();
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to create company.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (params: {
      companyId: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await getAccessToken();
      return transitionCompanyStatus(
        token,
        tenantId!,
        params.companyId,
        params.action,
        params.reason,
      );
    },
    onSuccess: () => {
      message.success('Company status updated.');
      setLifecycleTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to update company status.'),
  });

  const columns: TableColumnsType<CompanySummaryItem> = [
    {
      title: 'Company',
      key: 'name',
      render: (_, row) => (
        <div>
          <Link
            href={`/organisation/companies/${row.id}`}
            className="font-semibold text-[#764E01] hover:underline"
          >
            {row.displayName}
          </Link>
          <div className="text-[12px] text-[#5F5F5F]">
            {row.companyCode} · {row.legalName}
          </div>
        </div>
      ),
    },
    {
      title: 'Parent Company',
      dataIndex: 'parentCompanyName',
      render: (val: string | null) => val ?? 'Root entity',
    },
    {
      title: 'Type',
      dataIndex: 'companyType',
      render: (val: string) => val.replace(/_/g, ' '),
    },
    {
      title: 'Structure',
      key: 'structure',
      render: (_, row) => (
        <span className="text-[12.5px] text-[#5F5F5F]">
          {row.departmentCount} depts · {row.branchCount} branches · {row.activeMemberCount} members
        </span>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      render: (val: string) => <OrgStatusTag status={val} />,
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, row) => (
        <Space size="small">
          <Link href={`/organisation/companies/${row.id}`}>
            <Button size="small">View</Button>
          </Link>
          {canManageLifecycle && row.status === 'active' ? (
            <Button
              size="small"
              onClick={() => setLifecycleTarget({ company: row, action: 'suspend' })}
            >
              Suspend
            </Button>
          ) : null}
          {canManageLifecycle && (row.status === 'suspended' || row.status === 'inactive') ? (
            <Button
              size="small"
              onClick={() => setLifecycleTarget({ company: row, action: 'reactivate' })}
            >
              Reactivate
            </Button>
          ) : null}
          {canManageLifecycle && row.status !== 'archived' ? (
            <Button
              size="small"
              danger
              onClick={() => setLifecycleTarget({ company: row, action: 'archive' })}
            >
              Archive
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Organisation"
        description="Manage companies, subsidiary hierarchies, departments and operational branches."
        actions={
          canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
              New company
            </Button>
          ) : null
        }
      />

      <OrganisationTabs />

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search companies by name or code..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ width: 280 }}
            allowClear
          />
          <Select
            placeholder="Status"
            allowClear
            style={{ width: 160 }}
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'suspended', label: 'Suspended' },
              { value: 'inactive', label: 'Inactive' },
              { value: 'archived', label: 'Archived' },
            ]}
          />
        </div>

        {query.isError ? (
          <ErrorState onRetry={() => void query.refetch()} />
        ) : (
          <Table
            rowKey="id"
            loading={query.isLoading}
            columns={columns}
            dataSource={query.data?.items ?? []}
            scroll={{ x: 860 }}
            pagination={{
              current: page,
              pageSize: 15,
              total: query.data?.total ?? 0,
              onChange: (next) => setPage(next),
            }}
          />
        )}
      </Card>

      <Modal
        open={createOpen}
        title="Create company"
        maskClosable={false}
        keyboard={false}
        onCancel={() => {
          setCreateOpen(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        okText="Create company"
        confirmLoading={createMutation.isPending}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            companyType: 'operating_company',
            countryCode: 'NG',
            timezone: 'Africa/Lagos',
          }}
          onFinish={(vals) => createMutation.mutate(vals)}
        >
          <Form.Item name="displayName" label="Display name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Acme Energy Limited" />
          </Form.Item>
          <Form.Item name="legalName" label="Legal name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Acme Energy Limited" />
          </Form.Item>
          <Form.Item
            name="companyCode"
            label="Company code"
            rules={[{ required: true }]}
            extra="2–32 characters, uppercase alphanumeric, hyphens or underscores."
          >
            <Input placeholder="e.g. ACME_EN" />
          </Form.Item>
          <Form.Item name="companyType" label="Company type" rules={[{ required: true }]}>
            <Select
              options={COMPANY_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))}
            />
          </Form.Item>
          <Form.Item name="parentCompanyId" label="Parent company (optional)">
            <Select
              allowClear
              placeholder="None (root entity)"
              options={(allCompaniesQuery.data?.items ?? [])
                .filter((c) => c.status !== 'archived')
                .map((c) => ({ value: c.id, label: `${c.displayName} (${c.companyCode})` }))}
            />
          </Form.Item>
          <div className="grid grid-cols-2 gap-3">
            <Form.Item name="countryCode" label="Country code (ISO-2)" rules={[{ required: true }]}>
              <Input maxLength={2} placeholder="NG" />
            </Form.Item>
            <Form.Item name="timezone" label="Timezone" rules={[{ required: true }]}>
              <Input placeholder="Africa/Lagos" />
            </Form.Item>
          </div>
          <Form.Item name="description" label="Description (optional)">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(lifecycleTarget)}
        title={
          lifecycleTarget
            ? `${lifecycleTarget.action.charAt(0).toUpperCase() + lifecycleTarget.action.slice(1)} ${lifecycleTarget.company.displayName}`
            : ''
        }
        maskClosable={false}
        keyboard={false}
        onCancel={() => {
          setLifecycleTarget(null);
          setReason('');
        }}
        onOk={() => {
          if (!lifecycleTarget || reason.trim().length < 3) {
            message.warning('Provide a clear reason (at least 3 characters).');
            return;
          }
          lifecycleMutation.mutate({
            companyId: lifecycleTarget.company.id,
            action: lifecycleTarget.action,
            reason: reason.trim(),
          });
        }}
        okButtonProps={{ danger: lifecycleTarget?.action === 'archive' }}
        confirmLoading={lifecycleMutation.isPending}
      >
        <p className="mb-3 text-[13px] text-[#5F5F5F]">
          Historical memberships, roles, and audit records are always preserved.
        </p>
        <Input.TextArea
          rows={3}
          placeholder="Enter reason for this status change..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Modal>

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => setStepUpOpen(false)}
      />
    </div>
  );
}
