'use client';

import { useMemo, useState } from 'react';
import { ClearOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Input,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  type TableProps,
} from 'antd';
import type { DocumentClassification, DocumentRecord, DocumentStatus } from '@v1-docstor/contracts';
import { DemoBanner } from '@/components/shared/demo-banner';
import { PageHeader } from '@/components/shared/page-header';
import { EmptyState, ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { DEMO_DOCUMENTS } from '@/lib/demo-data';
import { BRAND_COLORS } from '@/theme/brand-theme';

const STATUS_TAG_CONFIG: Record<DocumentStatus, { label: string; color: string }> = {
  effective: { label: 'Effective', color: 'green' },
  in_review: { label: 'In Review', color: 'blue' },
  draft: { label: 'Draft', color: 'gold' },
  archived: { label: 'Archived', color: 'default' },
};

const CLASSIFICATION_TAG_CONFIG: Record<DocumentClassification, { label: string; color: string }> =
  {
    public: { label: 'Public', color: 'default' },
    internal: { label: 'Internal', color: 'blue' },
    confidential: { label: 'Confidential', color: 'orange' },
    restricted: { label: 'Restricted', color: 'red' },
  };

const DOCUMENT_COLUMNS: TableProps<DocumentRecord>['columns'] = [
  {
    title: 'Document Reference',
    dataIndex: 'reference',
    key: 'reference',
    width: 130,
    render: (ref: string) => (
      <Typography.Text strong style={{ color: BRAND_COLORS.brownPrimary }}>
        {ref}
      </Typography.Text>
    ),
  },
  {
    title: 'Document Title',
    dataIndex: 'title',
    key: 'title',
    width: 230,
  },
  {
    title: 'Category',
    dataIndex: 'category',
    key: 'category',
    width: 130,
  },
  {
    title: 'Company',
    dataIndex: 'company',
    key: 'company',
    width: 145,
  },
  {
    title: 'Department',
    dataIndex: 'department',
    key: 'department',
    width: 125,
  },
  {
    title: 'Revision',
    dataIndex: 'revision',
    key: 'revision',
    width: 82,
  },
  {
    title: 'Classification',
    dataIndex: 'classification',
    key: 'classification',
    width: 110,
    render: (classification: DocumentClassification) => {
      const cfg = CLASSIFICATION_TAG_CONFIG[classification];
      return <Tag color={cfg.color}>{cfg.label}</Tag>;
    },
  },
  {
    title: 'Status',
    dataIndex: 'status',
    key: 'status',
    width: 95,
    render: (status: DocumentStatus) => {
      const cfg = STATUS_TAG_CONFIG[status];
      return <Tag color={cfg.color}>{cfg.label}</Tag>;
    },
  },
  {
    title: 'Last Updated',
    dataIndex: 'lastUpdated',
    key: 'lastUpdated',
    width: 105,
    render: (iso: string) => new Date(iso).toISOString().slice(0, 10),
  },
];

export default function DocumentLibraryPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Explicit UI state hooks ready to wire to TanStack Query in PROMPT-004
  const isLoading = false;
  const hasError = false;

  const companyOptions = useMemo(() => {
    const unique = Array.from(new Set(DEMO_DOCUMENTS.map((d) => d.company)));
    return [
      { value: 'all', label: 'All Companies' },
      ...unique.map((c) => ({ value: c, label: c })),
    ];
  }, []);

  const categoryOptions = useMemo(() => {
    const unique = Array.from(new Set(DEMO_DOCUMENTS.map((d) => d.category)));
    return [
      { value: 'all', label: 'All Categories' },
      ...unique.map((c) => ({ value: c, label: c })),
    ];
  }, []);

  const filteredDocuments = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return DEMO_DOCUMENTS.filter((doc) => {
      if (companyFilter !== 'all' && doc.company !== companyFilter) return false;
      if (categoryFilter !== 'all' && doc.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && doc.status !== statusFilter) return false;

      if (!normalizedQuery) return true;

      return (
        doc.reference.toLowerCase().includes(normalizedQuery) ||
        doc.title.toLowerCase().includes(normalizedQuery) ||
        doc.department.toLowerCase().includes(normalizedQuery) ||
        doc.category.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [searchQuery, companyFilter, categoryFilter, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    companyFilter !== 'all' ||
    categoryFilter !== 'all' ||
    statusFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setCompanyFilter('all');
    setCategoryFilter('all');
    setStatusFilter('all');
  };

  return (
    <div>
      <PageHeader
        title="Document Library"
        description="Controlled document register and searchable library across operating companies."
        actions={
          <Tooltip title="Upload is disabled until private document storage and RBAC are implemented.">
            <Button type="primary" icon={<UploadOutlined />} disabled>
              Upload Document (Not Yet Implemented)
            </Button>
          </Tooltip>
        }
      />

      <DemoBanner context="This preliminary library filters synthetic demonstration records on the client. Real uploads, downloads and tenant-scoped API queries will be introduced after database & storage provisioning." />

      <Card className="mb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Input
            allowClear
            prefix={<SearchOutlined style={{ color: BRAND_COLORS.greyNeutral }} />}
            placeholder="Search by reference, title, category or department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search documents"
            className="lg:max-w-sm"
          />

          <Space wrap>
            <Select
              aria-label="Filter by company"
              value={companyFilter}
              onChange={setCompanyFilter}
              options={companyOptions}
              style={{ minWidth: 190 }}
            />
            <Select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={categoryOptions}
              style={{ minWidth: 195 }}
            />
            <Select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={setStatusFilter}
              style={{ minWidth: 145 }}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'effective', label: 'Effective' },
                { value: 'in_review', label: 'In Review' },
                { value: 'draft', label: 'Draft' },
                { value: 'archived', label: 'Archived' },
              ]}
            />
            {hasActiveFilters ? (
              <Button icon={<ClearOutlined />} onClick={resetFilters}>
                Clear
              </Button>
            ) : null}
          </Space>
        </div>
      </Card>

      {isLoading ? (
        <LoadingState rows={6} />
      ) : hasError ? (
        <ErrorState
          title="Failed to load Document Library"
          description="Please check API connectivity and try again."
        />
      ) : filteredDocuments.length === 0 ? (
        <EmptyState
          title="No matching documents found"
          description="Try adjusting your search query or clearing active filters."
          action={
            hasActiveFilters ? (
              <Button type="primary" onClick={resetFilters}>
                Reset Filters
              </Button>
            ) : null
          }
        />
      ) : (
        <Card styles={{ body: { padding: 0 } }}>
          <Table<DocumentRecord>
            rowKey="id"
            columns={DOCUMENT_COLUMNS}
            dataSource={filteredDocuments}
            pagination={{ pageSize: 10, showSizeChanger: false }}
            scroll={{ x: 1050 }}
          />
        </Card>
      )}
    </div>
  );
}
