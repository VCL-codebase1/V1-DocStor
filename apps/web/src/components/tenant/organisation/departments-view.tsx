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
import type { CreateDepartmentInput, DepartmentSummaryItem } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { OrgStatusTag } from '@/components/tenant/tenant-badges';
import { OrganisationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  createDepartment,
  fetchCompanies,
  fetchDepartments,
  transitionDepartmentStatus,
} from '@/lib/tenant-api-client';

export function DepartmentsView() {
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
    department: DepartmentSummaryItem;
    action: 'suspend' | 'reactivate' | 'archive';
  } | null>(null);
  const [reason, setReason] = useState('');
  const [form] = Form.useForm<CreateDepartmentInput>();
  const watchedCompanyId = Form.useWatch('companyId', form);

  const canCreate = hasPermission('department:create', 'organisation:manage');
  const canManageLifecycle = hasPermission('department:manage_lifecycle', 'organisation:manage');

  const companiesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-all-lite'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100 });
    },
  });

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'departments', { page, search, companyFilter }],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, {
        page,
        pageSize: 20,
        companyId: companyFilter,
        search: search || undefined,
      });
    },
  });

  const parentCandidatesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'departments-parent', watchedCompanyId],
    enabled: Boolean(tenantId && createOpen && watchedCompanyId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchDepartments(token, tenantId!, {
        page: 1,
        pageSize: 100,
        companyId: watchedCompanyId,
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: async (vals: CreateDepartmentInput) => {
      const token = await getAccessToken();
      return createDepartment(token, tenantId!, vals);
    },
    onSuccess: () => {
      message.success('Department created.');
      setCreateOpen(false);
      form.resetFields();
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to create department.'),
  });

  const lifecycleMutation = useMutation({
    mutationFn: async (p: {
      id: string;
      action: 'suspend' | 'reactivate' | 'archive';
      reason: string;
    }) => {
      const token = await getAccessToken();
      return transitionDepartmentStatus(token, tenantId!, p.id, p.action, p.reason);
    },
    onSuccess: () => {
      message.success('Department status updated.');
      setLifecycleTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
    },
    onError: (err) => handleApiError(err, 'Unable to update department status.'),
  });

  const columns: TableColumnsType<DepartmentSummaryItem> = [
    {
      title: 'Department',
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
      title: 'Parent Department',
      dataIndex: 'parentDepartmentName',
      render: (val: string | null) => val ?? 'Top-level',
    },
    { title: 'Members', dataIndex: 'memberCount' },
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
              onClick={() => setLifecycleTarget({ department: row, action: 'suspend' })}
            >
              Suspend
            </Button>
          ) : null}
          {canManageLifecycle && (row.status === 'suspended' || row.status === 'inactive') ? (
            <Button
              size="small"
              onClick={() => setLifecycleTarget({ department: row, action: 'reactivate' })}
            >
              Reactivate
            </Button>
          ) : null}
          {canManageLifecycle && row.status !== 'archived' ? (
            <Button
              size="small"
              danger
              onClick={() => setLifecycleTarget({ department: row, action: 'archive' })}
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
        title="Departments"
        description="Manage company-scoped hierarchical departments without implicit permission inheritance."
        actions={
          canCreate ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
              New department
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
            placeholder="Search departments..."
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
            scroll={{ x: 780 }}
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
        title="Create department"
        maskClosable={false}
        keyboard={false}
        onCancel={() => {
          setCreateOpen(false);
          form.resetFields();
        }}
        onOk={() => form.submit()}
        confirmLoading={createMutation.isPending}
      >
        <Form form={form} layout="vertical" onFinish={(vals) => createMutation.mutate(vals)}>
          <Form.Item name="companyId" label="Company" rules={[{ required: true }]}>
            <Select
              placeholder="Select company"
              options={(companiesQuery.data?.items ?? [])
                .filter((c) => c.status === 'active')
                .map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
          <Form.Item name="name" label="Department name" rules={[{ required: true }]}>
            <Input placeholder="e.g. Finance" />
          </Form.Item>
          <Form.Item name="code" label="Department code" rules={[{ required: true }]}>
            <Input placeholder="e.g. FIN" />
          </Form.Item>
          <Form.Item name="parentDepartmentId" label="Parent department (optional)">
            <Select
              allowClear
              disabled={!watchedCompanyId}
              placeholder="Top-level department"
              options={(parentCandidatesQuery.data?.items ?? [])
                .filter((d) => d.status !== 'archived')
                .map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }))}
            />
          </Form.Item>
          <Form.Item name="description" label="Description (optional)">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={Boolean(lifecycleTarget)}
        title={lifecycleTarget ? `Update ${lifecycleTarget.department.name}` : ''}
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
            id: lifecycleTarget.department.id,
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
