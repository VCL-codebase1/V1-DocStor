'use client';

import { LockOutlined } from '@ant-design/icons';
import { Button, Card, Checkbox, Space, Tag, Tooltip } from 'antd';
import type { PermissionCatalogueItem } from '@v1-docstor/contracts';
import { permissionRestriction } from '@/lib/permission-comparison';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface PermissionModuleCardProps {
  moduleName: string;
  items: PermissionCatalogueItem[];
  selectedSet: Set<string>;
  disabled: boolean;
  onToggleCode: (code: string, checked: boolean) => void;
  onToggleModule: (items: PermissionCatalogueItem[], select: boolean) => void;
}

export function PermissionModuleCard({
  moduleName,
  items,
  selectedSet,
  disabled,
  onToggleCode,
  onToggleModule,
}: PermissionModuleCardProps) {
  const moduleDelegable = items.filter((i) => i.canDelegate);
  const selectedInModule = items.filter((i) => selectedSet.has(i.code)).length;

  return (
    <Card
      size="small"
      style={{ borderColor: UI_COLORS.border }}
      title={
        <div className="flex flex-wrap items-center gap-2">
          <span className="capitalize">{moduleName.replace(/_/g, ' ')}</span>
          <Tag>
            {selectedInModule}/{items.length}
          </Tag>
        </div>
      }
      extra={
        !disabled && moduleDelegable.length > 0 ? (
          <Space size="small">
            <Button type="link" size="small" onClick={() => onToggleModule(items, true)}>
              Select module
            </Button>
            <Button type="link" size="small" onClick={() => onToggleModule(items, false)}>
              Clear
            </Button>
          </Space>
        ) : null
      }
    >
      <div className="divide-y" style={{ borderColor: UI_COLORS.border }}>
        {items.map((perm) => {
          const checked = selectedSet.has(perm.code);
          const isLocked = disabled || !perm.canDelegate;
          const restriction = permissionRestriction(perm);
          return (
            <div
              key={perm.code}
              className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                <Tooltip title={restriction?.reason}>
                  <span>
                    <Checkbox
                      checked={checked}
                      disabled={isLocked}
                      onChange={(e) => onToggleCode(perm.code, e.target.checked)}
                    />
                  </span>
                </Tooltip>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <code className="text-[12px] font-semibold">{perm.code}</code>
                    {perm.isPrivileged ? (
                      <Tag
                        style={{
                          backgroundColor: BRAND_COLORS.sunsetYellowSoft,
                          borderColor: BRAND_COLORS.sunsetYellow,
                          color: BRAND_COLORS.sunsetYellowInk,
                        }}
                      >
                        Privileged (MFA)
                      </Tag>
                    ) : null}
                    {!perm.moduleAvailable ? <Tag color="default">Upcoming module</Tag> : null}
                    {restriction ? (
                      <Tooltip title={restriction.reason}>
                        <Tag
                          icon={<LockOutlined />}
                          color={perm.heldInScope ? 'default' : 'warning'}
                        >
                          {restriction.label}
                        </Tag>
                      </Tooltip>
                    ) : null}
                  </div>
                  <div className="mt-0.5 text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                    {perm.description}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap gap-1 pl-6 sm:pl-0">
                {perm.supportedScopes.map((s) => (
                  <Tag key={s} variant="outlined" style={{ marginInlineEnd: 0 }}>
                    {s}
                  </Tag>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
