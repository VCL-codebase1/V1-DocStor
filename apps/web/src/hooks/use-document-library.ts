'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { useAuthSession } from '@/hooks/use-auth-session';
import { DEMO_DOCUMENTS, DEMO_FOLDERS } from '@/lib/demo-fixtures';
import { isDemoTenantWorkspace } from '@/lib/workspace-mode';
import type {
  DocumentLibraryFilters,
  LibraryDocument,
  LibraryFolder,
  PermissionScope,
  ViewStateMode,
} from '@/types/presentation';

const EMPTY_FOLDERS: LibraryFolder[] = [];
const EMPTY_DOCUMENTS: LibraryDocument[] = [];

const emptySubscribe = () => () => {};

function readStateQuery(): ViewStateMode {
  if (typeof window === 'undefined') return 'ready';
  const param = new URLSearchParams(window.location.search).get('state');
  return param === 'empty' || param === 'loading' || param === 'error' ? param : 'ready';
}

const INITIAL_FILTERS: DocumentLibraryFilters = {
  query: '',
  companyId: 'all',
  department: 'all',
  category: 'all',
  status: 'all',
  fileKind: 'all',
  classification: 'all',
};

const LIBRARY_CAPABILITIES: PermissionScope = {
  canCreateDocument: false,
  canExportReport: false,
  canManageFolders: false,
  canBulkModify: false,
};

export function useDocumentLibrary() {
  const { userContext } = useAuthSession();
  const isDemoTenant = isDemoTenantWorkspace(userContext);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [overrideState, setOverrideState] = useState<ViewStateMode | null>(null);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [filters, setFilters] = useState<DocumentLibraryFilters>(INITIAL_FILTERS);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const viewState: ViewStateMode = overrideState ?? (isClient ? readStateQuery() : 'ready');

  const sourceFolders = isDemoTenant ? DEMO_FOLDERS : EMPTY_FOLDERS;
  const sourceDocuments = isDemoTenant ? DEMO_DOCUMENTS : EMPTY_DOCUMENTS;

  const visibleFolders = useMemo(
    () => sourceFolders.filter((folder) => folder.parentId === activeFolderId),
    [activeFolderId, sourceFolders],
  );

  const breadcrumbs = useMemo(() => {
    const trail: LibraryFolder[] = [];
    let currentId = activeFolderId;
    while (currentId) {
      const folder = sourceFolders.find((f) => f.id === currentId);
      if (!folder) break;
      trail.unshift(folder);
      currentId = folder.parentId;
    }
    return trail;
  }, [activeFolderId, sourceFolders]);

  const filterOptions = useMemo(() => {
    const companies = Array.from(
      new Map(sourceDocuments.map((d) => [d.companyId, d.companyName])).entries(),
    );
    const departments = Array.from(new Set(sourceDocuments.map((d) => d.department)));
    const categories = Array.from(new Set(sourceDocuments.map((d) => d.category)));
    return { companies, departments, categories };
  }, [sourceDocuments]);

  const filteredDocuments = useMemo(() => {
    if (viewState === 'empty') return [];
    const query = filters.query.trim().toLowerCase();

    return sourceDocuments.filter((doc) => {
      if (activeFolderId && doc.folderId !== activeFolderId) return false;
      if (filters.companyId !== 'all' && doc.companyId !== filters.companyId) return false;
      if (filters.department !== 'all' && doc.department !== filters.department) return false;
      if (filters.category !== 'all' && doc.category !== filters.category) return false;
      if (filters.status !== 'all' && doc.status !== filters.status) return false;
      if (filters.fileKind !== 'all' && doc.fileKind !== filters.fileKind) return false;
      if (filters.classification !== 'all' && doc.classification !== filters.classification) {
        return false;
      }
      if (!query) return true;

      return (
        doc.reference.toLowerCase().includes(query) ||
        doc.title.toLowerCase().includes(query) ||
        doc.department.toLowerCase().includes(query) ||
        doc.category.toLowerCase().includes(query) ||
        doc.ownerName.toLowerCase().includes(query)
      );
    });
  }, [activeFolderId, filters, sourceDocuments, viewState]);

  const hasActiveFilters = useMemo(
    () =>
      filters.query.trim().length > 0 ||
      filters.companyId !== 'all' ||
      filters.department !== 'all' ||
      filters.category !== 'all' ||
      filters.status !== 'all' ||
      filters.fileKind !== 'all' ||
      filters.classification !== 'all',
    [filters],
  );

  return {
    viewState,
    setViewState: (state: ViewStateMode) => setOverrideState(state),
    viewMode,
    setViewMode,
    activeFolderId,
    activeFolder: breadcrumbs[breadcrumbs.length - 1] ?? null,
    breadcrumbs,
    visibleFolders,
    enterFolder: (folderId: string | null) => {
      setActiveFolderId(folderId);
      setSelectedIds([]);
    },
    filters,
    updateFilter: <K extends keyof DocumentLibraryFilters>(
      key: K,
      value: DocumentLibraryFilters[K],
    ) => setFilters((prev) => ({ ...prev, [key]: value })),
    resetFilters: () => {
      setFilters(INITIAL_FILTERS);
      setOverrideState('ready');
    },
    hasActiveFilters,
    filterOptions,
    documents: filteredDocuments,
    totalLibraryCount: viewState === 'empty' ? 0 : sourceDocuments.length,
    selectedIds,
    setSelectedIds,
    toggleSelectId: (id: string) =>
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
      ),
    clearSelection: () => setSelectedIds([]),
    capabilities: LIBRARY_CAPABILITIES,
    isDemo: isDemoTenant,
  };
}
