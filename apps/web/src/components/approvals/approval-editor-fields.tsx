'use client';
import { Form, Select } from 'antd';
import {
  APPROVAL_AUTHORITY_TIERS,
  type ApprovalConfiguration,
  type CompanySummaryItem,
  type DepartmentSummaryItem,
  type DocumentCategoryItem,
} from '@v1-docstor/contracts';

export interface Options {
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  categories: DocumentCategoryItem[];
  settings: ApprovalConfiguration;
  close: () => void;
}

export function named(rows: { id: string; name: string }[]) {
  return rows.map((x) => ({ value: x.id, label: x.name }));
}

export const AUTHORITY_TIER_OPTIONS = [
  ...APPROVAL_AUTHORITY_TIERS.map((t) => ({
    value: String(t.level),
    label: `${t.label} (${t.level})`,
  })),
  { value: 'custom', label: 'Custom level (1–99)' },
];

export function ScopeFields({
  options,
  locked,
  onCompanyChange,
}: {
  options: Options;
  locked?: boolean;
  onCompanyChange?: () => void;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Form.Item label="Company" name="companyId">
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          disabled={locked}
          onChange={onCompanyChange}
          allowClear
          placeholder="Workspace"
          options={options.companies.map((c) => ({ value: c.id, label: c.displayName }))}
        />
      </Form.Item>
      <Form.Item label="Category" name="categoryId">
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          disabled={locked}
          allowClear
          placeholder="All categories"
          options={named(options.categories)}
        />
      </Form.Item>
    </div>
  );
}
