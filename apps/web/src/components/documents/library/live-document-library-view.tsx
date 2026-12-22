'use client';

import { Suspense } from 'react';
import { LibraryBrowserHeader } from './library-browser-header';
import { DocumentBulkActions } from '../bulk/document-bulk-actions';
import { useLibraryBrowser } from '@/hooks/documents/use-library-browser';
import Link from 'next/link';
import { AdvancedFilters } from './advanced-filters';
import { Button, Pagination } from 'antd';

import type { DocumentListQuery } from '@v1-docstor/contracts';
import { FolderFormModal } from '@/components/documents/library/folder-form-modal';
import { LiveDocumentFilterBar } from '@/components/documents/library/live-document-filter-bar';
import { LiveDocumentGrid } from '@/components/documents/library/live-document-grid';
import { LiveDocumentTable } from '@/components/documents/library/live-document-table';
import { LiveFolderStrip } from '@/components/documents/library/live-folder-strip';
import { DocumentSubnav } from '@/components/documents/shared/document-subnav';

import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
export function LiveDocumentLibraryView(props: Parameters<typeof LibraryBrowser>[0]) {
  return (
    <Suspense fallback={<LoadingState rows={6} />}>
      <LibraryBrowser {...props} />
    </Suspense>
  );
}
function LibraryBrowser({
  initialSearch = '',
  personal,
}: {
  initialSearch?: string;
  personal?: DocumentListQuery['personal'];
}) {
  const vm = useLibraryBrowser(initialSearch, personal);

  return (
    <div className={vm.moves.selected.length ? 'space-y-2 pb-40 sm:pb-24' : 'space-y-2 pb-10'}>
      <LibraryBrowserHeader vm={vm} />
      <DocumentSubnav returnTo={vm.returnTo} />

      <LiveDocumentFilterBar
        libraryId={vm.libraryId}
        libraries={vm.librariesQ.data?.items ?? []}
        categories={vm.categoriesQ.data ?? []}
        classifications={vm.classificationsQ.data ?? []}
        search={vm.search}
        categoryId={vm.categoryId}
        classificationId={vm.classificationId}
        includeArchived={vm.includeArchived}
        viewMode={vm.viewMode}
        onLibraryChange={(val) => {
          vm.setLibraryId(val);
          vm.setFolderId(null);
          vm.setPage(1);
        }}
        onSearchChange={(val) => {
          vm.setSearch(val);
          vm.setPage(1);
        }}
        onCategoryChange={(val) => {
          vm.setCategoryId(val);
          vm.setPage(1);
        }}
        onClassificationChange={(val) => {
          vm.setClassificationId(val);
          vm.setPage(1);
        }}
        onIncludeArchivedChange={(val) => {
          vm.setIncludeArchived(val);
          vm.setPage(1);
        }}
        onViewModeChange={vm.setViewMode}
      />

      <AdvancedFilters
        filters={vm.filters}
        change={(patch) => {
          vm.setFilters({ ...vm.filters, ...patch });
          vm.setPage(1);
        }}
        clear={() => {
          vm.setFilters({ personal });
          vm.setPage(1);
          vm.setLibraryId(undefined);
          vm.setFolderId(null);
          vm.setSearch('');
          vm.setIncludeArchived(false);
          vm.setCategoryId(undefined);
          vm.setClassificationId(undefined);
        }}
      />
      {vm.libraryId ? (
        <LiveFolderStrip
          dropProps={vm.moves.dropProps}
          folders={vm.visibleFolders}
          breadcrumbs={vm.breadcrumbs}
          canCreate={vm.canCreateFolder}
          onEnterFolder={(id) => {
            vm.setFolderId(id);
            vm.setPage(1);
          }}
          onNewFolder={() => vm.setFolderModalOpen(true)}
        />
      ) : null}

      <DocumentBulkActions key={vm.moves.scope} moves={vm.moves} />
      {vm.docsQ.isLoading ? (
        <LoadingState rows={6} />
      ) : vm.docsQ.isError ? (
        <ErrorState onRetry={() => void vm.docsQ.refetch()} />
      ) : (vm.docsQ.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          title="No documents found"
          description="No authorised documents match your current filters. Register a document or create a library to get started."
          action={
            vm.page > 1 ? (
              <Button onClick={() => vm.setPage(vm.page - 1)}>Previous page</Button>
            ) : vm.canCreateDoc ? (
              <Link href={{ pathname: '/documents/new', query: { returnTo: vm.returnTo } }}>
                <Button type="primary">Register Document</Button>
              </Link>
            ) : null
          }
        />
      ) : vm.viewMode === 'list' ? (
        <LiveDocumentTable
          moves={vm.moves}
          returnTo={vm.returnTo}
          documents={vm.docsQ.data!.items}
          total={vm.docsQ.data!.total}
          page={vm.page}
          pageSize={vm.pageSize}
          loading={vm.docsQ.isFetching}
          onPageChange={(p, ps) => {
            vm.setPage(p);
            vm.setPageSize(ps);
          }}
        />
      ) : (
        <>
          <LiveDocumentGrid
            moves={vm.moves}
            returnTo={vm.returnTo}
            documents={vm.docsQ.data!.items}
          />
          <Pagination
            current={vm.page}
            pageSize={vm.pageSize}
            total={vm.docsQ.data!.total}
            onChange={(n, size) => {
              vm.setPage(n);
              vm.setPageSize(size);
            }}
          />
        </>
      )}

      <FolderFormModal
        open={vm.folderModalOpen}
        editing={null}
        parentFolderName={vm.breadcrumbs[vm.breadcrumbs.length - 1]?.name ?? null}
        submitting={vm.folderMut.create.isPending}
        onCancel={() => vm.setFolderModalOpen(false)}
        onSubmit={async (values) => {
          try {
            await vm.folderMut.create.mutateAsync({ ...values, parentFolderId: vm.folderId });
            vm.message.success('Folder created.');
            vm.setFolderModalOpen(false);
          } catch (err) {
            vm.message.error((err as Error).message);
          }
        }}
      />
    </div>
  );
}
