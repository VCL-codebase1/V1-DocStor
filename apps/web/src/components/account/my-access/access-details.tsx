'use client';
import { ApartmentOutlined, AuditOutlined, LockOutlined } from '@ant-design/icons';
import { Card, Tag, Typography } from 'antd';
import { formatAuthorityLevel, type MyAccess } from '@v1-docstor/contracts';
import { clearanceSummary, expiryText, scopeName } from './access-labels';

export function AccessDetails({ data }: { data: MyAccess }) {
  const { companies, groupDepartments, authority, clearances } = data;
  return (
    <div className="min-w-0 space-y-4">
      <Card
        title={
          <span>
            <ApartmentOutlined className="mr-2" />
            Organisation
          </span>
        }
      >
        <div className="space-y-3">
          {companies.map((c, i) => (
            <div key={i}>
              <div className="flex flex-wrap gap-2">
                <strong>{c.name}</strong>
                {c.primary && <Tag color="gold">Primary</Tag>}
              </div>
              {c.jobTitle && <div>{c.jobTitle}</div>}
              <Typography.Text type="secondary">
                {c.departments.join(', ') || 'No department assigned'}
              </Typography.Text>
            </div>
          ))}
          {groupDepartments.length > 0 && (
            <div>
              <strong>Group departments</strong>
              <div>{groupDepartments.join(', ')}</div>
            </div>
          )}
          {!companies.length && !groupDepartments.length && (
            <span>No company or department linked.</span>
          )}
          <div>
            <strong>Reporting manager</strong>
            <div>
              <Typography.Text type="secondary">Not configured</Typography.Text>
            </div>
          </div>
          <Typography.Text type="secondary">
            Memberships show where you work. Your assigned roles determine your permissions.
          </Typography.Text>
        </div>
      </Card>
      <Card
        title={
          <span>
            <AuditOutlined className="mr-2" />
            Approval authority
          </span>
        }
      >
        {authority ? (
          <div className="space-y-2">
            <strong>{formatAuthorityLevel(authority.level)}</strong>
            <div>
              {scopeName(authority)} · {authority.category ?? 'All categories'}
            </div>
            <div className="flex flex-wrap gap-1">
              <Tag>{authority.canPublish ? 'Approval and publication' : 'Review only'}</Tag>
              {authority.oversight && <Tag>Executive oversight</Tag>}
            </div>
            <Typography.Text type="secondary">
              Each decision also depends on your scoped permissions, clearance and the document’s
              approval rules.
            </Typography.Text>
          </div>
        ) : (
          <Typography.Text type="secondary">No active approval appointment.</Typography.Text>
        )}
      </Card>
      <Card
        title={
          <span>
            <LockOutlined className="mr-2" />
            Document clearance
          </span>
        }
      >
        <div className="space-y-3">
          <div>
            Highest clearance <Tag color="gold">{clearanceSummary(clearances)}</Tag>
          </div>
          <div>
            <strong>Internal</strong>
            <div>
              <Typography.Text type="secondary">Workspace default</Typography.Text>
            </div>
          </div>
          {clearances.map((c, i) => (
            <div key={i}>
              <strong>{c.label}</strong>
              <div>{scopeName(c)}</div>
              {c.expiresAt && (
                <Typography.Text type="secondary">{expiryText(c.expiresAt)}</Typography.Text>
              )}
            </div>
          ))}
          <Typography.Text type="secondary">
            Higher clearance applies only in the listed scope. You still need permission to open the
            document.
          </Typography.Text>
        </div>
      </Card>
    </div>
  );
}
