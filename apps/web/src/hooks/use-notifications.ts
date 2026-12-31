'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import type {
  NotificationListQuery,
  UpdateNotificationPreferencesInput,
} from '@v1-docstor/contracts';
import { useTenantApi } from '@/hooks/tenant/use-tenant-api';
import {
  fetchNotificationPreferences,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  registerPushSubscription,
  unregisterPushSubscription,
  updateNotificationPreferences,
} from '@/lib/notifications-api-client';
import { liveRefresh } from '@/lib/query-refresh';
import { subscribeBrowserPush, unsubscribeBrowserPush } from '@/lib/web-push-client';

export function useNotifications(
  query: Partial<NotificationListQuery> = {},
  enabled = true,
  isLiveSummary = false,
) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['notifications', tenantId, userProfileId, query],
    enabled: Boolean(tenantId && userProfileId && enabled),
    ...(isLiveSummary ? liveRefresh : {}),
    queryFn: async () => fetchNotifications(await getAccessToken(), tenantId!, query),
  });
}

export function useNotificationPreferences(enabled = true) {
  const { tenantId, userProfileId, getAccessToken } = useTenantApi();
  return useQuery({
    queryKey: ['notification-preferences', tenantId, userProfileId],
    enabled: Boolean(tenantId && userProfileId && enabled),
    queryFn: async () => fetchNotificationPreferences(await getAccessToken(), tenantId!),
  });
}

export function useNotificationActions() {
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const { tenantId, userProfileId, getAccessToken, handleApiError } = useTenantApi();

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications', tenantId, userProfileId] });
    void queryClient.invalidateQueries({
      queryKey: ['notification-preferences', tenantId, userProfileId],
    });
  };

  const markRead = useMutation({
    mutationFn: async (notificationId: string) =>
      markNotificationRead(await getAccessToken(), tenantId!, notificationId),
    onSuccess: invalidate,
  });

  const markAllRead = useMutation({
    mutationFn: async () => markAllNotificationsRead(await getAccessToken(), tenantId!),
    onSuccess: () => {
      message.success('All notifications marked as read.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to mark notifications as read.'),
  });

  const updatePrefs = useMutation({
    mutationFn: async (payload: UpdateNotificationPreferencesInput) =>
      updateNotificationPreferences(await getAccessToken(), tenantId!, payload),
    onSuccess: () => {
      message.success('Notification preferences updated.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to update notification preferences.'),
  });

  const enablePush = useMutation({
    mutationFn: async (vapidPublicKey: string) => {
      const subscription = await subscribeBrowserPush(vapidPublicKey);
      return registerPushSubscription(await getAccessToken(), tenantId!, subscription);
    },
    onSuccess: () => {
      message.success('Browser push notifications enabled for this device.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to enable browser push notifications.'),
  });

  const disablePush = useMutation({
    mutationFn: async () => {
      const endpoint = await unsubscribeBrowserPush();
      const token = await getAccessToken();
      await unregisterPushSubscription(token, tenantId!, endpoint);
      return updateNotificationPreferences(token, tenantId!, { pushEnabled: false });
    },
    onSuccess: () => {
      message.success('Browser push notifications disabled.');
      invalidate();
    },
    onError: (err) => handleApiError(err, 'Unable to disable browser push notifications.'),
  });

  return { markRead, markAllRead, updatePrefs, enablePush, disablePush };
}
