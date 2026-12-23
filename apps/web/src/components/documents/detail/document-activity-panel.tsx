'use client';
import { RefreshButton } from '@/components/shared/refresh-button';

import { useQuery } from '@tanstack/react-query';
import { Alert, Table, Tag } from 'antd';
import type { TenantAuditEventItem } from '@v1-docstor/contracts';
import { formatDateShort } from '@/components/tenant/shared/tenant-badges';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchDocumentActivity } from '@/lib/document-api-client';

export function DocumentActivityPanel({
  documentId,
  canView,
}: {
  documentId: string;
  canView: boolean;
}) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  const q = useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'activity', documentId, contextKey],
    enabled: Boolean(tenantId && documentId && canView),
    queryFn: async () => fetchDocumentActivity(await getAccessToken(), tenantId!, documentId),
  });

  if (!canView) {
    return (
      <Alert
        type="info"
        showIcon
        title="Audit history restricted"
        description="Document audit events require document:audit_read or audit:read authority."
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <RefreshButton size="small" queries={[q]} />
      </div>
      <Table<TenantAuditEventItem>
        rowKey="id"
        size="small"
        loading={q.isLoading}
        dataSource={q.data ?? []}
        pagination={{ pageSize: 10 }}
        columns={[
          {
            title: 'Event',
            render: (_, row) => {
              if (row.eventType !== 'document.moved') return row.eventType;
              const m = row.metadata;
              return m?.fromLibrary && m.toLibrary ? (
                <>
                  Moved from {String(m.fromLibrary)} / {String(m.fromFolder ?? 'Root')} to{' '}
                  {String(m.toLibrary)} / {String(m.toFolder ?? 'Root')}
                </>
              ) : (
                'Document moved'
              );
            },
          },
          { title: 'Actor', render: (_, r) => r.actorDisplayName ?? 'System' },
          {
            title: 'Outcome',
            dataIndex: 'outcome',
            render: (o: string) => (
              <Tag color={o === 'success' ? 'success' : o === 'denied' ? 'warning' : 'error'}>
                {o}
              </Tag>
            ),
          },
          {
            title: 'Occurred',
            dataIndex: 'occurredAt',
            render: (v: string) => formatDateShort(v),
          },
        ]}
      />
    </div>
  );
}
