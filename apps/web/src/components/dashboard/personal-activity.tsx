'use client';
import Link from 'next/link';
import { Card, Progress, Alert } from 'antd';
import type { TenantDashboardOverview } from '@v1-docstor/contracts';
import { useDocuments } from '@/hooks/documents/use-documents';
export function PersonalActivity({ live }: { live: TenantDashboardOverview }) {
  const recent = useDocuments({ pageSize: 5, personal: 'recent' });
  const { metrics: m } = live;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card
        title="My documents"
        extra={<Link href="/favourites">Favourites ({m.favourites})</Link>}
      >
        <div className="flex flex-wrap gap-4">
          <Link href="/documents?personal=owned">Owned by me ({m.owned})</Link>
          <Link href="/documents?personal=recent">Recently accessed ({m.recent})</Link>
        </div>
        {recent.isError ? (
          <Alert type="warning" title="Recent documents unavailable" />
        ) : (
          recent.data?.items.map((d) => (
            <Link className="block truncate py-1" key={d.id} href={'/documents/' + d.id}>
              {d.reference} / {d.title}
            </Link>
          ))
        )}
      </Card>
      <Card title="Document lifecycle">
        <p>
          {m.available} with available files / {m.drafts} drafts / {m.archived} archived
        </p>
        {Object.entries(m.lifecycle).map(([status, count]) => (
          <div key={status}>
            {status.replaceAll('_', ' ')} ({count})
            <Progress
              aria-label={status}
              percent={Math.round((100 * count) / (live.totalDocuments + m.archived))}
              size="small"
            />
          </div>
        ))}
      </Card>
    </div>
  );
}
