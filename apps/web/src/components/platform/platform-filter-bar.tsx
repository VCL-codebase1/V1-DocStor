'use client';

import type { ReactNode } from 'react';
import { SearchOutlined } from '@ant-design/icons';
import { Input } from 'antd';

interface PlatformFilterBarProps {
  searchValue: string;
  searchPlaceholder: string;
  onSearchChange: (value: string) => void;
  children?: ReactNode;
}

export function PlatformFilterBar({
  searchValue,
  searchPlaceholder,
  onSearchChange,
  children,
}: PlatformFilterBarProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <Input
        allowClear
        prefix={<SearchOutlined className="text-[#5F5F5F]" />}
        placeholder={searchPlaceholder}
        className="max-w-sm"
        value={searchValue}
        onChange={(e) => onSearchChange(e.target.value)}
      />
      {children}
    </div>
  );
}
