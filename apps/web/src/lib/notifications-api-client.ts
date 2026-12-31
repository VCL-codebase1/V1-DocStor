import type {
  NotificationListQuery,
  NotificationListResponse,
  NotificationPreferencesItem,
  RegisterPushSubscriptionInput,
  UpdateNotificationPreferencesInput,
} from '@v1-docstor/contracts';
import { apiFetch } from '@/lib/api-client';

export function fetchNotifications(
  token: string,
  tenantId: string,
  query: Partial<NotificationListQuery> = {},
) {
  const sp = new URLSearchParams();
  if (query.page) sp.set('page', String(query.page));
  if (query.pageSize) sp.set('pageSize', String(query.pageSize));
  if (query.unreadOnly) sp.set('unreadOnly', 'true');
  const qs = sp.toString();
  return apiFetch<NotificationListResponse>(`/notifications${qs ? `?${qs}` : ''}`, token, {
    tenantId,
  });
}

export function markNotificationRead(token: string, tenantId: string, notificationId: string) {
  return apiFetch<{ id: string; readAt: string }>(`/notifications/${notificationId}/read`, token, {
    tenantId,
    method: 'POST',
  });
}

export function markAllNotificationsRead(token: string, tenantId: string) {
  return apiFetch<{ updatedCount: number }>('/notifications/read-all', token, {
    tenantId,
    method: 'POST',
  });
}

export function fetchNotificationPreferences(token: string, tenantId: string) {
  return apiFetch<NotificationPreferencesItem>('/notifications/preferences', token, { tenantId });
}

export function updateNotificationPreferences(
  token: string,
  tenantId: string,
  payload: UpdateNotificationPreferencesInput,
) {
  return apiFetch<NotificationPreferencesItem>('/notifications/preferences', token, {
    tenantId,
    method: 'PATCH',
    body: payload,
  });
}

export function registerPushSubscription(
  token: string,
  tenantId: string,
  payload: RegisterPushSubscriptionInput,
) {
  return apiFetch<NotificationPreferencesItem>('/notifications/push-subscriptions', token, {
    tenantId,
    method: 'POST',
    body: payload,
  });
}

export function unregisterPushSubscription(token: string, tenantId: string, endpoint?: string) {
  return apiFetch<{ ok: boolean }>('/notifications/push-subscriptions/unsubscribe', token, {
    tenantId,
    method: 'POST',
    body: endpoint ? { endpoint } : {},
  });
}
