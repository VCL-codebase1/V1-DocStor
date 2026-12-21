'use client';
import { Button, Collapse, Input, Select } from 'antd';
import {
  DOCUMENT_LIFECYCLE_STATUSES,
  DOCUMENT_TYPES,
  FILE_PROCESSING_STATUSES,
  type DocumentListQuery,
} from '@v1-docstor/contracts';
type Filters = Partial<DocumentListQuery>;
export function AdvancedFilters({
  filters,
  change,
  clear,
}: {
  filters: Filters;
  change: (patch: Filters) => void;
  clear: () => void;
}) {
  const textFields = {
    reference: 'Reference prefix',
    companyName: 'Company name',
    departmentName: 'Department name',
    ownerName: 'Owner name',
    createdFrom: 'Registered from',
    createdTo: 'Registered through',
    modifiedFrom: 'Modified from',
    modifiedTo: 'Modified through',
  };
  const lists = {
    documentType: ['Document type', DOCUMENT_TYPES],
    lifecycleStatus: ['Lifecycle', DOCUMENT_LIFECYCLE_STATUSES],
    processingStatus: ['Latest file', FILE_PROCESSING_STATUSES],
    personal: ['Personal view', ['favourites', 'recent', 'owned']],
    sort: ['Sort by', ['relevance', 'title', 'reference', 'registered', 'modified']],
  } as const;
  return (
    <Collapse
      size="small"
      items={[
        {
          key: 'filters',
          label: 'Advanced filters and sorting',
          extra: (
            <Button
              size="small"
              onClick={(e) => {
                e.stopPropagation();
                clear();
              }}
            >
              Clear filters
            </Button>
          ),
          children: (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(textFields).map(([key, label]) => (
                <label key={key}>
                  {label}
                  <Input
                    type={/From|To/.test(key) ? 'date' : 'text'}
                    maxLength={120}
                    value={filters[key as keyof typeof textFields] ?? ''}
                    onChange={(e) => change({ [key]: e.target.value || undefined })}
                  />
                </label>
              ))}
              {Object.entries(lists).map(([key, [label, values]]) => (
                <label key={key}>
                  {label}
                  <Select
                    aria-label={label}
                    className="w-full"
                    allowClear
                    value={filters[key as keyof typeof lists]}
                    options={values.map((value) => ({ value, label: value.replaceAll('_', ' ') }))}
                    onChange={(v) => change({ [key]: v })}
                  />
                </label>
              ))}
            </div>
          ),
        },
      ]}
    />
  );
}
