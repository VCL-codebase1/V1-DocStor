'use client';
import { useState } from 'react';
import { Card, Collapse, Empty, Input, Tag, Typography } from 'antd';
import { SearchOutlined, SafetyCertificateOutlined } from '@ant-design/icons';
import type { PersonalRole } from '@v1-docstor/contracts';
import { scopeName, expiryText } from './access-labels';

export function RolePermissions({ roles }: { roles: PersonalRole[] }) {
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const items = roles.flatMap((role) => {
    const scope = scopeName(role);
    const match = (s: string) => s.toLowerCase().includes(term);
    const permissions = match(role.name + ' ' + scope)
      ? role.permissions
      : role.permissions.filter((p) => match(p.code + ' ' + p.description));
    if (term && !permissions.length && !match(role.name + ' ' + scope)) return [];
    return [
      {
        key: role.assignmentId,
        label: (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 break-words">
              <strong>{role.name}</strong>
              <div className="mt-0.5 text-sm">
                <Typography.Text type="secondary">{scope}</Typography.Text>
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {role.expiresAt && <Tag color="gold">{expiryText(role.expiresAt)}</Tag>}
              <Tag>
                {permissions.length} {permissions.length === 1 ? 'permission' : 'permissions'}
              </Tag>
            </div>
          </div>
        ),
        children: permissions.length ? (
          <ul className="m-0 grid list-none gap-x-6 gap-y-3 p-0 xl:grid-cols-2">
            {permissions.map((p) => (
              <li key={p.code} className="min-w-0">
                <div className="mb-1 flex flex-wrap items-center gap-1">
                  <Typography.Text code className="break-all">
                    {p.code}
                  </Typography.Text>
                  {!p.available && <Tag>Module unavailable</Tag>}
                </div>
                <Typography.Text>{p.description}</Typography.Text>
              </li>
            ))}
          </ul>
        ) : (
          <Typography.Text type="secondary">This role has no active permissions.</Typography.Text>
        ),
      },
    ];
  });
  return (
    <Card
      title={
        <span>
          <SafetyCertificateOutlined className="mr-2" />
          Roles and permissions
        </span>
      }
    >
      <div className="space-y-3">
        <Typography.Text type="secondary">
          Expand a role to see what it allows in that workspace, company or department.
        </Typography.Text>
        {roles.length > 0 && (
          <Input
            allowClear
            aria-label="Find a role or permission"
            placeholder="Search roles, companies, departments or permissions"
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        {items.length ? (
          <Collapse
            items={items}
            key={term}
            defaultActiveKey={term ? items.map((i) => i.key) : undefined}
          />
        ) : (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={
              roles.length ? 'No matching roles or permissions.' : 'No active roles assigned.'
            }
          />
        )}
      </div>
    </Card>
  );
}
