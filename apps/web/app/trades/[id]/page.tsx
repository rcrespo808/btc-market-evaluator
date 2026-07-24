'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Badge, Panel } from '@bme/ui';
import type { TradeEvaluation } from '@bme/shared-types';
import { DemoBanner } from '../../../components/demo-banner';
import { Topbar } from '../../../components/topbar';
import { MarketChart, type UserTradeLevels } from '../../../components/market-chart';
import { TradeSummary } from '../../../components/trade-summary';
import { TradeDimensions } from '../../../components/trade-dimensions';
import { TradeStrength } from '../../../components/trade-strength';
import { RiskRelationship } from '../../../components/risk-relationship';
import { TradeTimeline } from '../../../components/trade-timeline';
import { closeTrade, evaluateTradeNow, getCurrentEvaluation, getTrade, listEvaluations, type TradeIntentRow } from '../../../lib/trades';

type EvaluationDetails = TradeEvaluation & { dimensionDetails?: { labels?: Record<string, string>; proposalComparison?: { proposalInvalidation?: number | string | null } } };

function num(value: string | number | null | undefined): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export default function TradeDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [trade, setTrade] = useState<TradeIntentRow | null>(null);
  const [evaluation, setEvaluation] = useState<EvaluationDetails | null>(null);
  const [history, setHistory] = useState<TradeEvaluation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [tradeRow, currentEvaluation, evaluations] = await Promise.all([
        getTrade(id),
        getCurrentEvaluation(id),
        listEvaluations(id),
      ]);
      setTrade(tradeRow);
      setEvaluation(currentEvaluation as EvaluationDetails | null);
      setHistory(evaluations);
    } catch {
      setError('Unable to load this trade. Confirm you are signed in and the API is reachable.');
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleEvaluate = async () => {
    setEvaluating(true);
    setActionError(null);
    try {
      await evaluateTradeNow(id);
      await load();
    } catch {
      setActionError('Evaluation failed — market data may be unavailable yet.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleClose = async () => {
    setActionError(null);
    try {
      const updated = await closeTrade(id);
      setTrade(updated);
    } catch {
      setActionError('Failed to close the trade.');
    }
  };

  if (error) {
    return (
      <main className="shell">
        <DemoBanner />
        <Topbar active="trades" />
        <p className="conclusion-copy conclusion-risk">{error}</p>
      </main>
    );
  }

  if (!trade) {
    return (
      <main className="shell">
        <DemoBanner />
        <Topbar active="trades" />
        <p className="conclusion-copy">Loading trade…</p>
      </main>
    );
  }

  const userLevels: UserTradeLevels = {
    entryLow: num(trade.entryMin),
    entryHigh: num(trade.entryMax),
    stop: num(trade.stopPrice),
    invalidation: num(evaluation?.dimensionDetails?.proposalComparison?.proposalInvalidation) ?? num(trade.stopPrice),
    liquidation: num(trade.liquidationPrice),
    targets: trade.targets.map(num).filter((t): t is number => t != null),
  };
  if (!userLevels.entryLow && !userLevels.entryHigh) {
    const single = num(trade.entryPrice) ?? num(trade.actualEntryPrice);
    userLevels.entryLow = single;
    userLevels.entryHigh = single;
  }

  return (
    <main className="shell trade-detail-shell">
      <DemoBanner />
      <Topbar active="trades" />
      <div className="trade-detail-heading">
        <div>
          <p className="eyebrow">{trade.instrument} · {trade.marketType}</p>
          <h1>
            {trade.direction.toUpperCase()} · {trade.lifecycleState.replaceAll('_', ' ')}
          </h1>
        </div>
        <div className="form-actions" style={{ marginTop: 0 }}>
          <Link href={`/trades/${id}/history`} className="btn-secondary">
            Full history
          </Link>
          <button type="button" className="btn-primary" onClick={handleEvaluate} disabled={evaluating}>
            {evaluating ? 'Evaluating…' : 'Run evaluation'}
          </button>
          {trade.closedAt == null && (
            <button type="button" className="btn-secondary" onClick={handleClose}>
              Close trade
            </button>
          )}
        </div>
      </div>

      {actionError && <p className="conclusion-copy conclusion-risk">{actionError}</p>}

      <TradeSummary trade={trade} evaluation={evaluation} />

      {evaluation && (
        <div className="split-row">
          <Panel title="Strength" eyebrow="Score change since last evaluation">
            <TradeStrength evaluation={evaluation} />
          </Panel>
          <RiskRelationship
            trade={trade}
            proposalInvalidation={num(evaluation.dimensionDetails?.proposalComparison?.proposalInvalidation)}
          />
        </div>
      )}

      {evaluation && <TradeDimensions evaluation={evaluation} dimensionDetails={evaluation.dimensionDetails} />}

      <Panel title="Market chart" eyebrow="Your levels overlaid on price" action={<Badge tone="info">{trade.timeframe ?? 'swing'}</Badge>}>
        <MarketChart userLevels={userLevels} defaultToggles={{ proposal: false, user: true }} />
      </Panel>

      <TradeTimeline evaluations={history} compact />
    </main>
  );
}
