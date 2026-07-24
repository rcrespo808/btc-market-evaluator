'use client';

import { useEffect, useState } from 'react';
import { Panel } from '@bme/ui';
import { DemoBanner } from '../../../components/demo-banner';
import { Topbar } from '../../../components/topbar';
import {
  getNotificationPreferences,
  registerPushSubscription,
  updateNotificationPreferences,
  type NotificationPreferences,
} from '../../../lib/notifications';

const TYPE_LABELS: Record<string, string> = {
  trade_entry_approaching: 'Entry approaching',
  trade_activation_confirmed: 'Entry zone reached',
  trade_strengthened: 'Trade strengthened',
  trade_weakened: 'Trade weakened',
  trade_at_risk: 'Trade at risk',
  trade_invalidated: 'Trade invalidated',
  trade_expired: 'Trade expired',
  target_reached: 'Target reached',
  stop_approaching: 'Stop approaching',
  liquidation_risk: 'Liquidation risk',
  leverage_warning: 'Leverage warning',
  data_quality_warning: 'Data quality warning',
  market_instability: 'Market instability',
};

export default function NotificationSettingsPage() {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [pushStatus, setPushStatus] = useState<'idle' | 'subscribing' | 'subscribed' | 'unsupported' | 'error'>(
    'idle',
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getNotificationPreferences()
      .then(setPrefs)
      .catch(() => setError('Unable to load preferences. Sign in and confirm the API is reachable.'));
    if (typeof window !== 'undefined' && !('serviceWorker' in navigator && 'PushManager' in window)) {
      setPushStatus('unsupported');
    }
  }, []);

  const persist = async (patch: Partial<NotificationPreferences>) => {
    setPrefs((prev) => (prev ? { ...prev, ...patch } : prev));
    try {
      await updateNotificationPreferences(patch);
    } catch {
      setError('Failed to save preference change.');
    }
  };

  const toggleType = (type: string, enabled: boolean) => {
    if (!prefs) return;
    void persist({ perType: { ...prefs.perType, [type]: { enabled } } });
  };

  const isTypeEnabled = (type: string) => {
    const entry = prefs?.perType?.[type] as { enabled?: boolean } | undefined;
    return entry?.enabled !== false;
  };

  const subscribeToPush = async () => {
    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      setError('Web push is not configured for this deployment (missing VAPID public key).');
      return;
    }
    setPushStatus('subscribing');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushStatus('error');
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js');
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidKey,
      });
      await registerPushSubscription(subscription.toJSON());
      await persist({ webPushEnabled: true });
      setPushStatus('subscribed');
    } catch {
      setPushStatus('error');
    }
  };

  return (
    <main className="shell settings-shell">
      <DemoBanner />
      <Topbar active="notifications" />
      <section className="trades-heading">
        <div>
          <p className="eyebrow">Preferences</p>
          <h1>Notification settings</h1>
        </div>
      </section>

      {error && <p className="conclusion-copy conclusion-risk">{error}</p>}
      {!prefs && !error && <p className="conclusion-copy">Loading preferences…</p>}

      {prefs && (
        <>
          <Panel title="General" eyebrow="Global controls" className="settings-section">
            <div className="toggle-row">
              <div className="toggle-row-copy">
                <strong>Enable notifications</strong>
                <span>Turn off to silence all trade alerts.</span>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={prefs.globalEnabled}
                  onChange={(event) => persist({ globalEnabled: event.target.checked })}
                />
                <span className="switch-track" />
              </label>
            </div>
            <div className="toggle-row">
              <div className="toggle-row-copy">
                <strong>Minimum score change</strong>
                <span>Only notify when overall score moves by at least this many points.</span>
              </div>
              <input
                type="number"
                min={0}
                max={100}
                value={prefs.minScoreChange}
                onChange={(event) => persist({ minScoreChange: Number(event.target.value) })}
                style={{ width: 70, minHeight: 36, background: '#0d151e', color: 'inherit', border: '1px solid var(--border)', borderRadius: 6, padding: '0 8px' }}
              />
            </div>
          </Panel>

          <Panel title="Web push" eyebrow="Browser notifications" className="settings-section">
            <div className="toggle-row">
              <div className="toggle-row-copy">
                <strong>Push notifications</strong>
                <span>
                  {pushStatus === 'subscribed' || prefs.webPushEnabled
                    ? 'Enabled on this device.'
                    : pushStatus === 'unsupported'
                      ? 'Not supported in this browser.'
                      : 'Get alerts even when the tab is closed.'}
                </span>
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={subscribeToPush}
                disabled={pushStatus === 'subscribing' || pushStatus === 'unsupported' || prefs.webPushEnabled}
              >
                {prefs.webPushEnabled ? 'Enabled' : pushStatus === 'subscribing' ? 'Enabling…' : 'Enable'}
              </button>
            </div>
          </Panel>

          <Panel title="Alert types" eyebrow="Per-type controls" className="settings-section">
            {Object.entries(TYPE_LABELS).map(([type, label]) => (
              <div className="toggle-row" key={type}>
                <div className="toggle-row-copy">
                  <strong>{label}</strong>
                </div>
                <label className="switch">
                  <input type="checkbox" checked={isTypeEnabled(type)} onChange={(event) => toggleType(type, event.target.checked)} />
                  <span className="switch-track" />
                </label>
              </div>
            ))}
          </Panel>
        </>
      )}
    </main>
  );
}
