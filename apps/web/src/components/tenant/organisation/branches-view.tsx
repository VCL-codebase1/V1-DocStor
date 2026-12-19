'use client';

import { useState } from 'react';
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
  BRANCH_TYPES,
  type BranchSummaryItem,
  type CreateBranchInput,
} from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { OrgStatusTag } from '@/components/tenant/tenant-badges';
import { OrganisationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  createBranch,
  fetchBranches,
  fetchCompanies,
  transitionBranchStatus,
} from '@/lib/tenant-api-client';

export function BranchesView() {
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

  const [companyFilter, setCompanyFilter] = useState<string | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [lifecycleTarget, setLifecycleTarget] = useState<{
    branch: BranchSummaryItem;
    action: 'suspend' | 'reactivate' | 'archive';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [form] = Form.useForm<CreateBranchInput>();

  const canCreate = hasPermission('branch:create', 'organisation:manage');
  const canManageLifecycle = hasPermission('branch:manage_lifecycle', 'organisation:manage');

  const companiesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-all-lite'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100 });
    },
  });

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'branches', { page, search, companyFilter }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchBranches(token, tenantId!, {
        page,
        pageSize: 20,
        companyId: companyFilter,
        search: search || undefined,
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (vals: CreateBranchInput) => {
      const token = await getAccessToken();
      return createBranch(token, tenantId!, vals);
    },
    onSuccess: () => {
      message.success('Branch created.');
      setCreateOpen(false);
      form.resetFields();
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to create branch.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (p: {
      id: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await getAccessToken();
      return transitionBranchStatus(token, tenantId!, p.id, p.action, p.reason);
    },
    onSuccess: () => {
      message.success('Branch status updated.');
      setLifecycleTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to update branch status.'),
  });

  const columns: TableColumnsType<BranchSummaryItem> = [
    {
      title: 'Branch',
      key: 'name',
      render: (_, row) => (
        <div>
          <div className="font-semibold text-[#29251F]">{row.name}</div>
          <div className="text-[12px] text-[#5F5F5F]">{row.code}</div>
        </div>
      ),
    },
    { title: 'Company', dataIndex: 'companyName' },
    {
      title: 'Type',
      dataIndex: 'branchType',
      render: (val: string) => val.replace(/_/g, ' '),
    },
    { title: 'Timezone', dataIndex: 'timezone' },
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
          {canManageLifecycle && row.status === 'active' ? (
            <Button
              size="small"
              onClick={() => setLifecycleTarget({ branch: row, action: 'suspend' })}
            >
              Suspend
            </Button>
          ) : null}
          {canManageLifecycle && (row.status === 'suspended' || row.status === 'inactive') ? (
            <Button
              size="small"
              onClick={() => setLifecycleTarget({ branch: row, action: 'reactivate' })}
            >
              Reactivate
            </Button>
          ) : null}
          {canManageLifecycle && row.status !== 'archived' ? (
            <Button
              size="small"
              danger
              onClick={() => setLifecycleTarget({ branch: row, action: 'archive' })}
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
        title="Branches"
        description="Operational offices, laboratories, warehouses and site locations."
        actions={
          canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
              New branch
            </Button>
          ) : null
        }
      />

      <OrganisationTabs />

      <Card className="border-[#E8E4DD]">
        <div className="mb-4 flex flex-wrap gap-3">
          <Select
            allowClear
            placeholder="Filter by company"
            style={{ width: 240 }}
            value={companyFilter}
            onChange={(v) => {
              setCompanyFilter(v);
              setPage(1);
            }}
            options={(companiesQuery.data?.items ?? []).map((c) => ({
              value: c.id,
              label: c.displayName,
            }))}
          />
          <Input
            prefix={<SearchOutlined className="text-[#5F5F5F]" />}
            placeholder="Search branches..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            style={{ width: 260 }}
            allowClear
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
            scroll={{ x: 760 }}
            pagination={{
              current: page,
              pageSize: 20,
              total: query.data?.total ?? 0,
              onChange: (next) => setPage(next),
            }}
          />
        )}
      </Card>

      <Modal
        open={createOpen}
        title="Create branch"
        maskClosable={false}
        keyboard={false}
        onCancel={() => {
          setCreateOpen(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            branchType: 'regional_office',
            timezone: 'Africa/Lagos',
            addressMetadata: {},
          }}
          onFinish={(vals) => createMutation.mutate({ ...vals, addressMetadata: {} })}
        >
          <Form.Item name="companyId" label="Company" rules={[{ required: true }]}>
            <Select
              placeholder="Select company"
              options={(companiesQuery.data?.items ?? [])
                .filter((c) => c.status === 'active')
                .map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
          <Form.Item name="name" label="Branch name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Lagos Head Office" />
          </Form.Item>
          <Form.Item name="code" label="Branch code" rules={[{ required: true }]}>
            <Input placeholder="e.g. LOS-HQ" />
          </Form.Item>
          <Form.Item name="branchType" label="Branch type" rules={[{ required: true }]}>
            <Select
              options={BRANCH_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))}
            />
          </Form.Item>
          <Form.Item name="timezone" label="Timezone" rules={[{ required: true }]}>
            <Input placeholder="Africa/Lagos" />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(lifecycleTarget)}
        title={lifecycleTarget ? `Update ${lifecycleTarget.branch.name}` : ''}
        maskClosable={false}
        keyboard={false}
        onCancel={() => {
          setLifecycleTarget(null);
          setReason('');
        }}
        onOk={() => {
          if (!lifecycleTarget || reason.trim().length < 3) {
            message.warning('Provide a reason (at least 3 characters).');
            return;
          }
          lifecycleMutation.mutate({
            id: lifecycleTarget.branch.id,
            action: lifecycleTarget.action,
            reason: reason.trim(),
          });
        }}
        confirmLoading={lifecycleMutation.isPending}
      >
        <Input.TextArea
          rows={3}
          placeholder="Reason for status change..."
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
