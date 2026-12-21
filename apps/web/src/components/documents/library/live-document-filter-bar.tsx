'use client';

import { Input, Select, Segmented, Switch } from 'antd';
import { AppstoreOutlined, UnorderedListOutlined } from '@ant-design/icons';
import type {
  DocumentCategoryItem,
  DocumentClassificationItem,
  DocumentLibraryItem,
} from '@v1-docstor/contracts';

interface LiveDocumentFilterBarProps {
  libraryId: string | undefined;
  libraries: DocumentLibraryItem[];
  categories: DocumentCategoryItem[];
  classifications: DocumentClassificationItem[];
  search: string;
  categoryId: string | undefined;
  classificationId: string | undefined;
  includeArchived: boolean;
  viewMode: 'list' | 'grid';
  onLibraryChange: (libraryId: string | undefined) => void;
  onSearchChange: (val: string) => void;
  onCategoryChange: (val: string | undefined) => void;
  onClassificationChange: (val: string | undefined) => void;
  onIncludeArchivedChange: (val: boolean) => void;
  onViewModeChange: (mode: 'list' | 'grid') => void;
}

export function LiveDocumentFilterBar(props: LiveDocumentFilterBarProps) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8E4DD] bg-white p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input.Search
          maxLength={160}
          aria-label="Search document metadata"
          allowClear
          placeholder="Search title, reference or keywords"
          value={props.search}
          onChange={(e) => props.onSearchChange(e.target.value)}
          className="w-64"
        />
        <Select
          allowClear
          placeholder="All libraries"
          value={props.libraryId}
          onChange={props.onLibraryChange}
          className="w-48"
          options={props.libraries.map((l) => ({ value: l.id, label: l.name }))}
        />
        <Select
          allowClear
          placeholder="Category"
          value={props.categoryId}
          onChange={props.onCategoryChange}
          className="w-40"
          options={props.categories.map((c) => ({
            value: c.id,
            label: `${c.code} — ${c.name}`,
          }))}
        />
        <Select
          allowClear
          placeholder="Classification"
          value={props.classificationId}
          onChange={props.onClassificationChange}
          className="w-44"
          options={props.classifications.map((c) => ({ value: c.id, label: c.label }))}
        />
      </div>
      <div className="flex items-center gap-3">
        <span className="flex items-center gap-1.5 text-[12px] text-[#5F5F5F]">
          <Switch
            size="small"
            checked={props.includeArchived}
            onChange={props.onIncludeArchivedChange}
          />
          Archived
        </span>
        <Segmented
          value={props.viewMode}
          onChange={(v) => props.onViewModeChange(v as 'list' | 'grid')}
          options={[
            { value: 'list', icon: <UnorderedListOutlined /> },
            { value: 'grid', icon: <AppstoreOutlined /> },
          ]}
        />
      </div>
    </div>
  );
}
