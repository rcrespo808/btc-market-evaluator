'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Badge, Card } from '@bme/ui';
import { DemoBanner } from '../../components/demo-banner';
import { Topbar } from '../../components/topbar';
import { ApiError } from '../../lib/api';
import { loadProposalHistory, type ProposalHistoryRow } from '../../lib/proposals';
import { listTrades, type TradeIntentRow } from '../../lib/trades';

type Tab = 'system' | 'trades';

function money(value: string | null): string {
  if (value == null) return 'n/a';
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : 'n/a';
}

export default function HistoryPage() {
  const [tab, setTab] = useState<Tab>('system');
  const [proposals, setProposals] = useState<ProposalHistoryRow[] | null>(null);
  const [proposalsError, setProposalsError] = useState<string | null>(null);
  const [trades, setTrades] = useState<TradeIntentRow[] | null>(null);
  const [tradesError, setTradesError] = useState<'unauthenticated' | 'error' | null>(null);
  const [direction, setDirection] = useState('All directions');
  const [confidenceBand, setConfidenceBand] = useState('All confidence');

  useEffect(() => {
    loadProposalHistory(50)
      .then(setProposals)
      .catch(() => setProposalsError('Unable to load proposal history from the API.'));
    listTrades()
      .then(setTrades)
      .catch((error) => setTradesError(error instanceof ApiError && error.status === 401 ? 'unauthenticated' : 'error'));
  }, []);

  const filteredProposals = useMemo(() => {
    return (proposals ?? []).filter((row) => {
      const directionMatch =
        direction === 'All directions' ||
        (direction === 'Long' && row.direction === 'long') ||
        (direction === 'Short' && row.direction === 'short') ||
        (direction === 'No trade' && row.direction === 'none');
      const confidenceMatch = confidenceBand === 'All confidence' || row.confidenceBand === confidenceBand.toLowerCase();
      return directionMatch && confidenceMatch;
    });
  }, [proposals, direction, confidenceBand]);

  return (
    <main className="shell history-shell">
      <DemoBanner />
      <Topbar active="history" />
      <section className="history-heading">
        <div>
          <p className="eyebrow">Evaluation archive</p>
          <h1>History</h1>
          <p>System proposals and your tracked trades, retained as time-stamped analytical records.</p>
        </div>
        <Badge tone="info">{tab === 'system' ? filteredProposals.length : (trades ?? []).length} records</Badge>
      </section>

      <div className="trade-tabs" role="group" aria-label="History source">
        <button type="button" className={tab === 'system' ? 'active' : ''} onClick={() => setTab('system')}>
          System proposals
        </button>
        <button type="button" className={tab === 'trades' ? 'active' : ''} onClick={() => setTab('trades')}>
          Your trades
        </button>
      </div>

      {tab === 'system' && (
        <>
          <Card className="filter-card">
            <div className="filters" data-testid="history-filters">
              <label>
                Direction
                <select aria-label="Filter by direction" value={direction} onChange={(event) => setDirection(event.target.value)}>
                  <option>All directions</option>
                  <option>Long</option>
                  <option>Short</option>
                  <option>No trade</option>
                </select>
              </label>
              <label>
                Confidence
                <select aria-label="Filter by confidence" value={confidenceBand} onChange={(event) => setConfidenceBand(event.target.value)}>
                  <option>All confidence</option>
                  <option>Very_low</option>
                  <option>Low</option>
                  <option>Moderate</option>
                  <option>High</option>
                </select>
              </label>
            </div>
          </Card>

          {proposalsError && <p className="conclusion-copy conclusion-risk">{proposalsError}</p>}
          {!proposalsError && proposals === null && <p className="conclusion-copy">Loading proposal history…</p>}

          {!proposalsError && proposals !== null && (
            <section className="history-table" aria-label="Proposal records">
              <div className="table-head">
                <span>Proposal</span>
                <span>Setup</span>
                <span>Direction</span>
                <span>Confidence</span>
                <span>Entry / Invalidation</span>
              </div>
              {filteredProposals.map((row) => (
                <Link key={row.id} className="history-row" href={`/evaluations/${row.id}`}>
                  <div>
                    <strong>{new Date(row.createdAt).toLocaleString()}</strong>
                    <small>{row.id}</small>
                  </div>
                  <span>{row.setupType.replaceAll('_', ' ')}</span>
                  <span>{row.direction === 'none' ? 'No trade' : row.direction}</span>
                  <span>
                    {row.confidenceScore}/100 · {row.confidenceBand}
                  </span>
                  <span>
                    {money(row.entryMin)} / {money(row.invalidationPrice)} <i aria-hidden>→</i>
                  </span>
                </Link>
              ))}
            </section>
          )}
        </>
      )}

      {tab === 'trades' && (
        <>
          {tradesError === 'unauthenticated' && (
            <div className="empty-state">
              <p>Sign in to see your trade history.</p>
              <Link href="/login?next=/history" className="btn-secondary new-trade-cta">
                Sign in
              </Link>
            </div>
          )}
          {tradesError === 'error' && <p className="conclusion-copy conclusion-risk">Unable to load your trades.</p>}
          {!tradesError && trades === null && <p className="conclusion-copy">Loading your trades…</p>}
          {!tradesError && trades !== null && trades.length === 0 && (
            <div className="empty-state">
              <p>No trades logged yet.</p>
              <Link href="/trades/new" className="btn-secondary new-trade-cta">
                Log your first trade
              </Link>
            </div>
          )}
          {!tradesError && trades !== null && trades.length > 0 && (
            <section className="history-table" aria-label="Trade records">
              <div className="table-head">
                <span>Trade</span>
                <span>Direction</span>
                <span>Lifecycle</span>
                <span>Timeframe</span>
                <span>Updated</span>
              </div>
              {trades.map((trade) => (
                <Link key={trade.id} className="history-row" href={`/trades/${trade.id}`}>
                  <div>
                    <strong>{trade.instrument}</strong>
                    <small>{trade.id}</small>
                  </div>
                  <span>{trade.direction}</span>
                  <span>{trade.lifecycleState.replaceAll('_', ' ')}</span>
                  <span>{trade.timeframe ?? 'n/a'}</span>
                  <span>
                    {new Date(trade.updatedAt).toLocaleDateString()} <i aria-hidden>→</i>
                  </span>
                </Link>
              ))}
            </section>
          )}
        </>
      )}

      <footer>
        <span>BTC Market Evaluator</span>
        <span>Analytical tool only · No trade execution · Not financial advice.</span>
      </footer>
    </main>
  );
}
