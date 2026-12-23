'use client';

import { useState } from 'react';
import { App, Alert, Button, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { MembershipClearanceItem } from '@v1-docstor/contracts';
import { ClassificationBadge } from '@/components/documents/shared/document-badges';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { AdministrationTabs } from '@/components/tenant/shared/tenant-section-tabs';
import {
  useClearanceMutations,
  useDocumentClearances,
} from '@/hooks/documents/use-document-access';
import { useDocumentClassifications } from '@/hooks/documents/use-document-config';
import {
  useDocLookupCompanies,
  useDocLookupDepartments,
  useDocLookupMembers,
} from '@/hooks/documents/use-document-lookups';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { GrantClearanceModal } from './grant-clearance-modal';

export function DocumentClearanceView() {
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [modalOpen, setModalOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<MembershipClearanceItem | null>(null);

  const q = useDocumentClearances();
  const classificationsQ = useDocumentClassifications();
  const membersQ = useDocLookupMembers();
  const companiesQ = useDocLookupCompanies();
  const deptsQ = useDocLookupDepartments();
  const muts = useClearanceMutations();
  const canManage = hasPermission('document:clearance_manage');

  return (
    <div className="space-y-2 pb-10">
      <PageHeader
        refresh={[q]}
        title="Confidentiality Clearances"
        description="Explicitly assign and revoke confidentiality clearance ceilings. Self-elevation is blocked."
        actions={
          canManage ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setModalOpen(true)}>
              Grant clearance
            </Button>
          ) : null
        }
      />
      <AdministrationTabs />

      <Alert
        type="info"
        showIcon
        className="mb-3"
        title="Default ceiling: Internal"
        description="Active memberships default to Internal (rank 2). Restricted, Confidential and Highly Restricted access require explicit scoped clearance."
      />

      {q.isLoading ? (
        <LoadingState rows={5} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <Table<MembershipClearanceItem>
          rowKey="id"
          size="small"
          dataSource={q.data ?? []}
          pagination={{ pageSize: 20 }}
          columns={[
            {
              title: 'Member',
              render: (_, r) => (
                <div>
                  <div className="font-semibold">{r.memberDisplayName}</div>
                  <div className="text-[11.5px] text-[#5F5F5F]">{r.memberEmail ?? ''}</div>
                </div>
              ),
            },
            {
              title: 'Clearance',
              render: (_, r) => (
                <ClassificationBadge code={r.classificationCode} label={r.classificationLabel} />
              ),
            },
            {
              title: 'Scope',
              render: (_, r) =>
                r.scopeType === 'tenant'
                  ? 'Tenant-wide'
                  : r.departmentName
                    ? `${r.companyName ?? 'Group'} / ${r.departmentName}`
                    : (r.companyName ?? 'Company'),
            },
            {
              title: 'Status',
              dataIndex: 'status',
              render: (s: string) => (
                <Tag color={s === 'active' ? 'success' : s === 'revoked' ? 'error' : 'default'}>
                  {s}
                </Tag>
              ),
            },
            { title: 'Granted By', dataIndex: 'grantedByDisplayName' },
            {
              title: 'Expires',
              dataIndex: 'expiresAt',
              render: (v: string | null) => (v ? formatDateShort(v) : 'Never'),
            },
            {
              title: 'Action',
              render: (_, r) =>
                canManage && r.status === 'active' ? (
                  <Button size="small" danger onClick={() => setRevokeTarget(r)}>
                    Revoke
                  </Button>
                ) : null,
            },
          ]}
        />
      )}

      <GrantClearanceModal
        open={modalOpen}
        members={membersQ.data?.items ?? []}
        classifications={classificationsQ.data ?? []}
        companies={companiesQ.data?.items ?? []}
        departments={deptsQ.data?.items ?? []}
        submitting={muts.grant.isPending}
        onCancel={() => setModalOpen(false)}
        onSubmit={async (input) => {
          try {
            await muts.grant.mutateAsync(input);
            message.success('Confidentiality clearance granted.');
            setModalOpen(false);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />

      <LifecycleReasonModal
        open={Boolean(revokeTarget)}
        title="Revoke confidentiality clearance"
        description={`Revoke ${revokeTarget?.classificationLabel ?? ''} clearance for ${revokeTarget?.memberDisplayName ?? 'member'}?`}
        okText="Revoke clearance"
        danger
        confirmLoading={muts.revoke.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={async (reason) => {
          if (!revokeTarget) return;
          try {
            await muts.revoke.mutateAsync({ clearanceId: revokeTarget.id, reason });
            message.success('Clearance revoked.');
            setRevokeTarget(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
