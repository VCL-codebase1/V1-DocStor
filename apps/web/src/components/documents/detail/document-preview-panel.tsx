'use client';

import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Spin } from 'antd';
import { DownloadOutlined, ExportOutlined } from '@ant-design/icons';
import type { DocumentFileSummary } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchDocumentPreviewBlob } from '@/lib/document-api-client';

interface DocumentPreviewPanelProps {
  documentId: string;
  file: DocumentFileSummary | null;
  canPreview: boolean;
  canDownload: boolean;
  onDownload: (fileId: string) => void;
}

const PREVIEWABLE_EXTS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'txt', 'csv']);

export function DocumentPreviewPanel({
  documentId,
  file,
  canPreview,
  canDownload,
  onDownload,
}: DocumentPreviewPanelProps) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  const isAvailable = Boolean(file && file.processingStatus === 'available' && file.isPromoted);
  const isPreviewable = Boolean(file && PREVIEWABLE_EXTS.has(file.fileExtension));
  const isText = Boolean(file && (file.fileExtension === 'txt' || file.fileExtension === 'csv'));

  const previewQ = useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'preview', documentId, file?.id],
    enabled: Boolean(tenantId && file && canPreview && isAvailable && isPreviewable),
    staleTime: 0,
    queryFn: async () => {
      const token = await getAccessToken();
      const { blob } = await fetchDocumentPreviewBlob(token, tenantId!, documentId, file!.id);
      if (isText) {
        return { kind: 'text' as const, text: await blob.text(), blob: null };
      }
      return { kind: 'binary' as const, text: null, blob };
    },
  });

  const blobUrl = useMemo(() => {
    if (previewQ.data?.kind !== 'binary' || !previewQ.data.blob) return null;
    const typedBlob =
      file?.fileExtension === 'pdf'
        ? new Blob([previewQ.data.blob], { type: 'application/pdf' })
        : previewQ.data.blob;
    return URL.createObjectURL(typedBlob);
  }, [previewQ.data, file?.fileExtension]);

  useEffect(() => {
    if (!blobUrl) return undefined;
    return () => URL.revokeObjectURL(blobUrl);
  }, [blobUrl]);

  if (!file) {
    return <Alert type="info" showIcon title="No file attached to the latest revision." />;
  }

  if (file.processingStatus === 'quarantined') {
    return (
      <Alert
        type="warning"
        showIcon
        title="File quarantined — preview and download blocked"
        description={
          file.scanMessage ??
          'This file has not passed malware scanning and remains isolated in private quarantine.'
        }
      />
    );
  }

  if (!isAvailable) {
    return (
      <Alert
        type="info"
        showIcon
        title={`File status: ${file.processingStatus}`}
        description={file.scanMessage ?? 'Preview unlocks once validation and scanning succeed.'}
      />
    );
  }

  if (!canPreview) {
    return (
      <Alert
        type="error"
        showIcon
        title="Preview not permitted"
        description="Your current role permissions or confidentiality clearance do not permit inline preview."
      />
    );
  }

  if (!isPreviewable) {
    return (
      <Alert
        type="info"
        showIcon
        title={`Inline preview is unavailable for .${file.fileExtension.toUpperCase()} files`}
        description="Office documents are not sent to external third-party previewers."
        action={
          canDownload ? (
            <Button icon={<DownloadOutlined />} onClick={() => onDownload(file.id)}>
              Download file
            </Button>
          ) : undefined
        }
      />
    );
  }

  if (previewQ.isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spin />
      </div>
    );
  }

  if (previewQ.isError) {
    return (
      <Alert
        type="error"
        showIcon
        title="Unable to render preview"
        description={(previewQ.error as Error).message}
      />
    );
  }

  if (previewQ.data?.kind === 'text' && previewQ.data.text !== null) {
    return (
      <pre className="max-h-[560px] overflow-auto rounded-lg border border-[#E8E4DD] bg-[#FCF9F2] p-4 text-[12.5px] whitespace-pre-wrap text-[#29251F]">
        {previewQ.data.text}
      </pre>
    );
  }

  if (blobUrl && file.fileExtension === 'pdf') {
    return (
      <div className="space-y-2">
        <div className="flex items-center justify-end gap-2">
          <Button
            size="small"
            icon={<ExportOutlined />}
            onClick={() => window.open(blobUrl, '_blank', 'noopener,noreferrer')}
          >
            Open in new tab
          </Button>
        </div>
        <iframe
          title={file.originalFilename}
          src={blobUrl}
          className="h-[640px] w-full rounded-lg border border-[#E8E4DD] bg-white"
        />
      </div>
    );
  }

  if (blobUrl) {
    return (
      <div className="flex justify-center rounded-lg border border-[#E8E4DD] bg-[#FCF9F2] p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={blobUrl} alt={file.originalFilename} className="max-h-[580px] object-contain" />
      </div>
    );
  }

  return null;
}
