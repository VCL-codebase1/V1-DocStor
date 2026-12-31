'use client';
import { ApprovalTab } from '@/components/approvals/approval-tab';
import { FavouriteButton } from '../shared/favourite-button';

import { useState } from 'react';
import { App, Button, Card, Tabs } from 'antd';
import { DownloadOutlined, EditOutlined, InboxOutlined } from '@ant-design/icons';
import { DocumentMoveButton } from '../move/move-actions';
import { PageBack } from '@/components/shared/page-back';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { LifecycleReasonModal } from '@/components/tenant/shared/lifecycle-reason-modal';
import {
  useDocumentCategories,
  useDocumentClassifications,
} from '@/hooks/documents/use-document-config';
import {
  useDocumentDetail,
  useDocumentDetailMutations,
} from '@/hooks/documents/use-document-detail';
import { DocumentAccessPanel } from './document-access-panel';
import { DocumentActivityPanel } from './document-activity-panel';
import { DocumentOverviewPanel } from './document-overview-panel';
import { DocumentPreviewPanel } from './document-preview-panel';
import { DocumentVersionsPanel } from './document-versions-panel';
import { EditMetadataModal } from './edit-metadata-modal';
import { UploadRevisionModal } from './upload-revision-modal';
import { DocumentReviewTab } from '@/components/review-expiry/document-review-tab';
import { DocumentAiPanel } from '@/components/ai/document-ai-panel';

export function DocumentDetailView({
  documentId,
  initialTab = 'overview',
}: {
  documentId: string;
  initialTab?: string;
}) {
  const { message } = App.useApp();
  const [editOpen, setEditOpen] = useState(false);
  const [revOpen, setRevOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const detailQ = useDocumentDetail(documentId);
  const categoriesQ = useDocumentCategories(false);
  const classificationsQ = useDocumentClassifications();
  const muts = useDocumentDetailMutations(documentId);

  if (detailQ.isLoading) return <LoadingState rows={8} />;
  if (detailQ.isError || !detailQ.data) {
    return (
      <>
        <PageBack />
        <ErrorState onRetry={() => void detailQ.refetch()} />
      </>
    );
  }

  const doc = detailQ.data;
  const latestFile = doc.versions.find((v) => v.id === doc.latestVersionId)?.files[0] ?? null;

  return (
    <div className="space-y-4 pb-10">
      <PageHeader
        title={doc.title}
        description={`${doc.reference} · ${doc.latestVersionLabel ?? 'v0.1'} · ${doc.classificationLabel}`}
        actions={
          <>
            <DocumentMoveButton doc={doc} />
            <FavouriteButton doc={doc} />{' '}
            {doc.capabilities.canDownload &&
            latestFile?.processingStatus === 'available' &&
            latestFile.isPromoted ? (
              <Button
                icon={<DownloadOutlined />}
                loading={muts.downloadFile.isPending}
                onClick={async () => {
                  try {
                    const cap = await muts.downloadFile.mutateAsync(latestFile.id);
                    message.info(cap.revocationNotice);
                  } catch (err) {
                    message.error((err as Error).message);
                  }
                }}
              >
                Download
              </Button>
            ) : null}
            {doc.capabilities.canUpdate ? (
              <Button icon={<EditOutlined />} onClick={() => setEditOpen(true)}>
                Edit metadata
              </Button>
            ) : null}
            {doc.capabilities.canArchive ? (
              <Button danger icon={<InboxOutlined />} onClick={() => setArchiveOpen(true)}>
                Archive
              </Button>
            ) : null}
          </>
        }
      />

      <Card className="border-[#E8E4DD]">
        <Tabs
          defaultActiveKey={initialTab}
          items={[
            { key: 'overview', label: 'Overview', children: <DocumentOverviewPanel doc={doc} /> },
            ...(doc.documentType === 'controlled'
              ? [
                  {
                    key: 'approval',
                    label: 'Approval',
                    children: (
                      <ApprovalTab
                        doc={doc}
                        download={async (file) => {
                          await muts.downloadFile.mutateAsync(file);
                        }}
                      />
                    ),
                  },
                ]
              : []),
            {
              key: 'preview',
              label: 'Preview',
              children: (
                <DocumentPreviewPanel
                  documentId={doc.id}
                  file={latestFile}
                  canPreview={doc.capabilities.canPreview}
                  canDownload={doc.capabilities.canDownload}
                  onDownload={(fileId) => void muts.downloadFile.mutateAsync(fileId)}
                />
              ),
            },
            {
              key: 'versions',
              label: `Versions (${doc.versions.length})`,
              children: (
                <DocumentVersionsPanel
                  refresh={[detailQ]}
                  versions={doc.versions}
                  canCreateVersion={doc.capabilities.canCreateVersion}
                  canDownload={doc.capabilities.canDownload}
                  onNewRevision={() => setRevOpen(true)}
                  onDownload={(fileId) => void muts.downloadFile.mutateAsync(fileId)}
                />
              ),
            },
            {
              key: 'review',
              label: 'Review & Expiry',
              children: <DocumentReviewTab documentId={doc.id} />,
            },
            {
              key: 'ai',
              label: 'AI Assistant',
              children: (
                <DocumentAiPanel
                  doc={doc}
                  onApplyMetadata={async (input) => {
                    await muts.update.mutateAsync(input);
                  }}
                />
              ),
            },
            {
              key: 'access',
              label: 'Access Grants',
              children: (
                <DocumentAccessPanel
                  documentId={doc.id}
                  canManage={doc.capabilities.canManageAccess}
                />
              ),
            },
            {
              key: 'activity',
              label: 'Activity',
              children: (
                <DocumentActivityPanel
                  documentId={doc.id}
                  canView={doc.capabilities.canViewAudit}
                />
              ),
            },
          ]}
        />
      </Card>

      <EditMetadataModal
        open={editOpen}
        doc={doc}
        categories={categoriesQ.data ?? []}
        classifications={classificationsQ.data ?? []}
        submitting={muts.update.isPending}
        onCancel={() => setEditOpen(false)}
        onSubmit={async (input) => {
          try {
            await muts.update.mutateAsync(input);
            message.success('Document metadata updated.');
            setEditOpen(false);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />

      <UploadRevisionModal
        open={revOpen}
        submitting={muts.createVersionWithFile.isPending}
        onCancel={() => setRevOpen(false)}
        onSubmit={async ({ majorIncrement, revisionReason, file }) => {
          try {
            const res = await muts.createVersionWithFile.mutateAsync({
              input: { majorIncrement, revisionReason },
              file,
            });
            message.success(
              res.uploadStatus
                ? `Revision ${res.version.versionLabel} created (${res.uploadStatus.processingStatus}).`
                : `Revision ${res.version.versionLabel} created.`,
            );
            setRevOpen(false);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />

      <LifecycleReasonModal
        open={archiveOpen}
        title="Archive document"
        description="Archiving hides this document from active views while preserving all versions, files and audit history."
        okText="Archive document"
        danger
        confirmLoading={muts.archive.isPending}
        onCancel={() => setArchiveOpen(false)}
        onConfirm={async (reason) => {
          try {
            await muts.archive.mutateAsync(reason);
            message.success('Document archived.');
            setArchiveOpen(false);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
