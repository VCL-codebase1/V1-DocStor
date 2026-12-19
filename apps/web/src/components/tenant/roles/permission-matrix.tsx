'use client';

import { useMemo, useState } from 'react';
import { SearchOutlined } from '@ant-design/icons';
import { Button, Card, Input, Space, Tag, Typography } from 'antd';
import type { PermissionCatalogueItem } from '@v1-docstor/contracts';
import { PermissionModuleCard } from '@/components/tenant/roles/permission-module-card';
import { UI_COLORS } from '@/theme/brand-theme';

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

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = !q
      ? permissions
      : permissions.filter(
          (p) =>
            p.code.toLowerCase().includes(q) ||
            p.module.toLowerCase().includes(q) ||
            p.actionGroup.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q),
        );
    const map = new Map<string, PermissionCatalogueItem[]>();
    for (const perm of filtered) {
      const existing = map.get(perm.module) ?? [];
      existing.push(perm);
      map.set(perm.module, existing);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [permissions, search]);

  const delegableCodes = useMemo(
    () => permissions.filter((p) => p.canDelegate).map((p) => p.code),
    [permissions],
  );

  const toggleCode = (code: string, checked: boolean) => {
    const next = new Set(selectedSet);
    if (checked) next.add(code);
    else next.delete(code);
    onChange(Array.from(next).sort());
  };

  const toggleModule = (items: PermissionCatalogueItem[], select: boolean) => {
    const next = new Set(selectedSet);
    for (const item of items) {
      if (select && item.canDelegate) next.add(item.code);
      else if (!select && item.canDelegate) next.delete(item.code);
    }
    onChange(Array.from(next).sort());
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
              <Button
                size="small"
                onClick={() =>
                  onChange(Array.from(new Set([...selectedCodes, ...delegableCodes])).sort())
                }
              >
                Select all delegable
              </Button>
              <Button
                size="small"
                onClick={() => {
                  const delegableSet = new Set(delegableCodes);
                  onChange(selectedCodes.filter((code) => !delegableSet.has(code)));
                }}
              >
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
          {grouped.map(([moduleName, items]) => (
            <PermissionModuleCard
              key={moduleName}
              moduleName={moduleName}
              items={items}
              selectedSet={selectedSet}
              disabled={disabled}
              onToggleCode={toggleCode}
              onToggleModule={toggleModule}
            />
          ))}
        </div>
      )}
    </div>
  );
}
