'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Badge, Card, StatusDot } from '@bme/ui';

const records = [
  { id: 'demo-2026-07-23-0715', timestamp: '23 Jul 2026 · 07:15 UTC', regime: 'Range / compression', direction: 'No trade', confidence: 58, outcome: 'Awaiting' },
  { id: 'eval-2026-07-22-1800', timestamp: '22 Jul 2026 · 18:00 UTC', regime: 'Bull trend', direction: 'Long', confidence: 73, outcome: 'Target 1' },
  { id: 'eval-2026-07-22-0900', timestamp: '22 Jul 2026 · 09:00 UTC', regime: 'Transition', direction: 'No trade', confidence: 44, outcome: 'Expired' },
  { id: 'eval-2026-07-21-2000', timestamp: '21 Jul 2026 · 20:00 UTC', regime: 'Bear trend', direction: 'Short', confidence: 68, outcome: 'Invalidated' },
];

export default function HistoryPage() {
  const [direction, setDirection] = useState('All directions');
  const [regime, setRegime] = useState('All regimes');
  const filtered = useMemo(() => records.filter((record) => (direction === 'All directions' || record.direction === direction) && (regime === 'All regimes' || record.regime === regime)), [direction, regime]);
  return <main className="shell history-shell">
    <header className="topbar"><Link href="/" className="wordmark"><span>⌁</span>BME <small>OBSERVATORY</small></Link><nav aria-label="Primary navigation"><Link href="/">Dashboard</Link><Link href="/history">History</Link></nav><StatusDot tone="positive" label="Archive online" /></header>
    <section className="history-heading"><div><p className="eyebrow">Evaluation archive</p><h1>Historical evaluations</h1><p>Original engine outputs retained as time-stamped analytical records.</p></div><Badge tone="info">{filtered.length} records</Badge></section>
    <Card className="filter-card"><div className="filters" data-testid="history-filters"><label>Direction<select aria-label="Filter by direction" value={direction} onChange={(event) => setDirection(event.target.value)}><option>All directions</option><option>Long</option><option>Short</option><option>No trade</option></select></label><label>Structural regime<select aria-label="Filter by structural regime" value={regime} onChange={(event) => setRegime(event.target.value)}><option>All regimes</option><option>Bull trend</option><option>Bear trend</option><option>Range / compression</option><option>Transition</option></select></label><label>Period<select aria-label="Filter by period"><option>Last 30 days</option><option>Last 7 days</option><option>All time</option></select></label></div></Card>
    <section className="history-table" aria-label="Evaluation records"><div className="table-head"><span>Evaluation</span><span>Market state</span><span>Proposal</span><span>Confidence</span><span>Outcome</span></div>{filtered.map((record) => <Link key={record.id} className="history-row" href={`/evaluations/${record.id}`}><div><strong>{record.timestamp}</strong><small>{record.id}</small></div><span>{record.regime}</span><span>{record.direction}</span><span>{record.confidence}/100</span><span>{record.outcome} <i aria-hidden>→</i></span></Link>)}</section>
    <footer><span>BTC Market Evaluator</span><span>Analytical tool only · No trade execution · Not financial advice.</span></footer>
  </main>;
}
