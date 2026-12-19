'use client';

import { useState } from 'react';
import Link from 'next/link';
import { PlusOutlined, SearchOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Input, Select, Space, Table, Tag, type TableColumnsType } from 'antd';
import {
  TENANT_MEMBERSHIP_STATUSES,
  type TenantMembershipStatus,
  type TenantMembershipSummaryItem,
} from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState } from '@/components/shared/state-feedback';
import { EmployeeInvitationWizard } from '@/components/tenant/admin/employee-invitation-wizard';
import { formatDateShort, OrgStatusTag } from '@/components/tenant/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/tenant-section-tabs';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchCompanies, fetchMemberships } from '@/lib/tenant-api-client';
import { UI_COLORS } from '@/theme/brand-theme';

export function UsersDirectoryView() {
  const { tenantId, userProfileId, hasPermission, getAccessToken } = useTenantApi();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<TenantMembershipStatus | undefined>(undefined);
  const [companyId, setCompanyId] = useState<string | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [inviteOpen, setInviteOpen] = useState(false);

  const canInvite = hasPermission('membership:invite', 'invitation:manage', 'membership:manage');

  const companiesQuery = useQuery({
    queryKey: ['tenant', tenantId, userProfileId, 'companies-filter-list'],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchCompanies(token, tenantId!, { page: 1, pageSize: 100 });
    },
  });

  const query = useQuery({
    queryKey: [
      'tenant',
      tenantId,
      userProfileId,
      'memberships',
      { page, search, status, companyId },
    ],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const token = await getAccessToken();
      return fetchMemberships(token, tenantId!, {
        page,
        pageSize: 20,
        search: search || undefined,
        status,
        companyId,
      });
    },
  });

  const columns: TableColumnsType<TenantMembershipSummaryItem> = [
    {
      title: 'Member',
      key: 'member',
      render: (_, m) => (
        <div>
          <Link href={`/administration/users/${m.id}`} className="font-semibold">
            {m.displayName}
          </Link>
          <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
            {m.email ?? '—'}
          </div>
        </div>
      ),
    },
    {
      title: 'Companies',
      key: 'companies',
      render: (_, m) =>
        m.companies.length === 0 ? (
          <span style={{ color: UI_COLORS.textSecondary }}>Tenant-wide</span>
        ) : (
          <Space size={4} wrap>
            {m.companies.slice(0, 2).map((c) => (
              <Tag key={c.id}>{c.name}</Tag>
            ))}
            {m.companies.length > 2 ? <Tag>+{m.companies.length - 2}</Tag> : null}
          </Space>
        ),
    },
    {
      title: 'Roles',
      key: 'roles',
      render: (_, m) =>
        m.roles.length === 0 ? (
          <span style={{ color: UI_COLORS.textSecondary }}>None</span>
        ) : (
          <Space size={4} wrap>
            {m.roles.slice(0, 2).map((r) => (
              <Tag key={`${r.id}-${r.scopeType}`} color="gold">
                {r.name}
              </Tag>
            ))}
            {m.roles.length > 2 ? <Tag>+{m.roles.length - 2}</Tag> : null}
          </Space>
        ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      width: 110,
      render: (s: string) => <OrgStatusTag status={s} />,
    },
    {
      title: 'Last login',
      dataIndex: 'lastLoginAt',
      width: 120,
      render: (val: string | null) => formatDateShort(val),
    },
    {
      title: 'Manage',
      key: 'manage',
      width: 90,
      render: (_, m) => (
        <Link href={`/administration/users/${m.id}`}>
          <Button size="small">Open</Button>
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Users & Memberships"
        description="Manage tenant members, organisational placements, lifecycle status, and scoped role assignments."
        actions={
          canInvite ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setInviteOpen(true)}>
              Invite employee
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
            placeholder="Search by name, email, or reference..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="sm:max-w-xs"
          />
          <Select
            allowClear
            placeholder="Status"
            value={status}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
            className="w-full sm:w-40"
            options={TENANT_MEMBERSHIP_STATUSES.map((s) => ({
              value: s,
              label: s.replace(/_/g, ' '),
            }))}
          />
          <Select
            allowClear
            placeholder="Company"
            value={companyId}
            onChange={(v) => {
              setCompanyId(v);
              setPage(1);
            }}
            className="w-full sm:w-52"
            options={(companiesQuery.data?.items ?? []).map((c) => ({
              value: c.id,
              label: c.displayName,
            }))}
          />
        </div>

        {query.isError ? (
          <ErrorState
            title="Unable to load members"
            description={query.error instanceof Error ? query.error.message : 'Unexpected error.'}
            onRetry={() => void query.refetch()}
          />
        ) : (
          <Table<TenantMembershipSummaryItem>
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

      <EmployeeInvitationWizard open={inviteOpen} onClose={() => setInviteOpen(false)} />
    </div>
  );
}
