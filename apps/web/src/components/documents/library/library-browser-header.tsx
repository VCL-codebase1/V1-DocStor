'use client';
import { Button } from 'antd';
import { FolderBack } from '@/components/shared/page-back';
import type { useLibraryBrowser } from '@/hooks/documents/use-library-browser';
import Link from 'next/link';
import { FileAddOutlined, FolderOpenOutlined } from '@ant-design/icons';
import { PageHeader } from '@/components/shared/page-header';
export function LibraryBrowserHeader({ vm }: { vm: ReturnType<typeof useLibraryBrowser> }) {
  return (
    <PageHeader
      refresh={[vm.docsQ, vm.foldersQ]}
      back={
        vm.folderId ? (
          <FolderBack
            label={'Back to ' + (vm.breadcrumbs.at(-2)?.name ?? 'library root')}
            onClick={() => {
              vm.setFolderId(vm.breadcrumbs.at(-2)?.id ?? null);
              vm.setPage(1);
            }}
          />
        ) : vm.libraryId ? (
          vm.fromLibrary ? (
            <Link href={`/documents/libraries/${vm.libraryId}`}>Back to library details</Link>
          ) : (
            <FolderBack
              label="Back to all libraries"
              onClick={() => {
                vm.setLibraryId(undefined);
                vm.setPage(1);
              }}
            />
          )
        ) : vm.filters.personal ? (
          <Link href="/documents">Back to documents</Link>
        ) : vm.search ? (
          <FolderBack
            label="Back to documents"
            onClick={() => {
              vm.setSearch('');
              vm.setPage(1);
            }}
          />
        ) : undefined
      }
      title={
        vm.filters.personal === 'favourites'
          ? 'Favourites'
          : vm.filters.personal === 'recent'
            ? 'Recently accessed'
            : vm.filters.personal === 'owned'
              ? 'Owned by me'
              : 'Document Library'
      }
      description="Browse, search and manage authorised organisational documents."
      actions={
        <>
          <Link href={{ pathname: '/documents/libraries', query: { returnTo: vm.returnTo } }}>
            <Button icon={<FolderOpenOutlined />}>Libraries</Button>
          </Link>
          {vm.canCreateDoc ? (
            <Link href={{ pathname: '/documents/new', query: { returnTo: vm.returnTo } }}>
              <Button type="primary" icon={<FileAddOutlined />}>
                Register document
              </Button>
            </Link>
          ) : null}
        </>
      }
    />
  );
}
