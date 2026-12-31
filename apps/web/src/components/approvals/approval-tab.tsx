'use client';
import { Alert, Card, Space, Tag, Timeline, Typography } from 'antd';
import type { DocumentDetailItem } from '@v1-docstor/contracts';
import { ApiRequestError } from '@/lib/api-client';
import { CurrentDecision } from './current-decision';
import { useApprovalChange, useDocumentApproval } from '@/hooks/documents/use-approvals';
import { LoadingState, ErrorState } from '@/components/shared/state-feedback';
import { RefreshButton } from '@/components/shared/refresh-button';
import { DocumentPreviewPanel } from '@/components/documents/detail/document-preview-panel';
import { RevisionDiffCard } from '@/components/ai/revision-diff-card';
import { SubmissionForm } from './submission-form';

export function ApprovalTab({
  doc,
  download,
}: {
  doc: DocumentDetailItem;
  download: (fileId: string) => Promise<void>;
}) {
  const q = useDocumentApproval(doc.id);
  const change = useApprovalChange(doc.id);
  const p = q.data;
  if (q.error instanceof ApiRequestError && q.error.status === 403)
    return (
      <Alert
        showIcon
        type="info"
        title="Approval details are available to authorised participants."
      />
    );
  if (q.isError)
    return (
      <ErrorState
        title="Approval unavailable"
        description={q.error.message}
        onRetry={() => void q.refetch()}
      />
    );
  if (!p) return <LoadingState rows={4} />;
  const version = doc.versions.find((v) => v.id === p.versionId);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Card title={'Revision ' + p.version} extra={<RefreshButton queries={[q]} />}>
          <Space wrap className="mb-3">
            <Tag>{p.task?.mode ?? p.rule.mode}</Tag>
            <Tag>
              {p.task
                ? 'Submitted process'
                : p.rule.companyId
                  ? 'Company process'
                  : 'Workspace process'}
            </Tag>
          </Space>
          {p.task ? (
            <CurrentDecision panel={p} key={p.task.id + p.task.turn} id={doc.id} />
          ) : p.canSubmit ? (
            <SubmissionForm
              panel={p}
              key={p.versionId + (p.rule.id ?? 'default')}
              pending={change.isPending}
              onSubmit={(data) => change.mutate({ action: 'submit', data })}
            />
          ) : (
            <Alert showIcon title={p.blocker} />
          )}
        </Card>
        {doc.capabilities.canPreview ? <RevisionDiffCard doc={doc} /> : null}
        {version?.files.map((f) => (
          <Card key={f.id} title={'Revision file · ' + p.version}>
            <DocumentPreviewPanel
              documentId={doc.id}
              file={f}
              canPreview={doc.capabilities.canPreview}
              canDownload={doc.capabilities.canDownload}
              onDownload={download}
            />
          </Card>
        ))}
      </div>
      <Card title="Approval history">
        {p.history.length ? (
          <Timeline
            items={p.history.map((e) => ({
              title:
                e.version +
                ' · ' +
                (e.action === 'executive_self_approved'
                  ? 'Self-approved by Executive Authority'
                  : e.action.replaceAll('_', ' ')),
              content: (
                <div>
                  <strong>
                    {e.actor}
                    {e.recipient ? ' → ' + e.recipient : ''}
                  </strong>
                  <p>{e.reason}</p>
                  <Typography.Text type="secondary">
                    {new Date(e.at).toLocaleString()}
                  </Typography.Text>
                </div>
              ),
            }))}
          />
        ) : (
          <Typography.Text type="secondary">No decisions recorded yet.</Typography.Text>
        )}
      </Card>
    </div>
  );
}
