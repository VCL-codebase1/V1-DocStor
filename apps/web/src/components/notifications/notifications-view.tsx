'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Card, Empty, Pagination, Space, Tabs, Tag, Typography } from 'antd';
import type { NotificationDeliveryStatus } from '@v1-docstor/contracts';
import { NotificationPreferencesCard } from '@/components/notifications/notification-preferences-card';
import { PageHeader } from '@/components/shared/page-header';
import { ErrorState, LoadingState } from '@/components/shared/state-feedback';
import { useNotificationActions, useNotifications } from '@/hooks/use-notifications';

function safeInternalPath(path: string): string {
  return path.startsWith('/') && !path.startsWith('//') ? path : '/notifications';
}

const DELIVERY_TAG: Record<NotificationDeliveryStatus, { color: string; label: string }> = {
  sent: { color: 'green', label: 'sent' },
  pending: { color: 'gold', label: 'pending' },
  skipped: { color: 'default', label: 'skipped' },
  failed: { color: 'red', label: 'failed' },
};

export function NotificationsView() {
  const router = useRouter();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [page, setPage] = useState(1);
  const query = useNotifications({ page, pageSize: 20, unreadOnly }, true);
  const { markRead, markAllRead } = useNotificationActions();

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const unreadCount = query.data?.unreadCount ?? 0;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        description="Track approval assignments, decisions and manage your alert channels."
        refresh={[query]}
        actions={
          unreadCount > 0 ? (
            <Button loading={markAllRead.isPending} onClick={() => markAllRead.mutate()}>
              Mark all read ({unreadCount})
            </Button>
          ) : null
        }
      />

      <Card className="border-[#E8E4DD]">
        <Tabs
          activeKey={unreadOnly ? 'unread' : 'all'}
          onChange={(key) => {
            setUnreadOnly(key === 'unread');
            setPage(1);
          }}
          items={[
            { key: 'all', label: 'All notifications' },
            { key: 'unread', label: `Unread (${unreadCount})` },
          ]}
        />

        {query.isLoading ? (
          <LoadingState rows={5} />
        ) : query.isError ? (
          <ErrorState onRetry={() => void query.refetch()} />
        ) : items.length === 0 ? (
          <Empty
            description={unreadOnly ? 'No unread notifications.' : 'No notifications yet.'}
            className="py-10"
          />
        ) : (
          <div className="space-y-3">
            <div className="divide-y divide-[#E8E4DD]">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`flex flex-wrap items-start justify-between gap-3 py-3 ${
                    item.readAt ? 'opacity-80' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <Space size="small" wrap>
                      {!item.readAt ? (
                        <span className="inline-block h-2 w-2 rounded-full bg-[#CE962F]" />
                      ) : null}
                      <strong className="text-[#29251F]">{item.title}</strong>
                      {item.isSensitive ? <Tag color="orange">Redacted</Tag> : null}
                      <Tag color={DELIVERY_TAG[item.emailStatus].color}>
                        Email: {DELIVERY_TAG[item.emailStatus].label}
                      </Tag>
                      {item.pushStatus === 'sent' || item.pushStatus === 'failed' ? (
                        <Tag color={DELIVERY_TAG[item.pushStatus].color}>
                          Push: {DELIVERY_TAG[item.pushStatus].label}
                        </Tag>
                      ) : null}
                    </Space>
                    <p className="mb-1 mt-1 text-[13.5px] text-[#5F5F5F]">{item.body}</p>
                    <Typography.Text type="secondary" className="text-[12px]">
                      {new Date(item.createdAt).toLocaleString()}
                    </Typography.Text>
                  </div>
                  <Space size="small">
                    {!item.readAt ? (
                      <Button
                        size="small"
                        onClick={() => markRead.mutate(item.id)}
                        loading={markRead.isPending}
                      >
                        Mark read
                      </Button>
                    ) : null}
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => {
                        if (!item.readAt) markRead.mutate(item.id);
                        router.push(safeInternalPath(item.actionUrl));
                      }}
                    >
                      Open
                    </Button>
                  </Space>
                </div>
              ))}
            </div>
            {total > 20 ? (
              <div className="flex justify-end pt-2">
                <Pagination
                  current={page}
                  pageSize={20}
                  total={total}
                  onChange={setPage}
                  showSizeChanger={false}
                />
              </div>
            ) : null}
          </div>
        )}
      </Card>

      <NotificationPreferencesCard />
    </div>
  );
}
