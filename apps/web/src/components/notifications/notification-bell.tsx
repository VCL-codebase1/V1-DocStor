'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BellOutlined } from '@ant-design/icons';
import { Badge, Button, Popover, Typography } from 'antd';
import { useNotificationActions, useNotifications } from '@/hooks/use-notifications';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';

function safeInternalPath(path: string): string {
  return path.startsWith('/') && !path.startsWith('//') ? path : '/notifications';
}

export function NotificationBell() {
  const router = useRouter();
  const { tenantId } = useTenantApi();
  const enabled = Boolean(tenantId);
  const query = useNotifications({ page: 1, pageSize: 6 }, enabled, true);
  const { markRead, markAllRead } = useNotificationActions();

  const items = query.data?.items ?? [];
  const unreadCount = query.data?.unreadCount ?? 0;

  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      title={
        <div className="flex items-center justify-between gap-4">
          <span>Notifications</span>
          {unreadCount > 0 ? (
            <Button
              type="link"
              size="small"
              className="p-0"
              loading={markAllRead.isPending}
              onClick={() => markAllRead.mutate()}
            >
              Mark all read
            </Button>
          ) : null}
        </div>
      }
      onOpenChange={(open) => {
        if (open && enabled) void query.refetch();
      }}
      content={
        <div className="w-[320px] max-w-[82vw] space-y-2">
          {!enabled ? (
            <Typography.Text type="secondary">Select a workspace to view alerts.</Typography.Text>
          ) : query.isError ? (
            <Typography.Text type="secondary">Unable to load notifications.</Typography.Text>
          ) : !query.data ? (
            <Typography.Text type="secondary">Loading notifications…</Typography.Text>
          ) : items.length === 0 ? (
            <Typography.Text type="secondary">You are all caught up.</Typography.Text>
          ) : (
            <div className="divide-y divide-[#E8E4DD]">
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (!item.readAt) markRead.mutate(item.id);
                    router.push(safeInternalPath(item.actionUrl));
                  }}
                  className="block w-full cursor-pointer border-0 bg-transparent px-1 py-2 text-left hover:bg-[#F8F7F4]"
                >
                  <div className="flex items-center gap-2">
                    {!item.readAt ? (
                      <span className="h-2 w-2 shrink-0 rounded-full bg-[#CE962F]" />
                    ) : null}
                    <span className="truncate text-[13px] font-semibold text-[#29251F]">
                      {item.title}
                    </span>
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[12px] text-[#5F5F5F]">{item.body}</div>
                  <div className="mt-0.5 text-[11px] text-[#8C857B]">
                    {new Date(item.createdAt).toLocaleString()}
                  </div>
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center justify-between border-t border-[#E8E4DD] pt-2 text-[12px]">
            <Link href="/notifications">View all notifications</Link>
            <Link href="/tasks">My Tasks</Link>
          </div>
        </div>
      }
    >
      <Button type="text" aria-label="Notifications">
        <Badge count={unreadCount} size="small" overflowCount={99}>
          <BellOutlined />
        </Badge>
      </Button>
    </Popover>
  );
}
