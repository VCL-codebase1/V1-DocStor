'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, Descriptions, Form, Input, Select } from 'antd';
import { COMPANY_TYPES, type UpdateCompanyInput } from '@v1-docstor/contracts';
import { StepUpMfaModal } from '@/components/platform/step-up-modal';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { formatDateShort, OrgStatusTag } from '@/components/tenant/tenant-badges';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchCompanies, fetchCompany, updateCompany } from '@/lib/tenant-api-client';

export function CompanyDetailView({ companyId }: { companyId: string }) {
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
  const [editing, setEditing] = useState(false);

  const canUpdate = hasPermission('company:update', 'organisation:manage');

  const query = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'company', companyId],
    enabled: Boolean(tenantId && companyId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompany(token, tenantId!, companyId);
    },
  });

  const companiesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-all-lite'],
    enabled: Boolean(tenantId && editing),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100 });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (vals: UpdateCompanyInput) => {
      const token = await getAccessToken();
      return updateCompany(token, tenantId!, companyId, vals);
    },
    onSuccess: () => {
      message.success('Company updated.');
      setEditing(false);
      void queryClient.invalidateQueries({ queryKey: ['tenant', tenantId] });
      void queryClient.invalidateQueries({ queryKey: ['auth-session-context'] });
    },
    onError: (err) => handleApiError(err, 'Unable to update company.'),
  });

  if (query.isLoading) return <LoadingState rows={6} />;
  if (query.isError || !query.data) return <ErrorState onRetry={() => void query.refetch()} />;

  const c = query.data;

  return (
    <div className="space-y-4">
      <Link
        href="/organisation/companies"
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#764E01]"
      >
        <ArrowLeftOutlined /> Back to companies
      </Link>

      <PageHeader
        title={c.displayName}
        description={`${c.companyCode} · ${c.legalName}`}
        actions={
          canUpdate && c.status !== 'archived' ? (
            <Button type="primary" onClick={() => setEditing((v) => !v)}>
              {editing ? 'Cancel editing' : 'Edit company'}
            </Button>
          ) : null
        }
      />

      <Card className="border-[#E8E4DD]">
        <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
          <Descriptions.Item label="Status">
            <OrgStatusTag status={c.status} />
          </Descriptions.Item>
          <Descriptions.Item label="Company Type">
            {c.companyType.replace(/_/g, ' ')}
          </Descriptions.Item>
          <Descriptions.Item label="Parent Company">
            {c.parentCompanyName ?? 'Root entity'}
          </Descriptions.Item>
          <Descriptions.Item label="Jurisdiction">
            {c.countryCode} · {c.timezone}
          </Descriptions.Item>
          <Descriptions.Item label="Departments">{c.departmentCount}</Descriptions.Item>
          <Descriptions.Item label="Branches">{c.branchCount}</Descriptions.Item>
          <Descriptions.Item label="Active Members">{c.activeMemberCount}</Descriptions.Item>
          <Descriptions.Item label="Created">{formatDateShort(c.createdAt)}</Descriptions.Item>
          <Descriptions.Item label="Description" span={2}>
            {c.description ?? '—'}
          </Descriptions.Item>
        </Descriptions>
      </Card>

      {editing ? (
        <Card title="Edit company metadata" className="border-[#E8E4DD]">
          <Form<UpdateCompanyInput>
            layout="vertical"
            initialValues={{
              displayName: c.displayName,
              legalName: c.legalName,
              companyCode: c.companyCode,
              companyType: c.companyType,
              parentCompanyId: c.parentCompanyId,
              countryCode: c.countryCode,
              timezone: c.timezone,
              description: c.description ?? '',
            }}
            onFinish={(vals) => updateMutation.mutate(vals)}
          >
            <div className="grid gap-3 md:grid-cols-2">
              <Form.Item name="displayName" label="Display name" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item name="legalName" label="Legal name" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item name="companyCode" label="Company code" rules={[{ required: true }]}>
                <Input />
              </Form.Item>
              <Form.Item name="companyType" label="Company type">
                <Select
                  options={COMPANY_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))}
                />
              </Form.Item>
              <Form.Item name="parentCompanyId" label="Parent company">
                <Select
                  allowClear
                  placeholder="None (root entity)"
                  options={(companiesQuery.data?.items ?? [])
                    .filter((item) => item.id !== c.id && item.status !== 'archived')
                    .map((item) => ({
                      value: item.id,
                      label: `${item.displayName} (${item.companyCode})`,
                    }))}
                />
              </Form.Item>
              <Form.Item name="timezone" label="Timezone">
                <Input />
              </Form.Item>
            </div>
            <Form.Item name="description" label="Description">
              <Input.TextArea rows={2} />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              icon={<SaveOutlined />}
              loading={updateMutation.isPending}
            >
              Save changes
            </Button>
          </Form>
        </Card>
      ) : null}

      <StepUpMfaModal
        open={stepUpOpen}
        onCancel={() => setStepUpOpen(false)}
        onVerified={() => setStepUpOpen(false)}
      />
    </div>
  );
}
