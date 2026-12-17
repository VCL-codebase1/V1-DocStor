'use client';

import { HomeOutlined, RightOutlined } from '@ant-design/icons';
import { Breadcrumb, Button } from 'antd';
import { CreateFolderCard, FolderCard } from '@/components/shared/folder-card';
import type { LibraryFolder } from '@/types/presentation';

interface FolderStripProps {
  folders: LibraryFolder[];
  breadcrumbs: LibraryFolder[];
  canManageFolders: boolean;
  onEnterFolder: (folderId: string | null) => void;
}

export function FolderStrip({
  folders,
  breadcrumbs,
  canManageFolders,
  onEnterFolder,
}: FolderStripProps) {
  return (
    <section aria-label="Folders" className="mb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="m-0 text-base font-semibold text-[#29251F]">
            {breadcrumbs.length > 0 ? 'Subfolders' : 'Recent folders'}
          </h2>
          <p className="m-0 text-xs text-[#5F5F5F]">
            Organisational grouping only — access permissions follow tenant &amp; document policy
          </p>
        </div>

        {breadcrumbs.length > 0 ? (
          <Breadcrumb
            items={[
              {
                title: (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => onEnterFolder(null)}
                    className="px-0"
                  >
                    <HomeOutlined /> Root
                  </Button>
                ),
              },
              ...breadcrumbs.map((folder, index) => ({
                title:
                  index === breadcrumbs.length - 1 ? (
                    <span className="font-medium text-[#29251F]">{folder.name}</span>
                  ) : (
                    <Button
                      type="link"
                      size="small"
                      onClick={() => onEnterFolder(folder.id)}
                      className="px-0"
                    >
                      {folder.name}
                    </Button>
                  ),
              })),
            ]}
          />
        ) : (
          <span className="text-xs font-medium text-[#764E01]">
            Click a folder to scope <RightOutlined style={{ fontSize: 10 }} />
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5">
        {folders.map((folder) => (
          <FolderCard key={folder.id} folder={folder} onOpen={onEnterFolder} />
        ))}
        <CreateFolderCard enabled={canManageFolders} />
      </div>
    </section>
  );
}
