'use client';
import { Card, Result, Tag, Typography } from 'antd';
import { UserOutlined } from '@ant-design/icons';
import { useAuthSession } from '@/hooks/use-auth-session';
import { useMyAccess } from '@/hooks/account/use-my-access';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { RolePermissions } from './role-permissions';
import { AccessDetails } from './access-details';

export function MyAccessView() {
  const { userContext } = useAuthSession();
  const query = useMyAccess();
  const workspace = userContext?.activeWorkspace;
  if (!workspace?.tenantId)
    return <Result status="info" title="Select a workspace to view your access." />;
  const data = query.data;
  const jobTitle = data?.jobTitle || data?.companies.find((c) => c.primary)?.jobTitle;
  return (
    <div className="space-y-4 pb-8">
      <PageHeader
        title="My Access"
        description={
          'Your assignments across ' +
          workspace.tenantName +
          '. Contact your workspace administrator to request changes.'
        }
        refresh={[query]}
      />
      {query.isError ? (
        <ErrorState
          title="Unable to load your access"
          description={query.error.message}
          onRetry={() => void query.refetch()}
        />
      ) : !data ? (
        <LoadingState rows={6} />
      ) : (
        <>
          <Card size="small">
            <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-1">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <UserOutlined />
                  <strong>{userContext?.displayName}</strong>
                </div>
                <Typography.Text type="secondary">
                  {jobTitle || 'No job title configured'}
                </Typography.Text>
              </div>
              <div className="flex flex-wrap gap-2">
                <Tag>{workspace.tenantName}</Tag>
                <Tag>
                  {data.roles.length} active{' '}
                  {data.roles.length === 1 ? 'assignment' : 'assignments'}
                </Tag>
              </div>
            </div>
          </Card>
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">
            <div className="min-w-0">
              <RolePermissions key={workspace.membershipId} roles={data.roles} />
            </div>
            <AccessDetails data={data} />
          </div>
        </>
      )}
    </div>
  );
}
