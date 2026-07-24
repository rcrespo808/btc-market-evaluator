import type { TradeNotification } from '@bme/shared-types';
import { api } from './api';

export type NotificationRow = TradeNotification & { readAt?: string | null };

export type NotificationPreferences = {
  userId?: string;
  globalEnabled: boolean;
  quietHoursStart: number | null;
  quietHoursEnd: number | null;
  quietHoursTz: string | null;
  perType: Record<string, unknown>;
  webPushEnabled: boolean;
  minScoreChange: number;
};

export async function listNotifications(unreadOnly = false): Promise<NotificationRow[]> {
  const response = await api.get<{ items: NotificationRow[] }>(
    `/api/v1/notifications?limit=100${unreadOnly ? '&unreadOnly=true' : ''}`,
  );
  return response.data.items;
}

export async function markNotificationRead(id: string): Promise<void> {
  await api.patch(`/api/v1/notifications/${id}/read`);
}

export async function markAllNotificationsRead(): Promise<void> {
  await api.patch('/api/v1/notifications/read-all');
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const response = await api.get<NotificationPreferences>('/api/v1/notification-preferences');
  return response.data;
}

export async function updateNotificationPreferences(
  patch: Partial<NotificationPreferences>,
): Promise<NotificationPreferences> {
  const response = await api.patch<NotificationPreferences>('/api/v1/notification-preferences', patch);
  return response.data;
}

export async function registerPushSubscription(subscription: PushSubscriptionJSON): Promise<void> {
  await api.post('/api/v1/push-subscriptions', {
    endpoint: subscription.endpoint,
    keys: subscription.keys,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
  });
}
