'use client';

import type { DocumentMoves } from '@/hooks/documents/use-document-moves';
import { Breadcrumb, Button, Card } from 'antd';
import { FolderAddOutlined, FolderOutlined, HomeOutlined } from '@ant-design/icons';
import type { FolderItem } from '@v1-docstor/contracts';
import { BRAND_COLORS } from '@/theme/brand-theme';

interface LiveFolderStripProps {
  dropProps: DocumentMoves['dropProps'];
  folders: FolderItem[];
  breadcrumbs: FolderItem[];
  canCreate: boolean;
  onEnterFolder: (folderId: string | null) => void;
  onNewFolder: () => void;
}

export function LiveFolderStrip({
  dropProps,
  folders,
  breadcrumbs,
  canCreate,
  onEnterFolder,
  onNewFolder,
}: LiveFolderStripProps) {
  return (
    <div className="mb-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Breadcrumb
          items={[
            {
              title: (
                <button
                  type="button"
                  {...dropProps(null)}
                  onClick={() => onEnterFolder(null)}
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[13px] text-[#5F5F5F] hover:text-[#764E01]"
                >
                  <HomeOutlined /> Root
                </button>
              ),
            },
            ...breadcrumbs.map((crumb) => ({
              title: (
                <button
                  type="button"
                  {...dropProps(crumb.id)}
                  onClick={() => onEnterFolder(crumb.id)}
                  className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-[#29251F] hover:text-[#764E01]"
                >
                  {crumb.name}
                </button>
              ),
            })),
          ]}
        />
        {canCreate ? (
          <Button size="small" icon={<FolderAddOutlined />} onClick={onNewFolder}>
            New folder
          </Button>
        ) : null}
      </div>

      {folders.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {folders.map((folder) => (
            <Card
              key={folder.id}
              {...dropProps(folder.id)}
              hoverable
              size="small"
              onClick={() => onEnterFolder(folder.id)}
              className="border-[#E8E4DD]"
            >
              <div className="flex items-center gap-3">
                <FolderOutlined style={{ fontSize: 22, color: BRAND_COLORS.sunsetYellow }} />
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-[#29251F]">
                    {folder.name}
                  </div>
                  <div className="text-[11.5px] text-[#5F5F5F]">
                    {folder.documentCount} docs · {folder.childFolderCount} subfolders
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}
