'use client';

import { PlusOutlined } from '@ant-design/icons';
import { Button, Card, Space, Tag } from 'antd';
import type { CompanyMembershipView } from '@v1-docstor/contracts';
import { OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface MembershipOrgPlacementsCardProps {
  groupDepartments: CompanyMembershipView['departments'];
  companyMemberships: CompanyMembershipView[];
  canAssignScope: boolean;
  onAddCompany: () => void;
  onAddDepartment: () => void;
  onRemoveCompany: (id: string) => void;
  onRemoveDepartment: (id: string) => void;
}

export function MembershipOrgPlacementsCard({
  groupDepartments,
  companyMemberships,
  canAssignScope,
  onAddCompany,
  onAddDepartment,
  onRemoveCompany,
  onRemoveDepartment,
}: MembershipOrgPlacementsCardProps) {
  return (
    <Card
      title="Organisational memberships"
      style={{ borderColor: UI_COLORS.border }}
      extra={
        canAssignScope ? (
          <Space>
            <Button size="small" icon={<PlusOutlined />} onClick={onAddCompany}>
              Add company
            </Button>
            <Button size="small" icon={<PlusOutlined />} onClick={onAddDepartment}>
              Add department
            </Button>
          </Space>
        ) : null
      }
    >
      <div className="space-y-3">
        {groupDepartments.length > 0 && (
          <div className="space-y-2">
            <strong>Group departments</strong>
            <div>
              {groupDepartments.map((dm) => (
                <Tag
                  key={dm.id}
                  closable={canAssignScope}
                  onClose={(event) => {
                    event.preventDefault();
                    onRemoveDepartment(dm.id);
                  }}
                >
                  {dm.departmentName}
                </Tag>
              ))}
            </div>
          </div>
        )}
        {companyMemberships.length === 0 ? (
          <span style={{ color: UI_COLORS.textSecondary }}>
            No company-level memberships assigned.
          </span>
        ) : (
          companyMemberships.map((cm) => (
            <div
              key={cm.id}
              className="rounded-lg border p-3"
              style={{ borderColor: UI_COLORS.border }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold">{cm.companyName}</span>{' '}
                  <code className="text-[12px]">{cm.companyCode}</code>{' '}
                  {cm.isPrimary ? <Tag color="gold">Primary</Tag> : null}
                  <OrgStatusTag status={cm.status} />
                </div>
                {canAssignScope && cm.status === 'active' ? (
                  <Button size="small" danger onClick={() => onRemoveCompany(cm.id)}>
                    Remove
                  </Button>
                ) : null}
              </div>
              {cm.departments.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {cm.departments.map((dm) => (
                    <Tag
                      key={dm.id}
                      closable={canAssignScope && dm.status === 'active'}
                      onClose={(e) => {
                        e.preventDefault();
                        onRemoveDepartment(dm.id);
                      }}
                    >
                      {dm.departmentName}
                    </Tag>
                  ))}
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
