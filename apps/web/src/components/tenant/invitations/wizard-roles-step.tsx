'use client';
import { ownerOptions, departmentOwner } from '@/lib/department-options';

import type { Dispatch, SetStateAction } from 'react';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Select } from 'antd';
import type {
  CompanySummaryItem,
  DepartmentSummaryItem,
  RoleScopeType,
  RoleSummaryItem,
} from '@v1-docstor/contracts';
import type { RoleDraft } from '@/hooks/tenant/use-employee-invitation-wizard';
import { UI_COLORS } from '@/theme/brand-theme';

interface WizardRolesStepProps {
  drafts: RoleDraft[];
  roles: RoleSummaryItem[];
  roleMap: Map<string, RoleSummaryItem>;
  companies: CompanySummaryItem[];
  departments: DepartmentSummaryItem[];
  setDrafts: Dispatch<SetStateAction<RoleDraft[]>>;
}

export function WizardRolesStep({
  drafts,
  roles,
  roleMap,
  companies,
  departments,
  setDrafts,
}: WizardRolesStepProps) {
  return (
    <div className="space-y-3">
      {drafts.map((draft, idx) => {
        const role = draft.roleId ? roleMap.get(draft.roleId) : undefined;
        const allowedScopes = role?.allowedScopes ?? ['tenant', 'company', 'department'];
        const deptOptions = departments.filter(
          (d) => d.companyId === departmentOwner(draft.companyId),
        );
        return (
          <div
            key={draft.key}
            className="space-y-2 rounded-lg border p-3"
            style={{ borderColor: UI_COLORS.border }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold">Role {idx + 1}</span>
              {drafts.length > 1 ? (
                <Button
                  size="small"
                  type="text"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => setDrafts((prev) => prev.filter((item) => item.key !== draft.key))}
                />
              ) : null}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Select
                placeholder="Select role"
                value={draft.roleId}
                onChange={(val) => {
                  const picked = roleMap.get(val);
                  const defaultScope = picked?.allowedScopes[0] ?? 'tenant';
                  setDrafts((prev) =>
                    prev.map((item) =>
                      item.key === draft.key
                        ? {
                            ...item,
                            roleId: val,
                            scopeType: defaultScope,
                            companyId: undefined,
                            departmentId: undefined,
                          }
                        : item,
                    ),
                  );
                }}
                options={roles.map((r) => ({
                  value: r.id,
                  label: `${r.name}${r.isSystemTemplate ? ' (System)' : ''}`,
                }))}
              />
              <Select
                value={draft.scopeType}
                onChange={(val: RoleScopeType) =>
                  setDrafts((prev) =>
                    prev.map((item) =>
                      item.key === draft.key
                        ? { ...item, scopeType: val, companyId: undefined, departmentId: undefined }
                        : item,
                    ),
                  )
                }
                options={allowedScopes.map((s) => ({ value: s, label: `${s} scope` }))}
              />
            </div>
            {draft.scopeType === 'company' || draft.scopeType === 'department' ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Select
                  placeholder="Target organisation"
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
                  options={ownerOptions(companies, draft.scopeType === 'department')}
                />
                {draft.scopeType === 'department' ? (
                  <Select
                    placeholder="Target department"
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
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}

      <Button
        icon={<PlusOutlined />}
        onClick={() =>
          setDrafts((prev) => [...prev, { key: `role-${Date.now()}`, scopeType: 'tenant' }])
        }
      >
        Add another role
      </Button>
    </div>
  );
}
