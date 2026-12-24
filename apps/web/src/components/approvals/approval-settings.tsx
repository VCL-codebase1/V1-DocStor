'use client';
import { useState } from 'react';
import { Alert, Button, Card, Table, Tabs, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import {
  formatAuthorityLevel,
  type ApprovalAuthority,
  type ApprovalRule,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { useApprovalSettings } from '@/hooks/documents/use-approvals';
import { PageHeader } from '@/components/shared/page-header';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import { LoadingState, ErrorState } from '@/components/shared/state-feedback';
import { useCompaniesLite } from '@/hooks/tenant/use-companies';
import { useDepartmentsLite } from '@/hooks/tenant/use-departments';
import { useDocumentCategories } from '@/hooks/documents/use-document-config';
import { RuleEditor } from './rule-editor';
import { AuthorityEditor } from './approval-settings-editors';

export function ApprovalSettings() {
  const q = useApprovalSettings();
  const { hasPermission } = useTenantApi();
  const canManage = hasPermission('rbac:manage') && hasPermission('tenant:configure');
  const companies = useCompaniesLite(canManage).data?.items ?? [];
  const departments = useDepartmentsLite(canManage).data?.items ?? [];
  const categories = useDocumentCategories(false).data ?? [];
  const [appointment, setAppointment] = useState<ApprovalAuthority | null>();
  const [rule, setRule] = useState<ApprovalRule | null>();
  if (q.isError)
    return (
      <ErrorState
        title="Approval settings unavailable"
        description={q.error.message}
        onRetry={() => void q.refetch()}
      />
    );
  if (!q.data) return <LoadingState rows={5} />;
  const settings = q.data;
  const options = { settings, companies, departments, categories };
  const scope = (row: ApprovalAuthority | ApprovalRule) => {
    const department = 'departmentId' in row && row.departmentId;
    return [
      row.companyId
        ? (companies.find((c) => c.id === row.companyId)?.displayName ?? 'Company')
        : department
          ? 'Group'
          : 'Workspace',
      department ? (departments.find((d) => d.id === department)?.name ?? 'Department') : null,
      row.categoryId
        ? (categories.find((c) => c.id === row.categoryId)?.name ?? 'Category')
        : 'All categories',
    ]
      .filter(Boolean)
      .join(' / ');
  };
  return (
    <div className="space-y-4">
      <PageHeader
        title="Approval processes"
        description="Set decision authority and routing for controlled documents."
        refresh={[q]}
      />
      <AdministrationTabs />
      <Alert
        type="info"
        showIcon
        title="Self-approval is disabled by default."
        description="Assign an authority tier and the appropriate scoped role and clearance separately. Workspace Executive (100) covers all companies and categories. A second administrator must manage your own appointment."
      />
      <Card>
        <Tabs
          items={[
            {
              key: 'people',
              label: 'Approval authorities',
              children: (
                <div className="space-y-3">
                  <Button
                    icon={<PlusOutlined />}
                    type="primary"
                    onClick={() => setAppointment(null)}
                  >
                    Appoint authority
                  </Button>
                  <Table<ApprovalAuthority>
                    rowKey="membershipId"
                    dataSource={settings.authorities}
                    size="small"
                    scroll={{ x: 770 }}
                    columns={[
                      { title: 'Member', dataIndex: 'name' },
                      {
                        title: 'Authority tier',
                        dataIndex: 'level',
                        render: (level: number) => formatAuthorityLevel(level),
                      },
                      { title: 'Scope', render: (_, row) => scope(row) },
                      {
                        title: 'Authority',
                        render: (_, row) => (
                          <>
                            <Tag color={row.active ? 'green' : 'default'}>
                              {row.active
                                ? row.canPublish
                                  ? 'Approval & publication'
                                  : 'Review only'
                                : 'Revoked'}
                            </Tag>
                            {row.oversight ? <Tag>Oversight</Tag> : null}
                          </>
                        ),
                      },
                      {
                        title: '',
                        render: (_, row) => (
                          <Button type="link" onClick={() => setAppointment(row)}>
                            Manage
                          </Button>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
            {
              key: 'rules',
              label: 'Routing rules',
              children: (
                <div className="space-y-3">
                  <p>
                    Company and category rules take priority, followed by workspace category rules,
                    company defaults and the workspace default. Without a rule, flexible routing
                    applies with no self-approval.
                  </p>
                  <Button icon={<PlusOutlined />} type="primary" onClick={() => setRule(null)}>
                    New rule
                  </Button>
                  <Table<ApprovalRule>
                    rowKey="id"
                    size="small"
                    dataSource={settings.rules}
                    scroll={{ x: 720 }}
                    columns={[
                      { title: 'Scope', render: (_, row) => scope(row) },
                      { title: 'Routing', dataIndex: 'mode' },
                      { title: 'Executive policy', dataIndex: 'policy' },
                      {
                        title: 'Steps',
                        render: (_, row) =>
                          row.steps
                            .map(
                              (s) =>
                                settings.roles.find((r) => r.id === s.roleId)?.name ??
                                'Inactive role',
                            )
                            .join(' → ') || 'Chosen at submission',
                      },
                      {
                        title: '',
                        render: (_, row) => (
                          <Button type="link" onClick={() => setRule(row)}>
                            Update
                          </Button>
                        ),
                      },
                    ]}
                  />
                </div>
              ),
            },
          ]}
        />
      </Card>
      {appointment !== undefined ? (
        <AuthorityEditor
          {...options}
          initial={appointment}
          close={() => setAppointment(undefined)}
        />
      ) : null}
      {rule !== undefined ? (
        <RuleEditor {...options} initial={rule} close={() => setRule(undefined)} />
      ) : null}
    </div>
  );
}
