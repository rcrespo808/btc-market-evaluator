import { Badge, Panel } from '@bme/ui';
import type { TradeEvaluation } from '@bme/shared-types';
import type { TradeIntentRow } from '../lib/trades';

const VERDICT_TONE: Record<string, 'positive' | 'warning' | 'negative' | 'neutral'> = {
  strong: 'positive',
  acceptable: 'positive',
  conditional: 'warning',
  weak: 'warning',
  invalid: 'negative',
  insufficient_data: 'neutral',
};

const ACTION_COPY: Record<string, string> = {
  watch: 'Keep watching — no action required yet.',
  wait_for_confirmation: 'Wait for confirming flow/structure before acting.',
  improve_entry: 'Current price no longer offers a good entry — consider adjusting.',
  reduce_leverage: 'Leverage is elevated relative to the thesis — consider reducing.',
  adjust_stop: 'Stop placement is not well defended — consider adjusting.',
  adjust_target: 'Targets look poorly placed for the current reward/risk — consider adjusting.',
  avoid: 'Evidence does not support this trade in its current form.',
  manage_active_position: 'Trade is active — manage the open position against evolving evidence.',
};

export function TradeSummary({ trade, evaluation }: { trade: TradeIntentRow; evaluation: TradeEvaluation | null }) {
  if (!evaluation) {
    return (
      <Panel title="Trade evaluation" eyebrow="No evaluation yet" className="verdict-banner-panel">
        <p className="conclusion-copy">
          This trade has not been evaluated against current market data yet. Run an evaluation to get a
          verdict, dimension scores, and evidence.
        </p>
      </Panel>
    );
  }

  const tone = VERDICT_TONE[evaluation.verdict] ?? 'neutral';

  return (
    <Panel title="Trade evaluation" eyebrow={`As of ${new Date(evaluation.evaluatedAt).toLocaleString()}`}>
      <div className="verdict-banner">
        <span className="verdict-score">{evaluation.overallScore}</span>
        <div>
          <Badge tone={tone}>{evaluation.verdict.replaceAll('_', ' ')}</Badge>
          <p className="verdict-label" style={{ marginTop: 6 }}>
            {trade.direction.toUpperCase()} {trade.instrument}
          </p>
        </div>
      </div>
      <p className="conclusion-copy">{ACTION_COPY[evaluation.recommendedAction] ?? evaluation.recommendedAction}</p>
      <p className="conclusion-copy">{evaluation.summary}</p>
      {trade.thesis && (
        <>
          <p className="eyebrow" style={{ marginTop: 14 }}>
            Thesis
          </p>
          <p className="conclusion-copy">{trade.thesis}</p>
        </>
      )}
    </Panel>
  );
}
