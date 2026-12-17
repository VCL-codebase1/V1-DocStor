'use client';

import { FolderAddOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { DocumentFilterBar } from '@/components/documents/document-filter-bar';
import { DocumentGrid } from '@/components/documents/document-grid';
import { DocumentTable } from '@/components/documents/document-table';
import { FolderStrip } from '@/components/documents/folder-strip';
import { BulkActionBar } from '@/components/shared/bulk-action-bar';
import { DemoBanner } from '@/components/shared/demo-banner';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useDocumentLibrary } from '@/hooks/use-document-library';

export default function DocumentLibraryPage() {
  const lib = useDocumentLibrary();

  return (
    <div className="pb-14">
      <PageHeader
        title="Document Library"
        description="Browse, control and organise controlled documents across authorised companies."
        actions={
          <>
            <Tooltip title="Folder management requires backend provisioning (PROMPT-004).">
              <Button icon={<FolderAddOutlined />} disabled={!lib.capabilities.canManageFolders}>
                New folder
              </Button>
            </Tooltip>
            <Tooltip title="Document upload requires private object storage & RBAC (PROMPT-004).">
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

      <DemoBanner context="Preliminary client-side filtering over synthetic fixtures. Production search, signed downloads and folder mutations connect in PROMPT-004." />

      {lib.viewState === 'loading' ? (
        <LoadingState rows={7} />
      ) : lib.viewState === 'error' ? (
        <ErrorState onRetry={lib.resetFilters} />
      ) : (
        <>
          {lib.viewState !== 'empty' ? (
            <FolderStrip
              folders={lib.visibleFolders}
              breadcrumbs={lib.breadcrumbs}
              canManageFolders={lib.capabilities.canManageFolders}
              onEnterFolder={lib.enterFolder}
            />
          ) : null}

          <DocumentFilterBar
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
