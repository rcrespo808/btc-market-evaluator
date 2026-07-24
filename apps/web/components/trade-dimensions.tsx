import { Panel } from '@bme/ui';
import type { TradeEvaluation } from '@bme/shared-types';

type DimensionDetails = {
  labels?: Record<string, string>;
};

const DIMENSION_ROWS: Array<{ key: keyof TradeEvaluation; label: string; detailKey: string }> = [
  { key: 'structuralScore', label: 'Structural alignment', detailKey: 'structural' },
  { key: 'entryScore', label: 'Entry quality', detailKey: 'entry' },
  { key: 'stopScore', label: 'Stop quality', detailKey: 'stop' },
  { key: 'targetScore', label: 'Target quality', detailKey: 'target' },
  { key: 'flowScore', label: 'Flow confirmation', detailKey: 'flow' },
  { key: 'positioningScore', label: 'Positioning pressure', detailKey: 'positioning' },
  { key: 'timingScore', label: 'Timing / volatility', detailKey: 'timing' },
  { key: 'riskScore', label: 'Leverage risk', detailKey: 'risk' },
];

const scoreTone = (score: number) => (score >= 65 ? 'positive' : score >= 40 ? 'warning' : 'negative');

export function TradeDimensions({
  evaluation,
  dimensionDetails,
}: {
  evaluation: TradeEvaluation;
  dimensionDetails?: DimensionDetails;
}) {
  return (
    <Panel title="Dimension status" eyebrow="Eight scored dimensions" className="trade-dimensions">
      <div className="dimension-rows">
        {DIMENSION_ROWS.map((row) => {
          const score = Number(evaluation[row.key] ?? 0);
          const tone = scoreTone(score);
          const label = dimensionDetails?.labels?.[row.detailKey];
          return (
            <div className="dimension-row" key={row.key}>
              <span className="dimension-row-label">{row.label}</span>
              <div className="bme-score" aria-label={`${row.label}: ${score}`}>
                <div className="bme-score__track">
                  <span
                    className={`bme-score__fill bme-score__fill--${tone}`}
                    style={{ width: `${score}%`, left: 0 }}
                  />
                </div>
              </div>
              <span className="bme-score__value">
                {score}
                {label ? ` · ${label.replaceAll('_', ' ')}` : ''}
              </span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}
