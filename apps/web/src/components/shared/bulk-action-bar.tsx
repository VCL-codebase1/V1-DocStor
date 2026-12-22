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

const commands = [
  ['move', 'Move', FolderOutlined],
  ['share', 'Share', ShareAltOutlined],
  ['download', 'Download', DownloadOutlined],
  ['archive', 'Archive', InboxOutlined],
] as const;
export type BulkAction = (typeof commands)[number][0];
interface BulkActionBarProps {
  selectedCount: number;
  onClear: () => void;
  onAction?: (action: BulkAction) => void;
  disabledReasons?: Partial<Record<BulkAction, string>>;
  busy?: BulkAction;
}

export function BulkActionBar({
  selectedCount,
  onAction,
  onClear,
  disabledReasons,
  busy,
}: BulkActionBarProps) {
  if (!selectedCount) return null;
  return (
    <div
      data-testid="bulk-action-bar"
      role="group"
      aria-label="Selected document actions"
      className="fixed bottom-5 z-30 flex -translate-x-1/2 flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl px-4 py-2.5 text-white shadow-lg"
      style={{
        width: 'max-content',
        backgroundColor: UI_COLORS.bulkBarBg,
        left: 'calc(50% + var(--workspace-inset, 0px) / 2)',
        maxWidth: 'calc(100vw - var(--workspace-inset, 0px) - 24px)',
      }}
    >
      <span className="flex items-center gap-2 pr-2 text-sm font-semibold" aria-live="polite">
        <CheckCircleFilled aria-hidden style={{ color: BRAND_COLORS.sunsetYellow }} />
        <span>
          {selectedCount} {selectedCount === 1 ? 'document' : 'documents'} selected
        </span>
      </span>
      <span className="hidden h-4 w-px bg-white/20 sm:inline-block" />
      <div className="order-last grid w-full grid-cols-2 gap-1 sm:order-none sm:flex sm:w-auto sm:flex-wrap sm:justify-center">
        {commands.map(([key, label, Icon]) => {
          const reason = onAction
            ? disabledReasons?.[key]
            : 'Bulk document actions are unavailable in preview mode.';
          return (
            <Tooltip key={key} title={reason}>
              <span>
                <Button
                  type="text"
                  size="small"
                  aria-label={label}
                  disabled={!!reason || !!busy}
                  loading={busy === key}
                  style={{ color: 'inherit', opacity: reason ? 0.6 : 1 }}
                  onClick={() => onAction?.(key)}
                  icon={<Icon aria-hidden />}
                >
                  {label}
                </Button>
              </span>
            </Tooltip>
          );
        })}
      </div>
      <Button
        type="text"
        size="small"
        aria-label="Clear selection"
        disabled={!!busy}
        onClick={onClear}
        style={{ color: 'inherit' }}
        icon={<CloseOutlined aria-hidden />}
      />
    </div>
  );
}
