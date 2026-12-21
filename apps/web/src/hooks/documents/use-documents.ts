'use client';

import { apiFetch } from '@/lib/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DocumentListQuery, RegisterDocumentInput } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  completeDocumentUpload,
  fetchDocuments,
  initiateDocumentUpload,
  registerDocument,
} from '@/lib/document-api-client';

export function useDocuments(query: Partial<DocumentListQuery>, enabled = true) {
  const { tenantId, userProfileId, getAccessToken, contextKey, companyId } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'list', query, contextKey],
    enabled: enabled && Boolean(tenantId),
    staleTime: 0,
    gcTime: 0,
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
    queryFn: async () =>
      fetchDocuments(await getAccessToken(), tenantId!, {
        ...query,
        companyId: query.companyId ?? companyId,
      }),
  });
}

export function useRegisterDocumentWithUpload() {
  const { tenantId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (args: { input: RegisterDocumentInput; file: File | null }) => {
      const token = await getAccessToken();
      const doc = await registerDocument(token, tenantId!, args.input);
      if (!args.file || !doc.latestVersionId) {
        return { doc, uploadStatus: null };
      }

      const init = await initiateDocumentUpload(token, tenantId!, {
        documentId: doc.id,
        versionId: doc.latestVersionId,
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
      return { doc, uploadStatus };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents', tenantId] }),
  });
}

export function useFavourite(id: string) {
  const { tenantId, getAccessToken, handleApiError } = useTenantApi();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (favourite: boolean) =>
      apiFetch('/documents/' + id + '/favourite', await getAccessToken(), {
        method: 'PATCH',
        tenantId: tenantId!,
        body: { favourite },
      }),
    onError: (e) => handleApiError(e),
    onSuccess: () =>
      Promise.all(
        ['tenant', 'documents'].map((key) =>
          cache.invalidateQueries({ queryKey: [key, tenantId] }),
        ),
      ),
  });
}
