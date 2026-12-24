'use client';
import { usePathname, useSearchParams } from 'next/navigation';
import { readLibraryLocation, libraryReturnTo } from './library-location';
import { useDocumentMoves } from './use-document-moves';
import { useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import {
  documentListQuerySchema,
  type FolderItem,
  type DocumentListQuery,
} from '@v1-docstor/contracts';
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
  const params = useSearchParams();
  const path = usePathname();
  const [initial] = useState(() =>
    readLibraryLocation(new URLSearchParams(params.toString()), documentListQuerySchema, personal),
  );
  const [filters, setFilters] = useState<Partial<DocumentListQuery>>(initial.filters);
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [libraryId, setLibraryId] = useState<string | undefined>(initial.libraryId);
  const [folderId, setFolderId] = useState<string | null>(initial.folderId);
  const [search, setSearch] = useState(initial.search ?? initialSearch);
  const [categoryId, setCategoryId] = useState<string | undefined>(initial.categoryId);
  const [classificationId, setClassificationId] = useState<string | undefined>(
    initial.classificationId,
  );
  const [includeArchived, setIncludeArchived] = useState(initial.includeArchived);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>(initial.viewMode);
  const [page, setPage] = useState(initial.page);
  const [pageSize, setPageSize] = useState(initial.pageSize);
  const [folderModalOpen, setFolderModalOpen] = useState(false);

  const librariesQ = useLibraries({ pageSize: 100 });
  const foldersQ = useLibraryFolders(libraryId);
  const categoriesQ = useDocumentCategories(false);
  const classificationsQ = useDocumentClassifications();
  // Wait for a pause in typing. Page, folder, date and dropdown changes stay immediate.
  const { reference, companyName, departmentName, ownerName } = filters;
  const text = useMemo(
    () => ({
      search: search.trim() || undefined,
      reference,
      companyName,
      departmentName,
      ownerName,
    }),
    [search, reference, companyName, departmentName, ownerName],
  );
  const [submittedText, setSubmittedText] = useState(text);
  useEffect(() => {
    const timer = window.setTimeout(() => setSubmittedText(text), 300);
    return () => window.clearTimeout(timer);
  }, [text]);
  const query = {
    ...filters,
    ...submittedText,
    libraryId,
    folderId: folderId ?? undefined,
    categoryId,
    classificationId,
    includeArchived,
    page,
    pageSize,
    rootOnly:
      libraryId && !folderId && !submittedText.search && !submittedText.reference
        ? true
        : undefined,
  };
  const docsQ = useDocuments(query);
  const moves = useDocumentMoves(docsQ.isError ? [] : (docsQ.data?.items ?? []), libraryId, query);
  const fromLibrary = initial.fromLibrary && initial.libraryId === libraryId;
  const returnTo = libraryReturnTo(path, query, viewMode === 'grid', fromLibrary);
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
    moves,
    returnTo,
    fromLibrary,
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
    foldersQ,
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
