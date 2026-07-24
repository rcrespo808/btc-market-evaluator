'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Badge } from '@bme/ui';
import { DemoBanner } from '../../components/demo-banner';
import { Topbar } from '../../components/topbar';
import { listTrades, tradeBucket, type TradeIntentRow } from '../../lib/trades';

type Bucket = 'active' | 'watching' | 'closed';

function entryLabel(trade: TradeIntentRow): string {
  if (trade.entryPrice) return Number(trade.entryPrice).toLocaleString('en-US');
  if (trade.entryMin && trade.entryMax) {
    return `${Number(trade.entryMin).toLocaleString('en-US')} – ${Number(trade.entryMax).toLocaleString('en-US')}`;
  }
  if (trade.actualEntryPrice) return Number(trade.actualEntryPrice).toLocaleString('en-US');
  return 'n/a';
}

export default function TradesPage() {
  const [trades, setTrades] = useState<TradeIntentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [bucket, setBucket] = useState<Bucket>('active');

  useEffect(() => {
    let cancelled = false;
    listTrades()
      .then((rows) => {
        if (!cancelled) setTrades(rows);
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load trades. Sign in and confirm the API is reachable.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const grouped = useMemo(() => {
    const result: Record<Bucket, TradeIntentRow[]> = { active: [], watching: [], closed: [] };
    for (const trade of trades ?? []) {
      result[tradeBucket(trade.lifecycleState)].push(trade);
    }
    return result;
  }, [trades]);

  return (
    <main className="shell trades-shell">
      <DemoBanner />
      <Topbar active="trades" />
      <section className="trades-heading">
        <div>
          <p className="eyebrow">Trade tracking</p>
          <h1>Your trades</h1>
        </div>
        <Link href="/trades/new" className="btn-primary new-trade-cta">
          + New trade
        </Link>
      </section>

      <div className="trade-tabs" role="group" aria-label="Trade status">
        {(['active', 'watching', 'closed'] as Bucket[]).map((key) => (
          <button key={key} type="button" className={bucket === key ? 'active' : ''} onClick={() => setBucket(key)}>
            {key} ({grouped[key].length})
          </button>
        ))}
      </div>

      {error && <p className="conclusion-copy conclusion-risk">{error}</p>}

      {!error && trades === null && <p className="conclusion-copy">Loading trades…</p>}

      {!error && trades !== null && grouped[bucket].length === 0 && (
        <div className="empty-state">
          <p>No {bucket} trades yet.</p>
          <Link href="/trades/new" className="btn-secondary new-trade-cta">
            Log your first trade
          </Link>
        </div>
      )}

      {!error && grouped[bucket].length > 0 && (
        <div className="trade-table" aria-label="Trade list">
          <div className="trade-table-head">
            <span>Trade</span>
            <span>Direction</span>
            <span>Entry</span>
            <span>Stop</span>
            <span>Lifecycle</span>
            <span>Timeframe</span>
            <span>Updated</span>
          </div>
          {grouped[bucket].map((trade) => (
            <Link key={trade.id} href={`/trades/${trade.id}`} className="trade-row">
              <div>
                <strong>{trade.instrument}</strong>
                <small>{trade.marketType}</small>
              </div>
              <span>
                <Badge tone={trade.direction === 'long' ? 'positive' : 'negative'}>{trade.direction}</Badge>
              </span>
              <span>{entryLabel(trade)}</span>
              <span>{trade.stopPrice ? Number(trade.stopPrice).toLocaleString('en-US') : 'n/a'}</span>
              <span>{trade.lifecycleState.replaceAll('_', ' ')}</span>
              <span>{trade.timeframe ?? 'n/a'}</span>
              <span>{new Date(trade.updatedAt).toLocaleString()}</span>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
