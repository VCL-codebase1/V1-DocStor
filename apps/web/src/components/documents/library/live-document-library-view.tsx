'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { App, Button } from 'antd';
import { FileAddOutlined, FolderOpenOutlined } from '@ant-design/icons';
import type { FolderItem } from '@v1-docstor/contracts';
import { FolderFormModal } from '@/components/documents/library/folder-form-modal';
import { LiveDocumentFilterBar } from '@/components/documents/library/live-document-filter-bar';
import { LiveDocumentGrid } from '@/components/documents/library/live-document-grid';
import { LiveDocumentTable } from '@/components/documents/library/live-document-table';
import { LiveFolderStrip } from '@/components/documents/library/live-folder-strip';
import { DocumentSubnav } from '@/components/documents/shared/document-subnav';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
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

export function LiveDocumentLibraryView() {
  const { message } = App.useApp();
  const { hasPermission } = useTenantApi();
  const [libraryId, setLibraryId] = useState<string | undefined>();
  const [folderId, setFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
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

  return (
    <div className="space-y-2 pb-10">
      <PageHeader
        title="Document Library"
        description="Browse, search and manage authorised organisational documents."
        actions={
          <>
            <Link href="/documents/libraries">
              <Button icon={<FolderOpenOutlined />}>Libraries</Button>
            </Link>
            {canCreateDoc ? (
              <Link href="/documents/new">
                <Button type="primary" icon={<FileAddOutlined />}>
                  Register document
                </Button>
              </Link>
            ) : null}
          </>
        }
      />

      <DocumentSubnav />

      <LiveDocumentFilterBar
        libraryId={libraryId}
        libraries={librariesQ.data?.items ?? []}
        categories={categoriesQ.data ?? []}
        classifications={classificationsQ.data ?? []}
        search={search}
        categoryId={categoryId}
        classificationId={classificationId}
        includeArchived={includeArchived}
        viewMode={viewMode}
        onLibraryChange={(val) => {
          setLibraryId(val);
          setFolderId(null);
          setPage(1);
        }}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        onCategoryChange={(val) => {
          setCategoryId(val);
          setPage(1);
        }}
        onClassificationChange={(val) => {
          setClassificationId(val);
          setPage(1);
        }}
        onIncludeArchivedChange={(val) => {
          setIncludeArchived(val);
          setPage(1);
        }}
        onViewModeChange={setViewMode}
      />

      {libraryId ? (
        <LiveFolderStrip
          folders={visibleFolders}
          breadcrumbs={breadcrumbs}
          canCreate={canCreateFolder}
          onEnterFolder={(id) => {
            setFolderId(id);
            setPage(1);
          }}
          onNewFolder={() => setFolderModalOpen(true)}
        />
      ) : null}

      {docsQ.isLoading ? (
        <LoadingState rows={6} />
      ) : docsQ.isError ? (
        <ErrorState onRetry={() => void docsQ.refetch()} />
      ) : (docsQ.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No documents found"
          description="No authorised documents match your current filters. Register a document or create a library to get started."
          action={
            canCreateDoc ? (
              <Link href="/documents/new">
                <Button type="primary">Register Document</Button>
              </Link>
            ) : null
          }
        />
      ) : viewMode === 'list' ? (
        <LiveDocumentTable
          documents={docsQ.data!.items}
          total={docsQ.data!.total}
          page={page}
          pageSize={pageSize}
          loading={docsQ.isFetching}
          onPageChange={(p, ps) => {
            setPage(p);
            setPageSize(ps);
          }}
        />
      ) : (
        <LiveDocumentGrid documents={docsQ.data!.items} />
      )}

      <FolderFormModal
        open={folderModalOpen}
        editing={null}
        parentFolderName={breadcrumbs[breadcrumbs.length - 1]?.name ?? null}
        submitting={folderMut.create.isPending}
        onCancel={() => setFolderModalOpen(false)}
        onSubmit={async (values) => {
          try {
            await folderMut.create.mutateAsync({ ...values, parentFolderId: folderId });
            message.success('Folder created.');
            setFolderModalOpen(false);
          } catch (err) {
            message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
