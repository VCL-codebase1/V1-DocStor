'use client';

import { useMemo, useState } from 'react';
import { LockOutlined, SearchOutlined } from '@ant-design/icons';
import { Button, Card, Checkbox, Input, Space, Tag, Tooltip, Typography } from 'antd';
import type { PermissionCatalogueItem } from '@v1-docstor/contracts';
import { BRAND_COLORS, UI_COLORS } from '@/theme/brand-theme';

interface PermissionMatrixProps {
  permissions: PermissionCatalogueItem[];
  selectedCodes: string[];
  onChange: (nextCodes: string[]) => void;
  disabled?: boolean;
}

export function PermissionMatrix({
  permissions,
  selectedCodes,
  onChange,
  disabled = false,
}: PermissionMatrixProps) {
  const [search, setSearch] = useState('');
  const selectedSet = useMemo(() => new Set(selectedCodes), [selectedCodes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return permissions;
    return permissions.filter(
      (p) =>
        p.code.toLowerCase().includes(q) ||
        p.module.toLowerCase().includes(q) ||
        p.actionGroup.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q),
    );
  }, [permissions, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, PermissionCatalogueItem[]>();
    for (const perm of filtered) {
      const existing = map.get(perm.module) ?? [];
      existing.push(perm);
      map.set(perm.module, existing);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const delegableCodes = useMemo(
    () => permissions.filter((p) => p.canDelegate).map((p) => p.code),
    [permissions],
  );

  const toggleCode = (code: string, checked: boolean) => {
    const next = new Set(selectedSet);
    if (checked) {
      next.add(code);
    } else {
      next.delete(code);
    }
    onChange(Array.from(next).sort());
  };

  const toggleModule = (items: PermissionCatalogueItem[], select: boolean) => {
    const next = new Set(selectedSet);
    for (const item of items) {
      if (!item.canDelegate && select) continue;
      if (select) {
        next.add(item.code);
      } else if (item.canDelegate) {
        next.delete(item.code);
      }
    }
    onChange(Array.from(next).sort());
  };

  const handleSelectAllDelegable = () => {
    const next = new Set(selectedSet);
    for (const code of delegableCodes) {
      next.add(code);
    }
    onChange(Array.from(next).sort());
  };

  const handleClearDelegable = () => {
    const delegableSet = new Set(delegableCodes);
    onChange(selectedCodes.filter((code) => !delegableSet.has(code)));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Input
          allowClear
          prefix={<SearchOutlined />}
          placeholder="Search permissions by code, module, or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />
        <Space wrap>
          <Tag color="default">{selectedCodes.length} selected</Tag>
          {!disabled ? (
            <>
              <Button size="small" onClick={handleSelectAllDelegable}>
                Select all delegable
              </Button>
              <Button size="small" onClick={handleClearDelegable}>
                Clear delegable
              </Button>
            </>
          ) : null}
        </Space>
      </div>

      {grouped.length === 0 ? (
        <Card style={{ borderColor: UI_COLORS.border }}>
          <Typography.Text type="secondary">
            No permissions match your search filter.
          </Typography.Text>
        </Card>
      ) : (
        <div className="space-y-3">
          {grouped.map(([moduleName, items]) => {
            const moduleDelegable = items.filter((i) => i.canDelegate);
            const selectedInModule = items.filter((i) => selectedSet.has(i.code)).length;
            return (
              <Card
                key={moduleName}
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
                      <Button type="link" size="small" onClick={() => toggleModule(items, true)}>
                        Select module
                      </Button>
                      <Button type="link" size="small" onClick={() => toggleModule(items, false)}>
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
                    const tooltipText = !perm.canDelegate
                      ? 'You cannot grant or revoke a permission outside your own delegation ceiling.'
                      : undefined;
                    return (
                      <div
                        key={perm.code}
                        className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-start sm:justify-between"
                      >
                        <div className="flex items-start gap-2.5">
                          <Tooltip title={tooltipText}>
                            <span>
                              <Checkbox
                                checked={checked}
                                disabled={isLocked}
                                onChange={(e) => toggleCode(perm.code, e.target.checked)}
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
                              {!perm.moduleAvailable ? (
                                <Tag color="default">Upcoming module</Tag>
                              ) : null}
                              {!perm.canDelegate ? (
                                <Tag icon={<LockOutlined />} color="warning">
                                  Above your ceiling
                                </Tag>
                              ) : null}
                            </div>
                            <div
                              className="mt-0.5 text-[12px]"
                              style={{ color: UI_COLORS.textSecondary }}
                            >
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
          })}
        </div>
      )}
    </div>
  );
}
