'use client';

import {
  AppstoreOutlined,
  ClearOutlined,
  FilterOutlined,
  SearchOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons';
import { Button, Input, Popover, Segmented, Select, Tag } from 'antd';
import type { DocumentLibraryFilters } from '@/types/presentation';

interface DocumentFilterBarProps {
  headingLabel?: string;
  displayedCount?: number;
  totalCount: number;
  filters: DocumentLibraryFilters;
  hasActiveFilters: boolean;
  viewMode: 'list' | 'grid';
  options: {
    companies: Array<[string, string]>;
    departments: string[];
    categories: string[];
  };
  onFilterChange: <K extends keyof DocumentLibraryFilters>(
    key: K,
    value: DocumentLibraryFilters[K],
  ) => void;
  onReset: () => void;
  onViewModeChange: (mode: 'list' | 'grid') => void;
}

export function DocumentFilterBar({
  headingLabel = 'All documents',
  displayedCount,
  totalCount,
  filters,
  hasActiveFilters,
  viewMode,
  options,
  onFilterChange,
  onReset,
  onViewModeChange,
}: DocumentFilterBarProps) {
  const extraFilterContent = (
    <div className="w-64 space-y-3">
      <div>
        <div className="mb-1 text-xs font-medium text-[#5F5F5F]">Department</div>
        <Select
          className="w-full"
          aria-label="Filter by department"
          value={filters.department}
          onChange={(v) => onFilterChange('department', v)}
          options={[
            { value: 'all', label: 'All departments' },
            ...options.departments.map((d) => ({ value: d, label: d })),
          ]}
        />
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-[#5F5F5F]">Category</div>
        <Select
          className="w-full"
          aria-label="Filter by category"
          value={filters.category}
          onChange={(v) => onFilterChange('category', v)}
          options={[
            { value: 'all', label: 'All categories' },
            ...options.categories.map((c) => ({ value: c, label: c })),
          ]}
        />
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-[#5F5F5F]">Classification</div>
        <Select
          className="w-full"
          aria-label="Filter by classification"
          value={filters.classification}
          onChange={(v) => onFilterChange('classification', v)}
          options={[
            { value: 'all', label: 'All classifications' },
            { value: 'public', label: 'Public' },
            { value: 'internal', label: 'Internal' },
            { value: 'confidential', label: 'Confidential' },
            { value: 'restricted', label: 'Restricted' },
          ]}
        />
      </div>
    </div>
  );

  return (
    <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-2">
        <h2 className="m-0 text-base font-semibold text-[#29251F]">{headingLabel}</h2>
        <Tag style={{ marginInlineEnd: 0, fontWeight: 600 }}>
          {(displayedCount ?? totalCount).toLocaleString()}
        </Tag>
      </div>

      <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:justify-end">
        <Input
          allowClear
          aria-label="Search documents"
          placeholder="Search this library"
          prefix={<SearchOutlined className="text-[#5C564E]" />}
          value={filters.query}
          onChange={(e) => onFilterChange('query', e.target.value)}
          className="w-full sm:w-52"
        />

        <Select
          aria-label="Filter by company"
          value={filters.companyId}
          onChange={(v) => onFilterChange('companyId', v)}
          className="min-w-36 flex-1 sm:flex-none"
          options={[
            { value: 'all', label: 'Company: All' },
            ...options.companies.map(([id, name]) => ({ value: id, label: name })),
          ]}
        />

        <Select
          aria-label="Filter by lifecycle status"
          value={filters.status}
          onChange={(v) => onFilterChange('status', v)}
          className="min-w-36 flex-1 sm:flex-none"
          options={[
            { value: 'all', label: 'Status: All' },
            { value: 'effective', label: 'Effective' },
            { value: 'approved', label: 'Approved' },
            { value: 'pending_approval', label: 'Pending approval' },
            { value: 'draft', label: 'Draft' },
            { value: 'expired', label: 'Expired' },
            { value: 'archived', label: 'Archived' },
          ]}
        />

        <Select
          aria-label="Filter by file type"
          value={filters.fileKind}
          onChange={(v) => onFilterChange('fileKind', v)}
          className="min-w-28 flex-1 sm:flex-none"
          options={[
            { value: 'all', label: 'Type: All' },
            { value: 'pdf', label: 'PDF' },
            { value: 'docx', label: 'DOCX' },
            { value: 'xlsx', label: 'XLSX' },
          ]}
        />

        <Popover
          content={extraFilterContent}
          title="Additional filters"
          trigger="click"
          placement="bottomRight"
        >
          <Button icon={<FilterOutlined />}>Filters</Button>
        </Popover>

        {hasActiveFilters ? (
          <Button icon={<ClearOutlined />} onClick={onReset}>
            Clear
          </Button>
        ) : null}

        <Segmented
          aria-label="Switch library view"
          value={viewMode}
          onChange={(val) => onViewModeChange(val as 'list' | 'grid')}
          options={[
            { value: 'list', icon: <UnorderedListOutlined aria-label="List view" /> },
            { value: 'grid', icon: <AppstoreOutlined aria-label="Grid view" /> },
          ]}
        />
      </div>
    </div>
  );
}
