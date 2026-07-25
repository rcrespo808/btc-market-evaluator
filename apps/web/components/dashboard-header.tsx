'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState, useTransition } from 'react';
import { StatusDot } from '@bme/ui';
import type { Evaluation } from '../lib/evaluation';
import { requestDataRefresh } from '../lib/data-refresh';
import { useRealtime } from '../lib/use-realtime';

const money = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;

function relativeTime(iso: string): string {
  const then = Date.parse(iso);
  if (!Number.isFinite(then)) return 'unknown';
  const seconds = Math.max(0, Math.round((Date.now() - then) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `${hours}h ago`;
}

const qualityTone = (state: string): 'positive' | 'warning' | 'negative' => {
  if (state === 'excellent' || state === 'good') return 'positive';
  if (state === 'degraded') return 'warning';
  return 'negative';
};

const connectionCopy: Record<string, { label: string; tone: 'positive' | 'warning' | 'negative' }> = {
  open: { label: 'Live', tone: 'positive' },
  connecting: { label: 'Connecting…', tone: 'warning' },
  reconnecting: { label: 'Reconnecting…', tone: 'warning' },
  closed: { label: 'Offline', tone: 'negative' },
};

export function DashboardHeader({ evaluation }: { evaluation: Evaluation }) {
  const router = useRouter();
  const realtime = useRealtime();
  const { resync } = realtime;
  const [pending, startTransition] = useTransition();
  const [refreshing, setRefreshing] = useState(false);
  const spot = realtime.ticker?.spotPrice != null ? Number(realtime.ticker.spotPrice) : evaluation.spot;
  const futures = realtime.ticker?.futuresPrice != null ? Number(realtime.ticker.futuresPrice) : evaluation.futures;
  const mark = realtime.ticker?.markPrice != null ? Number(realtime.ticker.markPrice) : evaluation.mark;
  const basis = realtime.ticker?.basisBps != null ? realtime.ticker.basisBps / 100 : evaluation.basis;
  const dataQuality = realtime.dataQuality
    ? { score: realtime.dataQuality.score, state: realtime.dataQuality.state, updatedAt: realtime.dataQuality.updatedAt ?? evaluation.dataQuality.updatedAt }
    : evaluation.dataQuality;
  const evaluatedAt = realtime.marketState?.evaluatedAt ?? evaluation.evaluatedAt;
  const connection = connectionCopy[realtime.status] ?? connectionCopy.closed!;
  const busy = refreshing || pending;

  const handleRefresh = useCallback(() => {
    if (busy) return;
    setRefreshing(true);
    resync();
    requestDataRefresh();
    startTransition(() => {
      router.refresh();
    });
    window.setTimeout(() => setRefreshing(false), 800);
  }, [busy, resync, router]);

  return (
    <section className="instrument-header" aria-label="Market instrument summary">
      <div className="instrument">
        <p className="eyebrow">Instrument / perpetual</p>
        <h1>{evaluation.symbol}</h1>
        <span>Bitcoin / Tether</span>
      </div>
      <Metric label="Spot" value={money(spot)} />
      <Metric label="Futures" value={money(futures)} />
      <Metric label="Mark price" value={money(mark)} />
      <Metric label="Basis" value={`${basis > 0 ? '+' : ''}${basis.toFixed(3)}%`} />
      <div className="header-status">
        <StatusDot tone={qualityTone(dataQuality.state)} label={`Data quality · ${dataQuality.state}`} />
        <StatusDot tone={connection.tone} label={`Realtime · ${connection.label}`} />
        <span>Last evaluation {relativeTime(evaluatedAt)}</span>
        <div className="header-status-actions">
          <button
            type="button"
            className="header-refresh"
            onClick={handleRefresh}
            disabled={busy}
            aria-busy={busy}
            title="Pull a fresh market snapshot and reload evaluations"
          >
            {busy ? 'Refreshing…' : 'Refresh'}
          </button>
          <Link href="/system-health" className="header-status-link">
            System health <span aria-hidden>→</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
