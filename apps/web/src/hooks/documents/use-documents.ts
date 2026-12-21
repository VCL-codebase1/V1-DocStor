'use client';

import { apiFetch } from '@/lib/api-client';
import { refreshDocumentViews } from './refresh-document-views';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DocumentListQuery,
  RegisterDocumentInput,
  DocumentDetailItem,
} from '@v1-docstor/contracts';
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
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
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
    onSuccess: () => refreshDocumentViews(qc, tenantId, userProfileId, { kind: 'registered' }),
  });
}

export function useFavourite(id: string) {
  const { tenantId, userProfileId, getAccessToken, handleApiError } = useTenantApi();
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (favourite: boolean) =>
      apiFetch<{ favourite: boolean }>('/documents/' + id + '/favourite', await getAccessToken(), {
        method: 'PATCH',
        tenantId: tenantId!,
        body: { favourite },
      }),
    onError: (e) => handleApiError(e),
    onSuccess: ({ favourite }) => {
      // Only patch documents the server already returned for this user.
      const prefix = ['documents', tenantId, userProfileId];
      cache.setQueriesData<DocumentDetailItem>(
        { queryKey: [...prefix, 'detail', id] },
        (old) => old && { ...old, favourite },
      );
      const lists = { queryKey: [...prefix, 'list'] };
      for (const [key, page] of cache.getQueriesData<Awaited<ReturnType<typeof fetchDocuments>>>(
        lists,
      )) {
        const favourites = (key[4] as Partial<DocumentListQuery>).personal === 'favourites';
        if (page?.items.some((item) => item.id === id)) {
          const remove = favourites && !favourite;
          cache.setQueryData(key, {
            ...page,
            total: remove ? Math.max(0, page.total - 1) : page.total,
            items: remove
              ? page.items.filter((item) => item.id !== id)
              : page.items.map((item) => (item.id === id ? { ...item, favourite } : item)),
          });
        }
      }
      void cache.invalidateQueries(lists);
      void cache.invalidateQueries({
        queryKey: ['tenant', tenantId, userProfileId, 'dashboard-overview'],
      });
    },
  });
}
