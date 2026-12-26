import { z } from 'zod';

export const NOTIFICATION_EVENT_TYPES = [
  'approval.assigned',
  'approval.forwarded',
  'approval.reassigned',
  'approval.recommended',
  'approval.returned',
  'approval.rejected',
  'approval.approved',
  'approval.published',
  'approval.withdrawn',
  'review.assigned',
  'review.reminder',
  'review.overdue',
  'review.escalated',
  'expiry.reminder',
  'expiry.expired',
  'records.hold_applied',
  'records.hold_released',
  'records.disposal_queued',
] as const;
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export const NOTIFICATION_DELIVERY_STATUSES = ['pending', 'sent', 'skipped', 'failed'] as const;
export type NotificationDeliveryStatus = (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

const queryBool = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');

export const notificationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  unreadOnly: queryBool.default(false),
});
export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

export const updateNotificationPreferencesSchema = z
  .object({
    inAppEnabled: z.boolean().optional(),
    emailEnabled: z.boolean().optional(),
    pushEnabled: z.boolean().optional(),
  })
  .strict();
export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export const registerPushSubscriptionSchema = z
  .object({
    endpoint: z
      .string()
      .trim()
      .url()
      .max(2000)
      .refine((u) => u.startsWith('https://'), 'Push endpoint must use HTTPS.'),
    keys: z
      .object({
        p256dh: z.string().trim().min(16).max(256),
        auth: z.string().trim().min(8).max(128),
      })
      .strict(),
    userAgent: z.string().trim().max(240).optional(),
  })
  .strict();
export type RegisterPushSubscriptionInput = z.infer<typeof registerPushSubscriptionSchema>;

export const unregisterPushSubscriptionSchema = z
  .object({
    endpoint: z.string().trim().url().max(2000).optional(),
  })
  .strict();
export type UnregisterPushSubscriptionInput = z.infer<typeof unregisterPushSubscriptionSchema>;

export interface NotificationItem {
  id: string;
  eventType: NotificationEventType;
  title: string;
  body: string;
  actionUrl: string;
  documentId: string | null;
  approvalRequestId: string | null;
  isSensitive: boolean;
  readAt: string | null;
  emailStatus: NotificationDeliveryStatus;
  pushStatus: NotificationDeliveryStatus;
  createdAt: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  pageSize: number;
}

export interface NotificationPreferencesItem {
  inAppEnabled: boolean;
  emailEnabled: boolean;
  pushEnabled: boolean;
  activePushSubscriptions: number;
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  updatedAt: string | null;
}
