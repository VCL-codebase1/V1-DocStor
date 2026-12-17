'use client';

import { PlusOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { FolderIllustration } from '@/components/shared/brand-icons';
import type { LibraryFolder } from '@/types/presentation';

interface FolderCardProps {
  folder: LibraryFolder;
  onOpen: (folderId: string) => void;
}

export function FolderCard({ folder, onOpen }: FolderCardProps) {
  return (
    <button
      type="button"
      onClick={() => onOpen(folder.id)}
      className="group flex w-full flex-col rounded-xl border border-[#E8E4DD] bg-white p-3 text-left transition hover:border-[#CE962F] hover:shadow-sm"
    >
      <div className="mb-3 flex h-24 w-full items-center justify-center rounded-lg bg-[#FCF9F2]">
        <FolderIllustration width={84} height={70} />
      </div>
      <div className="truncate text-sm font-semibold text-[#29251F] group-hover:text-[#764E01]">
        {folder.name}
      </div>
      <div className="mt-0.5 text-xs text-[#5F5F5F]">
        {folder.fileCount} {folder.fileCount === 1 ? 'file' : 'files'} · {folder.sizeLabel}
      </div>
    </button>
  );
}

interface CreateFolderCardProps {
  enabled: boolean;
}

export function CreateFolderCard({ enabled }: CreateFolderCardProps) {
  return (
    <Tooltip
      title={
        enabled
          ? 'Create folder'
          : 'Folder management requires backend storage provisioning (PROMPT-004).'
      }
    >
      <button
        type="button"
        disabled={!enabled}
        className="flex min-h-[158px] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#D8D1C5] bg-[#FCF9F2]/60 p-4 text-center transition disabled:cursor-not-allowed disabled:opacity-75"
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F5ECD9] text-[#764E01]">
          <PlusOutlined />
        </span>
        <span className="text-xs font-semibold text-[#764E01]">Create new folder</span>
      </button>
    </Tooltip>
  );
}
