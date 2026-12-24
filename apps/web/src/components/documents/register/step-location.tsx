'use client';
import { servesOwner } from '@/lib/department-options';

import { Form, Radio, Select } from 'antd';
import type {
  BranchSummaryItem,
  CompanySummaryItem,
  DepartmentSummaryItem,
  DocumentLibraryItem,
  DocumentOwnershipScope,
  FolderItem,
} from '@v1-docstor/contracts';

interface StepLocationProps {
  ownershipScope: DocumentOwnershipScope;
  companyId?: string;
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  branches: BranchSummaryItem[];
  libraries: DocumentLibraryItem[];
  folders: FolderItem[];
  onOwnershipChange: (scope: DocumentOwnershipScope) => void;
  onCompanyChange: (id?: string) => void;
  onLibraryChange: (id?: string) => void;
}

export function StepLocation({
  ownershipScope,
  companyId,
  companies,
  departments,
  branches,
  libraries,
  folders,
  onOwnershipChange,
  onCompanyChange,
  onLibraryChange,
}: StepLocationProps) {
  const compatibleLibraries = libraries.filter(
    (l) =>
      l.status === 'active' &&
      l.ownershipScope === ownershipScope &&
      (ownershipScope === 'tenant' || l.companyId === companyId),
  );
  const filteredDepts = departments.filter((d) =>
    servesOwner(d, ownershipScope === 'tenant' ? null : (companyId ?? null)),
  );
  const filteredBranches = branches.filter((b) => b.companyId === companyId);

  return (
    <div className="space-y-3">
      <Form.Item name="ownershipScope" label="Ownership scope" rules={[{ required: true }]}>
        <Radio.Group onChange={(e) => onOwnershipChange(e.target.value as DocumentOwnershipScope)}>
          <Radio.Button value="tenant">Tenant-owned (group-level)</Radio.Button>
          <Radio.Button value="company">Company-owned</Radio.Button>
        </Radio.Group>
      </Form.Item>

      {ownershipScope === 'company' ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Form.Item
            name="companyId"
            label="Company"
            rules={[{ required: true, message: 'Select the owning company.' }]}
          >
            <Select
              placeholder="Select company"
              onChange={(val) => onCompanyChange(val)}
              options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
            />
          </Form.Item>
          <Form.Item name="branchId" label="Branch (optional)">
            <Select
              allowClear
              disabled={!companyId}
              placeholder="Select branch"
              options={filteredBranches.map((b) => ({ value: b.id, label: b.name }))}
            />
          </Form.Item>
        </div>
      ) : null}
      <Form.Item name="departmentId" label="Managing department (optional)">
        <Select
          allowClear
          disabled={ownershipScope === 'company' && !companyId}
          placeholder="Select department"
          options={filteredDepts.map((d) => ({
            value: d.id,
            label: d.scope === 'group' ? 'Group / ' + d.name : d.name,
          }))}
        />
      </Form.Item>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Form.Item
          name="libraryId"
          label="Document library"
          rules={[{ required: true, message: 'Select a compatible document library.' }]}
        >
          <Select
            placeholder={
              compatibleLibraries.length === 0
                ? 'No compatible active library found'
                : 'Select library'
            }
            onChange={(val) => onLibraryChange(val)}
            options={compatibleLibraries.map((l) => ({ value: l.id, label: l.name }))}
          />
        </Form.Item>
        <Form.Item name="folderId" label="Folder (optional)">
          <Select
            allowClear
            placeholder="Root of library"
            options={folders.map((f) => ({ value: f.id, label: f.name }))}
          />
        </Form.Item>
      </div>
    </div>
  );
}
