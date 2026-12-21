'use client';

import { FolderAddOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { DocumentFilterBar } from '@/components/documents/document-filter-bar';
import { DocumentGrid } from '@/components/documents/document-grid';
import { DocumentTable } from '@/components/documents/document-table';
import { FolderStrip } from '@/components/documents/folder-strip';
import { LiveDocumentLibraryView } from '@/components/documents/library/live-document-library-view';
import { BulkActionBar } from '@/components/shared/bulk-action-bar';
import { DemoBanner } from '@/components/shared/demo-banner';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useDocumentLibrary } from '@/hooks/use-document-library';

export function DocumentLibraryView({
  search,
  personal,
}: {
  search?: string;
  personal?: 'recent' | 'owned' | 'favourites';
}) {
  const lib = useDocumentLibrary();

  if (!lib.isDemo) {
    return (
      <LiveDocumentLibraryView
        key={JSON.stringify([search, personal])}
        initialSearch={search}
        personal={personal}
      />
    );
  }

  return (
    <div className="pb-14">
      <PageHeader
        title="Document Library"
        description="Browse, control and organise controlled documents across authorised companies."
        actions={
          <>
            <Tooltip
              title={
                lib.isDemo
                  ? 'Folder creation is not yet enabled in preview mode.'
                  : 'Folder management will be enabled in the next release.'
              }
            >
              <Button icon={<FolderAddOutlined />} disabled={!lib.capabilities.canManageFolders}>
                New folder
              </Button>
            </Tooltip>
            <Tooltip
              title={
                lib.isDemo
                  ? 'Document upload is not yet enabled in preview mode.'
                  : 'Document upload will be enabled in the next release.'
              }
            >
              <Button
                type="primary"
                icon={<UploadOutlined />}
                disabled={!lib.capabilities.canCreateDocument}
              >
                Upload document
              </Button>
            </Tooltip>
          </>
        }
      />

      {lib.isDemo ? (
        <DemoBanner context="Showing demonstration documents. Filtering runs locally on sample data; live search, secure downloads and folder management are not yet enabled." />
      ) : null}

      {lib.viewState === 'loading' ? (
        <LoadingState rows={7} />
      ) : lib.viewState === 'error' ? (
        <ErrorState onRetry={lib.resetFilters} />
      ) : (
        <>
          {lib.viewState !== 'empty' && (lib.isDemo || lib.visibleFolders.length > 0) ? (
            <FolderStrip
              folders={lib.visibleFolders}
              breadcrumbs={lib.breadcrumbs}
              canManageFolders={lib.capabilities.canManageFolders}
              onEnterFolder={lib.enterFolder}
            />
          ) : null}

          <DocumentFilterBar
            headingLabel={lib.activeFolder ? lib.activeFolder.name : 'All documents'}
            displayedCount={lib.documents.length}
            totalCount={lib.totalLibraryCount}
            filters={lib.filters}
            hasActiveFilters={lib.hasActiveFilters}
            viewMode={lib.viewMode}
            options={lib.filterOptions}
            onFilterChange={lib.updateFilter}
            onReset={lib.resetFilters}
            onViewModeChange={lib.setViewMode}
          />

          {lib.documents.length === 0 ? (
            <EmptyState
              title={
                lib.hasActiveFilters ? 'No matching documents found' : 'This library view is empty'
              }
              description={
                lib.hasActiveFilters
                  ? 'Adjust your search query or clear active filters to see controlled records.'
                  : 'Controlled documents will appear here once uploaded or registered.'
              }
              action={
                lib.hasActiveFilters || lib.activeFolderId || lib.viewState === 'empty' ? (
                  <Button
                    type="primary"
                    onClick={() => {
                      lib.enterFolder(null);
                      lib.resetFilters();
                    }}
                  >
                    Reset Library View
                  </Button>
                ) : null
              }
            />
          ) : lib.viewMode === 'list' ? (
            <DocumentTable
              documents={lib.documents}
              selectedIds={lib.selectedIds}
              onSelectionChange={lib.setSelectedIds}
            />
          ) : (
            <DocumentGrid
              documents={lib.documents}
              selectedIds={lib.selectedIds}
              onToggleSelect={lib.toggleSelectId}
            />
          )}
        </>
      )}

      <BulkActionBar
        selectedCount={lib.selectedIds.length}
        canModify={lib.capabilities.canBulkModify}
        onClear={lib.clearSelection}
      />
    </div>
  );
}
