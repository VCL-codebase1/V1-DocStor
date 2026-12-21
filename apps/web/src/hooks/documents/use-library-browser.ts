'use client';
import { useMemo, useState } from 'react';
import { App } from 'antd';
import type { FolderItem, DocumentListQuery } from '@v1-docstor/contracts';
import {
  useDocumentCategories,
  useDocumentClassifications,
} from '@/hooks/documents/use-document-config';
import { useDocuments } from '@/hooks/documents/use-documents';
import {
  useFolderMutations,
  useLibraries,
  useLibraryFolders,
} from '@/hooks/documents/use-libraries-folders';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

export function useLibraryBrowser(initialSearch: string, personal: DocumentListQuery['personal']) {
  const [filters, setFilters] = useState<Partial<DocumentListQuery>>({ personal });
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [libraryId, setLibraryId] = useState<string | undefined>();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState(initialSearch);
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [classificationId, setClassificationId] = useState<string | undefined>();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [folderModalOpen, setFolderModalOpen] = useState(false);

  const librariesQ = useLibraries({ pageSize: 100 });
  const foldersQ = useLibraryFolders(libraryId);
  const categoriesQ = useDocumentCategories(false);
  const classificationsQ = useDocumentClassifications();
  const docsQ = useDocuments({
    ...filters,
    libraryId,
    folderId: folderId ?? undefined,
    search: search.trim() || undefined,
    categoryId,
    classificationId,
    includeArchived,
    page,
    pageSize,
  });
  const folderMut = useFolderMutations(libraryId);

  const allFolders = useMemo(() => foldersQ.data ?? [], [foldersQ.data]);
  const visibleFolders = useMemo(
    () => allFolders.filter((f) => f.parentFolderId === folderId),
    [allFolders, folderId],
  );
  const breadcrumbs = useMemo(() => {
    const trail: FolderItem[] = [];
    let currentId = folderId;
    const byId = new Map(allFolders.map((f) => [f.id, f]));
    while (currentId) {
      const f = byId.get(currentId);
      if (!f) break;
      trail.unshift(f);
      currentId = f.parentFolderId;
    }
    return trail;
  }, [allFolders, folderId]);

  const canCreateDoc = hasPermission('document:create');
  const canCreateFolder = hasPermission('folder:create') && Boolean(libraryId);

  return {
    filters,
    setFilters,
    message,
    libraryId,
    setLibraryId,
    folderId,
    setFolderId,
    search,
    setSearch,
    categoryId,
    setCategoryId,
    classificationId,
    setClassificationId,
    includeArchived,
    setIncludeArchived,
    viewMode,
    setViewMode,
    page,
    setPage,
    pageSize,
    setPageSize,
    folderModalOpen,
    setFolderModalOpen,
    librariesQ,
    categoriesQ,
    classificationsQ,
    docsQ,
    folderMut,
    visibleFolders,
    breadcrumbs,
    canCreateDoc,
    canCreateFolder,
  };
}
