'use client';
import Link from 'next/link';
import { Badge, Button, Card, Popover, Table, Tabs, Tag, Typography } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import type { ApprovalTask } from '@v1-docstor/contracts';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useApprovalTasks } from '@/hooks/documents/use-approvals';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

function TaskList({ items }: { items: ApprovalTask[] }) {
  return (
    <Table<ApprovalTask>
      size="small"
      rowKey="id"
      dataSource={items}
      scroll={{ x: 800 }}
      locale={{ emptyText: 'No approvals here.' }}
      columns={[
        {
          title: 'Document',
          render: (_, task) => (
            <Link href={`/documents/${task.documentId}?tab=approval`}>
              <strong>{task.title}</strong>
              <br />
              {task.reference} · {task.version}
            </Link>
          ),
        },
        { title: 'Submitted by', dataIndex: 'submitter' },
        { title: 'Assigned to', dataIndex: 'assignee' },
        {
          title: 'Status',
          render: (_, task) => (
            <>
              <Tag color={task.state === 'effective' ? 'green' : 'gold'}>
                {task.state.replaceAll('_', ' ')}
              </Tag>
              {task.selfApproval ? <Tag>Executive self-approval</Tag> : null}
            </>
          ),
        },
        {
          title: 'Due',
          render: (_, task) =>
            task.dueAt ? (
              <Typography.Text type={Date.parse(task.dueAt) < Date.now() ? 'danger' : undefined}>
                {new Date(task.dueAt).toLocaleDateString()}
              </Typography.Text>
            ) : (
              '—'
            ),
        },
        {
          title: '',
          render: (_, task) => (
            <Link href={`/documents/${task.documentId}?tab=approval`}>Open</Link>
          ),
        },
      ]}
    />
  );
}
export function ApprovalTasks() {
  const q = useApprovalTasks();
  return (
    <div className="space-y-4">
      <PageHeader
        title="My Tasks"
        description="Review assigned revisions and track your submissions."
        refresh={[q]}
      />
      {q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !q.data ? (
        <LoadingState rows={5} />
      ) : (
        <Card>
          <Tabs
            items={[
              {
                key: 'assigned',
                label: 'Assigned to me (' + q.data.assigned.length + ')',
                children: <TaskList items={q.data.assigned} />,
              },
              { key: 'sent', label: 'Sent by me', children: <TaskList items={q.data.sent} /> },
              ...(q.data.oversight.length
                ? [
                    {
                      key: 'oversight',
                      label: 'Executive oversight',
                      children: <TaskList items={q.data.oversight} />,
                    },
                  ]
                : []),
              ...(q.data.executiveDecisions.length
                ? [
                    {
                      key: 'governance',
                      label: 'Executive self-approvals',
                      children: <TaskList items={q.data.executiveDecisions} />,
                    },
                  ]
                : []),
            ]}
          />
        </Card>
      )}
    </div>
  );
}
export function ApprovalBell() {
  const { hasPermission } = useTenantApi();
  const enabled = hasPermission('task:read');
  const q = useApprovalTasks(enabled);
  const tasks = q.data?.assigned;
  return (
    <Popover
      title="Approval tasks"
      trigger="click"
      placement="bottomRight"
      onOpenChange={(open) => {
        if (open && enabled) void q.refetch();
      }}
      content={
        <div className="flex max-w-xs flex-col gap-2">
          {!enabled
            ? 'Task access is unavailable.'
            : q.isError
              ? 'Unable to load tasks.'
              : !tasks
                ? 'Loading tasks…'
                : tasks.length
                  ? tasks.slice(0, 5).map((t) => (
                      <Link key={t.id} href={`/documents/${t.documentId}?tab=approval`}>
                        {t.title} · {t.version}
                      </Link>
                    ))
                  : 'No pending tasks.'}
          {enabled ? <Link href="/tasks">View all tasks</Link> : null}
        </div>
      }
    >
      <Button type="text" aria-label="Approval tasks">
        <Badge count={tasks?.length} size="small">
          <BellOutlined />
        </Badge>
      </Button>
    </Popover>
  );
}
