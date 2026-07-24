'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import type { TradeEvaluation } from '@bme/shared-types';
import { DemoBanner } from '../../../../components/demo-banner';
import { Topbar } from '../../../../components/topbar';
import { TradeTimeline } from '../../../../components/trade-timeline';
import { listEvaluations } from '../../../../lib/trades';

export default function TradeHistoryPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [evaluations, setEvaluations] = useState<TradeEvaluation[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listEvaluations(id)
      .then((rows) => {
        if (!cancelled) setEvaluations(rows);
      })
      .catch(() => {
        if (!cancelled) setError('Unable to load evaluation history.');
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <main className="shell trade-detail-shell">
      <DemoBanner />
      <Topbar active="trades" />
      <div className="trade-detail-heading">
        <div>
          <p className="eyebrow">Immutable record</p>
          <h1>Evaluation history</h1>
        </div>
        <Link href={`/trades/${id}`} className="btn-secondary">
          ← Back to trade
        </Link>
      </div>
      {error && <p className="conclusion-copy conclusion-risk">{error}</p>}
      {!error && evaluations === null && <p className="conclusion-copy">Loading history…</p>}
      {!error && evaluations !== null && <TradeTimeline evaluations={evaluations} />}
    </main>
  );
}
