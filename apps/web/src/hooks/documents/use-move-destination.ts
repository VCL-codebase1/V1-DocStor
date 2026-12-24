'use client';
import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type { DocumentSummaryItem } from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import { fetchLibraries, moveDocuments } from '@/lib/document-api-client';
import { useLibraryFolders } from './use-libraries-folders';
import { refreshDocumentViews } from './refresh-document-views';

export type MoveRequest = {
  documents: DocumentSummaryItem[];
  target?: { libraryId: string; folderId: string | null };
};

export function useMoveDestination({ documents, target }: MoveRequest, done: () => void) {
  const first = documents[0]!;
  const { message } = App.useApp();
  const { tenantId, userProfileId, getAccessToken, contextKey } = useTenantApi();
  const client = useQueryClient();
  const [libraryId, setLibraryId] = useState(target?.libraryId ?? first.libraryId);
  const [folderId, setFolderId] = useState<string | null | undefined>(target?.folderId);
  const { companyId, ownershipScope } = first;
  const libraries = useInfiniteQuery({
    queryKey: [
      'documents',
      tenantId,
      userProfileId,
      'libraries',
      'move',
      ownershipScope,
      companyId,
      contextKey,
    ],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) =>
      fetchLibraries(await getAccessToken(), tenantId!, {
        page: pageParam,
        pageSize: 100,
        status: 'active',
        companyId: companyId ?? undefined,
        ownershipScope,
      }),
    getNextPageParam: (last, pages) =>
      pages.length * 100 < last.total ? pages.length + 1 : undefined,
  });
  const options =
    libraries.data?.pages
      .flatMap((p) => p.items)
      .filter(
        (l) =>
          l.status === 'active' && l.companyId === companyId && l.ownershipScope === ownershipScope,
      ) ?? [];
  const folders = useLibraryFolders(libraryId);
  const paths = new Map(folders.data?.filter((f) => f.status === 'active').map((f) => [f.id, f]));
  const segments: string[] = [];
  const visited = new Set<string>();
  let cursor = folderId;
  while (cursor && !visited.has(cursor)) {
    const current = paths.get(cursor);
    if (!current) break;
    visited.add(cursor);
    segments.unshift(current.name);
    cursor = current.parentFolderId;
  }
  const destination = [
    options.find((l) => l.id === libraryId)?.name,
    ...(segments.length ? segments : ['Library root']),
  ].join(' / ');
  const valid =
    cursor === null &&
    !folders.isError &&
    !!folders.data &&
    !libraries.isError &&
    options.some((l) => l.id === libraryId);
  const count = documents.filter(
    (d) => d.libraryId !== libraryId || d.folderId !== folderId,
  ).length;
  const move = useMutation({
    mutationFn: async () => {
      if (!valid || folderId === undefined) throw new Error('Choose an active destination.');
      return moveDocuments(await getAccessToken(), tenantId!, {
        documents: documents.map((d) => ({
          documentId: d.id,
          libraryId: d.libraryId,
          folderId: d.folderId,
        })),
        targetLibraryId: libraryId,
        targetFolderId: folderId,
      });
    },
    onSuccess: ({ movedCount }) => {
      refreshDocumentViews(client, tenantId, userProfileId, {
        kind: 'move',
        ids: documents.map((d) => d.id),
      });
      message.success(movedCount === 1 ? 'Document moved.' : `${movedCount} documents moved.`);
      done();
    },
  });
  return {
    destination,
    options,
    libraries,
    libraryId,
    folderId,
    folders,
    count,
    valid,
    move,
    changeLibrary: (id: string) => {
      setLibraryId(id);
      setFolderId(undefined);
      move.reset();
    },
    changeFolder: (id: string | null) => {
      setFolderId(id);
      move.reset();
    },
  };
}
