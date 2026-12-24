'use client';

import { refreshDocumentViews } from './refresh-document-views';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateDocumentVersionInput,
  UpdateDocumentInput,
  DocumentDetailItem,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  archiveDocument,
  authorizeDocumentDownload,
  completeDocumentUpload,
  createDocumentVersion,
  fetchDocumentDetail,
  fetchDocumentPreviewBlob,
  initiateDocumentUpload,
  updateDocument,
} from '@/lib/document-api-client';

export function useDocumentDetail(documentId: string) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'detail', documentId, contextKey],
    staleTime: 0,
    gcTime: 0,
    enabled: Boolean(tenantId && documentId),
    queryFn: async () => fetchDocumentDetail(await getAccessToken(), tenantId!, documentId),
  });
}

export function useDocumentDetailMutations(documentId: string) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  const qc = useQueryClient();
  const invalidate = () =>
    refreshDocumentViews(qc, tenantId, userProfileId, { kind: 'document', id: documentId });

  const showSavedDetail = (saved: DocumentDetailItem) => {
    // The update response omits the viewer's personal favourite flag.
    qc.setQueriesData<DocumentDetailItem>(
      {
        queryKey: ['documents', tenantId, userProfileId, 'detail', documentId, contextKey],
        exact: true,
      },
      (current) => current && { ...saved, favourite: saved.favourite ?? current.favourite },
    );
    invalidate();
  };
  const update = useMutation({
    mutationFn: async (input: UpdateDocumentInput) =>
      updateDocument(await getAccessToken(), tenantId!, documentId, input),
    onSuccess: showSavedDetail,
  });

  const archive = useMutation({
    mutationFn: async (reason: string) =>
      archiveDocument(await getAccessToken(), tenantId!, documentId, reason),
    onSuccess: showSavedDetail,
  });

  const createVersionWithFile = useMutation({
    mutationFn: async (args: { input: CreateDocumentVersionInput; file: File | null }) => {
      const token = await getAccessToken();
      const version = await createDocumentVersion(token, tenantId!, documentId, args.input);
      if (!args.file) return { version, uploadStatus: null };

      const init = await initiateDocumentUpload(token, tenantId!, {
        documentId,
        versionId: version.id,
        filename: args.file.name,
        mimeType: args.file.type || 'application/octet-stream',
        declaredSizeBytes: args.file.size,
      });
      const putRes = await fetch(init.signedUploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': args.file.type || 'application/octet-stream' },
        body: args.file,
      });
      if (!putRes.ok) {
        throw new Error(`Upload to private quarantine storage failed (${putRes.status}).`);
      }
      const uploadStatus = await completeDocumentUpload(token, tenantId!, init.uploadSessionId);
      return { version, uploadStatus };
    },
    onSuccess: invalidate,
  });

  const downloadFile = useMutation({
    mutationFn: async (fileId: string) => {
      const token = await getAccessToken();
      const capability = await authorizeDocumentDownload(token, tenantId!, documentId, fileId);
      if (capability.deliveryMode === 'signed_url' && capability.downloadUrl) {
        window.open(capability.downloadUrl, '_blank', 'noopener,noreferrer');
        return capability;
      }
      const { blob } = await fetchDocumentPreviewBlob(
        token,
        tenantId!,
        documentId,
        fileId,
        'stream-download',
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = capability.filename;
      a.click();
      URL.revokeObjectURL(url);
      return capability;
    },
  });

  return { update, archive, createVersionWithFile, downloadFile };
}
