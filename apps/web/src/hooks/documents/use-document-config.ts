'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateDocumentCategoryInput,
  UpdateDocumentCategoryInput,
  UpdateDocumentNumberingInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  archiveDocumentCategory,
  createDocumentCategory,
  fetchDocumentCategories,
  fetchDocumentClassifications,
  fetchDocumentNumbering,
  updateDocumentCategory,
  updateDocumentNumbering,
} from '@/lib/document-api-client';

export function useDocumentCategories(includeArchived = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'categories', includeArchived],
    enabled: Boolean(tenantId),
    queryFn: async () =>
      fetchDocumentCategories(await getAccessToken(), tenantId!, includeArchived),
  });
}

export function useDocumentClassifications() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'classifications'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchDocumentClassifications(await getAccessToken(), tenantId!),
  });
}

export function useDocumentNumbering() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'numbering'],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchDocumentNumbering(await getAccessToken(), tenantId!),
  });
}

export function useDocumentCategoryMutations() {
  const { tenantId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ['documents', tenantId] });

  const create = useMutation({
    mutationFn: async (input: CreateDocumentCategoryInput) =>
      createDocumentCategory(await getAccessToken(), tenantId!, input),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async (args: { id: string; input: UpdateDocumentCategoryInput }) =>
      updateDocumentCategory(await getAccessToken(), tenantId!, args.id, args.input),
    onSuccess: invalidate,
  });

  const archive = useMutation({
    mutationFn: async (args: { id: string; reason: string }) =>
      archiveDocumentCategory(await getAccessToken(), tenantId!, args.id, args.reason),
    onSuccess: invalidate,
  });

  return { create, update, archive };
}

export function useUpdateDocumentNumbering() {
  const { tenantId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateDocumentNumberingInput) =>
      updateDocumentNumbering(await getAccessToken(), tenantId!, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['documents', tenantId] }),
  });
}
