'use client';
import { useState } from 'react';
import { Card, Table, Input, Alert, Descriptions, Tabs } from 'antd';
import type { TenantDashboardOverview } from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LiveDocumentTable } from '@/components/documents/library/live-document-table';
import { useOperations } from '@/hooks/tenant/use-operations';
import { useDocuments } from '@/hooks/documents/use-documents';

function useRegisterReport(enabled: boolean) {
  const [page, setPage] = useState(1);
  const [pageSize, setSize] = useState(20);
  const [search, setSearch] = useState('');
  const q = useDocuments({ report: true, search, page, pageSize, sort: 'reference' }, enabled);
  return { q, page, pageSize, setPage, setSize, setSearch };
}

function RegisterReport({
  q,
  page,
  pageSize,
  setPage,
  setSize,
  setSearch,
}: ReturnType<typeof useRegisterReport>) {
  return (
    <>
      <Input.Search
        aria-label="Filter register"
        placeholder="Filter non-archived documents"
        maxLength={160}
        allowClear
        onSearch={(v) => {
          setPage(1);
          setSearch(v);
        }}
      />
      {q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingState rows={4} />
      ) : (
        <LiveDocumentTable
          documents={q.data.items}
          total={q.data.total}
          page={page}
          pageSize={pageSize}
          onPageChange={(n, size) => {
            setPage(n);
            setSize(size);
          }}
        />
      )}
    </>
  );
}
function distribution(rows: { id: string; name: string; count: number }[]) {
  return (
    <Table
      rowKey="id"
      dataSource={rows}
      size="small"
      pagination={{ pageSize: 10 }}
      columns={[
        { title: 'Group', dataIndex: 'name' },
        { title: 'Documents', dataIndex: 'count', sorter: (a, b) => a.count - b.count },
      ]}
    />
  );
}
function summary(values: Record<string, string | number>) {
  return (
    <Descriptions
      bordered
      column={1}
      items={Object.entries(values).map(([label, children]) => ({ key: label, label, children }))}
    />
  );
}
function storage(d: TenantDashboardOverview) {
  const quota = BigInt(d.allocatedQuotaBytes ?? 0);
  const consumed = BigInt(d.usedBytes ?? 0) + BigInt(d.reservedBytes ?? 0);
  return summary({
    'Allocated bytes': String(quota),
    'Used bytes': d.usedBytes ?? 'Unavailable',
    'Reserved bytes': d.reservedBytes ?? 'Unavailable',
    'Available bytes': String(quota > consumed ? quota - consumed : BigInt(0)),
    'Utilisation including reservations': quota
      ? String(Number((consumed * BigInt(10000)) / quota) / 100) + '%'
      : 'Unavailable',
  });
}
export function ReportsView() {
  const q = useOperations(true);
  const register = useRegisterReport(Boolean(q.data?.canViewDocuments && !q.isError));
  if (q.isError)
    return <ErrorState title="Operational reports unavailable" onRetry={() => void q.refetch()} />;
  const d = q.data;
  if (!d) return <LoadingState rows={5} />;
  const items = [
    ...(d.canViewDocuments
      ? [
          {
            key: 'register',
            label: 'Document register',
            children: <RegisterReport {...register} />,
          },
          {
            key: 'category',
            label: 'Categories',
            children: distribution(
              d.documentsByCategory.map((r) => ({
                id: r.categoryId,
                name: r.categoryName,
                count: r.count,
              })),
            ),
          },
          {
            key: 'company',
            label: 'Companies',
            children: distribution(
              d.documentsByCompany.map((r) => ({
                id: r.companyId ?? 'tenant',
                name: r.companyName,
                count: r.count,
              })),
            ),
          },
          { key: 'lifecycle', label: 'Lifecycle', children: summary(d.metrics.lifecycle) },
          { key: 'trend', label: 'Registration months', children: summary(d.metrics.trend) },
        ]
      : []),
    ...(d.allocatedQuotaBytes !== null
      ? [{ key: 'storage', label: 'Storage utilisation', children: storage(d) }]
      : []),
    ...(d.canViewOrganisation || d.canViewMembers || d.canViewInvitations
      ? [
          {
            key: 'organisation',
            label: 'Organisation',
            children: summary({
              ...(d.canViewOrganisation
                ? {
                    'Active companies': d.activeCompaniesCount,
                    'Active departments': d.departmentsCount,
                    'Active branches': d.branchesCount,
                  }
                : {}),
              ...(d.canViewMembers ? { 'Active members': d.activeMembersCount } : {}),
              ...(d.canViewInvitations ? { 'Pending invitations': d.pendingInvitationsCount } : {}),
            }),
          },
        ]
      : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader
        refresh={[q, register.q]}
        title="Operational reports"
        description={'Generated ' + new Date(d.generatedAt).toLocaleString()}
      />
      <Card>
        {items.length ? <Tabs items={items} /> : <Alert title="No report data authorised" />}
        {d.canViewDocuments && (
          <p>
            Register and distributions exclude archives. Distributions show up to 100 groups.
            Lifecycle and the latest 12 registration months include archives.
          </p>
        )}
      </Card>
    </div>
  );
}
