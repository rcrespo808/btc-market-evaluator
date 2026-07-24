'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { StatusDot } from '@bme/ui';
import { api, authHeaders } from '../lib/api';

type NavKey = 'dashboard' | 'history' | 'trades' | 'notifications' | 'system';

const NAV_ITEMS: Array<{ key: NavKey; href: string; label: string }> = [
  { key: 'dashboard', href: '/', label: 'Dashboard' },
  { key: 'history', href: '/history', label: 'History' },
  { key: 'trades', href: '/trades', label: 'Trades' },
  { key: 'notifications', href: '/notifications', label: 'Notifications' },
  { key: 'system', href: '/system-health', label: 'System' },
];

export function Topbar({ active }: { active: NavKey }) {
  const [authenticated, setAuthenticated] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let cancelled = false;
    authHeaders()
      .then((headers) => {
        const isAuthed = Object.keys(headers).length > 0;
        if (cancelled) return;
        setAuthenticated(isAuthed);
        if (!isAuthed) return;
        api
          .get<{ count: number }>('/api/v1/notifications/unread-count')
          .then((response) => {
            if (!cancelled) setUnread(response.data.count);
          })
          .catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <header className="topbar">
      <Link href="/" className="wordmark" aria-label="BTC Market Evaluator home">
        <span>⌁</span>BME <small>OBSERVATORY</small>
      </Link>
      <nav aria-label="Primary navigation">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active === item.key ? 'page' : undefined}
            className={active === item.key ? 'nav-active' : undefined}
          >
            {item.label}
            {item.key === 'notifications' && unread > 0 && (
              <span className="nav-badge" aria-label={`${unread} unread notifications`}>
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Link>
        ))}
      </nav>
      <div className="topbar-actions">
        <StatusDot tone="positive" label="System nominal" />
        {authenticated ? (
          <form action="/logout" method="post">
            <button type="submit" className="link-button">
              Logout
            </button>
          </form>
        ) : (
          <Link href="/login" className="link-button">
            Login
          </Link>
        )}
      </div>
    </header>
  );
}
