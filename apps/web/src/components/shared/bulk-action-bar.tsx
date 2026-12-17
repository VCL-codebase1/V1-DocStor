'use client';

import {
  CheckCircleFilled,
  CloseOutlined,
  DownloadOutlined,
  FolderOutlined,
  InboxOutlined,
  ShareAltOutlined,
} from '@ant-design/icons';
import { Button, Tooltip } from 'antd';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface BulkActionBarProps {
  selectedCount: number;
  canModify: boolean;
  onClear: () => void;
}

const UNAVAILABLE_TIP = 'Bulk document actions are not yet enabled in preview mode.';

export function BulkActionBar({ selectedCount, canModify, onClear }: BulkActionBarProps) {
  if (selectedCount === 0) return null;

  return (
    <div
      data-testid="bulk-action-bar"
      className="fixed bottom-5 left-1/2 z-30 flex max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-white shadow-lg"
      style={{ backgroundColor: UI_COLORS.bulkBarBg }}
    >
      <span className="flex items-center gap-2 pr-2 text-sm font-semibold">
        <CheckCircleFilled style={{ color: BRAND_COLORS.sunsetYellow }} />
        <span>
          {selectedCount} {selectedCount === 1 ? 'document' : 'documents'} selected
        </span>
      </span>

      <span className="hidden h-4 w-px bg-white/20 sm:inline-block" />

      <Tooltip title={UNAVAILABLE_TIP}>
        <Button
          size="small"
          type="text"
          disabled={!canModify}
          style={{ color: '#D6CFC4' }}
          icon={<FolderOutlined />}
        >
          Move
        </Button>
      </Tooltip>
      <Tooltip title={UNAVAILABLE_TIP}>
        <Button
          size="small"
          type="text"
          disabled={!canModify}
          style={{ color: '#D6CFC4' }}
          icon={<ShareAltOutlined />}
        >
          Share
        </Button>
      </Tooltip>
      <Tooltip title={UNAVAILABLE_TIP}>
        <Button
          size="small"
          type="text"
          disabled={!canModify}
          style={{ color: '#D6CFC4' }}
          icon={<DownloadOutlined />}
        >
          Download
        </Button>
      </Tooltip>
      <Tooltip title={UNAVAILABLE_TIP}>
        <Button
          size="small"
          type="text"
          disabled={!canModify}
          style={{ color: '#D6CFC4' }}
          icon={<InboxOutlined />}
        >
          Archive
        </Button>
      </Tooltip>

      <Button
        size="small"
        type="text"
        aria-label="Clear selection"
        onClick={onClear}
        style={{ color: '#FFFFFF' }}
        icon={<CloseOutlined />}
      />
    </div>
  );
}
