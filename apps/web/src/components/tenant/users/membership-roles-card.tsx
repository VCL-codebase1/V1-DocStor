'use client';

import { PlusOutlined } from '@ant-design/icons';
import { Button, Card, Space, Table, Tag } from 'antd';
import type { RoleAssignmentItem } from '@v1-docstor/contracts';
import { formatDateShort, OrgStatusTag } from '@/components/tenant/shared/tenant-badges';
import { UI_COLORS } from '@/theme/brand-theme';

interface MembershipRolesCardProps {
  roleAssignments: RoleAssignmentItem[];
  canAssignRoles: boolean;
  onAssignRole: () => void;
  onRevokeRole: (assignmentId: string) => void;
}

export function MembershipRolesCard({
  roleAssignments,
  canAssignRoles,
  onAssignRole,
  onRevokeRole,
}: MembershipRolesCardProps) {
  return (
    <Card
      title="Scoped role assignments"
      style={{ borderColor: UI_COLORS.border }}
      extra={
        canAssignRoles ? (
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={onAssignRole}>
            Assign role
          </Button>
        ) : null
      }
    >
      <Table
        rowKey="id"
        size="small"
        pagination={false}
        scroll={{ x: 700 }}
        dataSource={roleAssignments}
        columns={[
          {
            title: 'Role',
            key: 'role',
            render: (_, ra) => (
              <div>
                <span className="font-semibold">{ra.roleName}</span>
                <div className="text-[12px]" style={{ color: UI_COLORS.textSecondary }}>
                  <code>{ra.roleCode}</code>
                </div>
              </div>
            ),
          },
          {
            title: 'Scope',
            key: 'scope',
            render: (_, ra) => (
              <Space size={4} wrap>
                <Tag>{ra.scopeType}</Tag>
                {ra.companyName || ra.departmentName ? (
                  <span>{ra.companyName ?? 'Group'}</span>
                ) : null}
                {ra.departmentName ? <span>/ {ra.departmentName}</span> : null}
              </Space>
            ),
          },
          {
            title: 'Status',
            dataIndex: 'status',
            render: (s: string) => <OrgStatusTag status={s} />,
          },
          {
            title: 'Granted',
            dataIndex: 'grantedAt',
            render: (v: string) => formatDateShort(v),
          },
          {
            title: 'Action',
            key: 'action',
            render: (_, ra) =>
              canAssignRoles && ra.status === 'active' ? (
                <Button size="small" danger onClick={() => onRevokeRole(ra.id)}>
                  Revoke
                </Button>
              ) : null,
          },
        ]}
      />
    </Card>
  );
}
