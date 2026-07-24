'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@bme/ui';
import { DemoBanner } from '../../components/demo-banner';
import { Topbar } from '../../components/topbar';
import {
  getNotificationPreferences,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
  type NotificationRow,
} from '../../lib/notifications';

const SEVERITY_TONE: Record<string, 'positive' | 'warning' | 'negative'> = {
  info: 'positive',
  warning: 'warning',
  critical: 'negative',
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [disabledTypes, setDisabledTypes] = useState<Set<string>>(new Set());

  const load = () => {
    listNotifications()
      .then(setNotifications)
      .catch(() => setError('Unable to load notifications. Sign in and confirm the API is reachable.'));
  };

  useEffect(() => {
    load();
    getNotificationPreferences()
      .then((prefs) => {
        const disabled = Object.entries(prefs.perType ?? {})
          .filter(([, value]) => (value as { enabled?: boolean } | undefined)?.enabled === false)
          .map(([key]) => key);
        setDisabledTypes(new Set(disabled));
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const grouped = useMemo(() => {
    const map = new Map<string, NotificationRow[]>();
    for (const notification of notifications ?? []) {
      const key = notification.tradeIntentId;
      map.set(key, [...(map.get(key) ?? []), notification]);
    }
    return [...map.entries()];
  }, [notifications]);

  const unreadCount = (notifications ?? []).filter((n) => !n.readAt).length;

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id).catch(() => undefined);
    setNotifications((prev) => prev?.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)) ?? prev);
  };

  const handleMarkAll = async () => {
    await markAllNotificationsRead().catch(() => undefined);
    setNotifications((prev) => prev?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? prev);
  };

  const handleDisableType = async (type: string) => {
    const nextDisabled = new Set(disabledTypes);
    nextDisabled.add(type);
    setDisabledTypes(nextDisabled);
    await updateNotificationPreferences({ perType: { [type]: { enabled: false } } }).catch(() => undefined);
  };

  return (
    <main className="shell notifications-shell">
      <DemoBanner />
      <Topbar active="notifications" />
      <section className="trades-heading">
        <div>
          <p className="eyebrow">Alerts</p>
          <h1>Notifications</h1>
        </div>
        <Link href="/settings/notifications" className="btn-secondary">
          Preferences
        </Link>
      </section>

      <div className="notifications-toolbar">
        <span className="conclusion-copy">{unreadCount} unread</span>
        <button type="button" className="btn-secondary" onClick={handleMarkAll} disabled={unreadCount === 0}>
          Mark all as read
        </button>
      </div>

      {error && <p className="conclusion-copy conclusion-risk">{error}</p>}
      {!error && notifications === null && <p className="conclusion-copy">Loading notifications…</p>}
      {!error && notifications !== null && notifications.length === 0 && (
        <div className="empty-state">
          <p>No notifications yet. You will see alerts here when a tracked trade changes state.</p>
        </div>
      )}

      {grouped.map(([tradeIntentId, items]) => (
        <div className="notification-group" key={tradeIntentId}>
          <div className="notification-group-title">
            <Link href={`/trades/${tradeIntentId}`}>Trade {tradeIntentId.slice(0, 8)}…</Link> · {items.length} alert
            {items.length === 1 ? '' : 's'}
          </div>
          {items.map((notification) => (
            <div key={notification.id} className={`notification-item ${notification.readAt ? '' : 'unread'}`}>
              <Badge tone={SEVERITY_TONE[notification.severity] ?? 'neutral'}>{notification.severity}</Badge>
              <div>
                <strong>{notification.title}</strong>
                <p>{notification.message}</p>
                <div className="notification-meta">
                  <span>{new Date(notification.createdAt).toLocaleString()}</span>
                  <span>{notification.type.replaceAll('_', ' ')}</span>
                </div>
              </div>
              <div className="notification-actions">
                {!notification.readAt && (
                  <button type="button" onClick={() => handleMarkRead(notification.id)}>
                    Mark read
                  </button>
                )}
                <Link href={`/trades/${notification.tradeIntentId}`}>Open trade</Link>
                {!disabledTypes.has(notification.type) && (
                  <button type="button" onClick={() => handleDisableType(notification.type)}>
                    Disable this type
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
    </main>
  );
}
