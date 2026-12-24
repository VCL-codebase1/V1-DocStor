'use client';

import type { Dispatch, SetStateAction } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Alert, Button, Input, Select } from 'antd';
import type { CompanySummaryItem, DepartmentSummaryItem } from '@v1-docstor/contracts';
import type { CompanyDraft } from '@/hooks/tenant/use-employee-invitation-wizard';
import { UI_COLORS } from '@/theme/brand-theme';

interface WizardOrgStepProps {
  groupIds: string[];
  setGroupIds: (ids: string[]) => void;
  drafts: CompanyDraft[];
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  setDrafts: Dispatch<SetStateAction<CompanyDraft[]>>;
}

export function WizardOrgStep({
  groupIds,
  setGroupIds,
  drafts,
  companies,
  departments,
  setDrafts,
}: WizardOrgStepProps) {
  return (
    <div className="space-y-3">
      {departments.some((d) => d.scope === 'group') && (
        <div className="space-y-2">
          <div>Group departments (optional)</div>
          <Select
            className="w-full"
            mode="multiple"
            aria-label="Group departments"
            value={groupIds}
            onChange={setGroupIds}
            placeholder="Select group departments"
            options={departments
              .filter((d) => d.scope === 'group')
              .map((d) => ({ value: d.id, label: d.name }))}
          />
          <p>
            Group membership does not grant access to subsidiary documents. Assign permissions in
            the next step.
          </p>
        </div>
      )}
      {drafts.length === 0 && !groupIds.length ? (
        <Alert
          type="info"
          showIcon
          title="No company assignment added"
          description="You can proceed without company assignments for tenant-wide members, or add one or more companies below."
        />
      ) : null}

      {drafts.map((draft, idx) => {
        const deptOptions = departments.filter((d) => d.companyId === draft.companyId);
        return (
          <div
            key={draft.key}
            className="space-y-2 rounded-lg border p-3"
            style={{ borderColor: UI_COLORS.border }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold">Assignment {idx + 1}</span>
              <Button
                size="small"
                type="text"
                danger
                icon={<DeleteOutlined />}
                onClick={() => setDrafts((prev) => prev.filter((item) => item.key !== draft.key))}
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                placeholder="Select company"
                value={draft.companyId}
                onChange={(val) =>
                  setDrafts((prev) =>
                    prev.map((item) =>
                      item.key === draft.key
                        ? { ...item, companyId: val, departmentId: undefined }
                        : item,
                    ),
                  )
                }
                options={companies.map((c) => ({ value: c.id, label: c.displayName }))}
              />
              <Select
                allowClear
                placeholder="Department (optional)"
                value={draft.departmentId}
                disabled={!draft.companyId}
                onChange={(val) =>
                  setDrafts((prev) =>
                    prev.map((item) =>
                      item.key === draft.key ? { ...item, departmentId: val } : item,
                    ),
                  )
                }
                options={deptOptions.map((d) => ({ value: d.id, label: d.name }))}
              />
            </div>
            <Input
              placeholder="Job title (optional)"
              value={draft.jobTitle}
              onChange={(e) =>
                setDrafts((prev) =>
                  prev.map((item) =>
                    item.key === draft.key ? { ...item, jobTitle: e.target.value } : item,
                  ),
                )
              }
            />
          </div>
        );
      })}

      <Button
        icon={<PlusOutlined />}
        onClick={() =>
          setDrafts((prev) => [
            ...prev,
            { key: `comp-${Date.now()}`, isPrimary: prev.length === 0 },
          ])
        }
      >
        Add company assignment
      </Button>
    </div>
  );
}
