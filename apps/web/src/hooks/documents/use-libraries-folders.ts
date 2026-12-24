'use client';

import { refreshDocumentViews } from './refresh-document-views';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateFolderInput,
  CreateLibraryInput,
  LibraryListQuery,
  MoveFolderInput,
  UpdateFolderInput,
  UpdateLibraryInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  archiveFolder,
  archiveLibrary,
  createFolder,
  createLibrary,
  fetchFolders,
  fetchLibraries,
  fetchLibraryById,
  moveFolder,
  updateFolder,
  updateLibrary,
} from '@/lib/document-api-client';

export function useLibraries(query: Partial<LibraryListQuery> = {}) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'libraries', query, contextKey],
    enabled: Boolean(tenantId),
    queryFn: async () => fetchLibraries(await getAccessToken(), tenantId!, query),
  });
}

export function useLibraryDetail(libraryId: string) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  return useQuery({
    queryKey: ['documents', tenantId, userProfileId, 'library', libraryId, contextKey],
    enabled: Boolean(tenantId && libraryId),
    queryFn: async () => fetchLibraryById(await getAccessToken(), tenantId!, libraryId),
  });
}

export function useLibraryFolders(libraryId: string | undefined, includeArchived = false) {
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  return useQuery({
    queryKey: [
      'documents',
      tenantId,
      userProfileId,
      'folders',
      libraryId,
      includeArchived,
      contextKey,
    ],
    enabled: Boolean(tenantId && libraryId),
    queryFn: async () =>
      fetchFolders(await getAccessToken(), tenantId!, libraryId!, { includeArchived }),
  });
}

export function useLibraryMutations() {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();
  const invalidate = () => refreshDocumentViews(qc, tenantId, userProfileId, { kind: 'library' });

  const create = useMutation({
    mutationFn: async (input: CreateLibraryInput) =>
      createLibrary(await getAccessToken(), tenantId!, input),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async (args: { id: string; input: UpdateLibraryInput }) =>
      updateLibrary(await getAccessToken(), tenantId!, args.id, args.input),
    onSuccess: invalidate,
  });

  const archive = useMutation({
    mutationFn: async (args: { id: string; reason: string }) =>
      archiveLibrary(await getAccessToken(), tenantId!, args.id, args.reason),
    onSuccess: invalidate,
  });

  return { create, update, archive };
}

export function useFolderMutations(libraryId: string | undefined) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  const qc = useQueryClient();
  const invalidate = () =>
    refreshDocumentViews(qc, tenantId, userProfileId, { kind: 'folder', libraryId });

  const create = useMutation({
    mutationFn: async (input: CreateFolderInput) =>
      createFolder(await getAccessToken(), tenantId!, libraryId!, input),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: async (args: { id: string; input: UpdateFolderInput }) =>
      updateFolder(await getAccessToken(), tenantId!, args.id, args.input),
    onSuccess: invalidate,
  });

  const move = useMutation({
    mutationFn: async (args: { id: string; input: MoveFolderInput }) =>
      moveFolder(await getAccessToken(), tenantId!, args.id, args.input),
    onSuccess: invalidate,
  });

  const archive = useMutation({
    mutationFn: async (args: { id: string; reason: string }) =>
      archiveFolder(await getAccessToken(), tenantId!, args.id, args.reason),
    onSuccess: invalidate,
  });

  return { create, update, move, archive };
}
