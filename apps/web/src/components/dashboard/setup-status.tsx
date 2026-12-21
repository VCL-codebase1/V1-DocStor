'use client';
import Link from 'next/link';
import { Button, Card, Alert, Skeleton } from 'antd';
import type { TenantOnboardingChecklist as Checklist } from '@v1-docstor/contracts';
import { useDismissSetup, useSetupHistory } from '@/hooks/tenant/use-operations';
import { TenantOnboardingChecklist } from './tenant-onboarding-checklist';
export function SetupStatus({ checklist }: { checklist: Checklist }) {
  const dismiss = useDismissSetup();
  if (!checklist.completedAt) return <TenantOnboardingChecklist checklist={checklist} />;
  if (checklist.dismissed) return null;
  return (
    <Card title="Your workspace is ready!">
      <p>
        All {checklist.completedCount} setup milestones verified on{' '}
        {new Date(checklist.completedAt).toLocaleDateString()}.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/settings#workspace-setup">
          <Button type="primary">Review setup</Button>
        </Link>
        <Button loading={dismiss.isPending} onClick={() => dismiss.mutate()}>
          Dismiss
        </Button>
      </div>
    </Card>
  );
}
export function SetupHistory() {
  const query = useSetupHistory();
  return (
    <section id="workspace-setup" className="scroll-mt-24">
      <h2 className="mb-2 text-lg font-semibold">Workspace Setup</h2>
      {query.isError ? (
        <Alert type="error" title="Workspace setup history unavailable" />
      ) : query.data ? (
        <>
          {query.data.completedAt && (
            <p>
              Completed {new Date(query.data.completedAt).toLocaleString()} / Checklist v
              {query.data.version}
            </p>
          )}
          <TenantOnboardingChecklist checklist={query.data} />
        </>
      ) : (
        <Skeleton />
      )}
    </section>
  );
}
