'use client';
import { RefreshButton } from '@/components/shared/refresh-button';

import { useState } from 'react';
import { App, Alert, Button, Table, Tag } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import type { DocumentAccessGrantItem } from '@v1-docstor/contracts';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import {
  useDocumentGrantMutations,
  useDocumentGrants,
} from '@/hooks/documents/use-document-access';
import { useDocLookupMembers } from '@/hooks/documents/use-document-lookups';
import { GrantAccessModal } from './grant-access-modal';

export function DocumentAccessPanel({
  documentId,
  canManage,
}: {
  documentId: string;
  canManage: boolean;
}) {
  const { message } = App.useApp();
  const [grantOpen, setGrantOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<DocumentAccessGrantItem | null>(null);
  const grantsQ = useDocumentGrants(documentId, canManage);
  const membersQ = useDocLookupMembers();
  const muts = useDocumentGrantMutations(documentId);

  if (!canManage) {
    return (
      <Alert
        type="info"
        showIcon
        title="Access management restricted"
        description="You do not hold permission to view or modify explicit access grants for this document."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[13px] text-[#5F5F5F]">
          Grants extend access to individual members without bypassing confidentiality clearance.
        </span>
        <div className="flex items-center gap-2">
          <RefreshButton size="small" queries={[grantsQ]} />
          <Button
            type="primary"
            size="small"
            icon={<PlusOutlined />}
            onClick={() => setGrantOpen(true)}
          >
            Grant access
          </Button>
        </div>
      </div>

      <Table<DocumentAccessGrantItem>
        rowKey="id"
        size="small"
        loading={grantsQ.isLoading}
        dataSource={grantsQ.data ?? []}
        pagination={false}
        columns={[
          {
            title: 'Grantee',
            render: (_, r) => (
              <div>
                <div className="font-semibold">{r.granteeDisplayName}</div>
                <div className="text-[11.5px] text-[#5F5F5F]">{r.granteeEmail ?? ''}</div>
              </div>
            ),
          },
          {
            title: 'Actions',
            render: (_, r) => (
              <div className="flex flex-wrap gap-1">
                {r.canReadMetadata ? <Tag>Metadata</Tag> : null}
                {r.canPreview ? <Tag color="blue">Preview</Tag> : null}
                {r.canDownload ? <Tag color="gold">Download</Tag> : null}
              </div>
            ),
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
              r.status === 'active' ? (
                <Button size="small" danger onClick={() => setRevokeTarget(r)}>
                  Revoke
                </Button>
              ) : null,
          },
        ]}
      />

      <GrantAccessModal
        open={grantOpen}
        members={membersQ.data?.items ?? []}
        submitting={muts.create.isPending}
        onCancel={() => setGrantOpen(false)}
        onSubmit={async (input) => {
          try {
            await muts.create.mutateAsync(input);
            message.success('Access grant created.');
            setGrantOpen(false);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />

      <LifecycleReasonModal
        open={Boolean(revokeTarget)}
        title="Revoke document access grant"
        description={`Revoke explicit access for ${revokeTarget?.granteeDisplayName ?? 'member'}? New preview and download requests will be denied immediately.`}
        okText="Revoke grant"
        danger
        confirmLoading={muts.revoke.isPending}
        onCancel={() => setRevokeTarget(null)}
        onConfirm={async (reason) => {
          if (!revokeTarget) return;
          try {
            await muts.revoke.mutateAsync({ grantId: revokeTarget.id, reason });
            message.success('Access grant revoked.');
            setRevokeTarget(null);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
