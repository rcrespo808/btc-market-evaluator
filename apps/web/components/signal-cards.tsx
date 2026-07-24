import { Card, ScoreBar } from '@bme/ui';
import type { Dimension } from '../lib/evaluation';

const arrow = (direction: string) => (direction === 'bullish' ? '↑' : direction === 'bearish' ? '↓' : '↔');

const DIMENSION_TOOLTIPS: Record<string, string> = {
  Structure: 'Higher-timeframe trend, range, and swing structure alignment.',
  Flow: 'Spot vs. futures aggressor flow and whether buying/selling is being absorbed.',
  'Leverage Pressure': 'Open interest, funding, and positioning crowding across long/short leverage.',
  Volatility: 'Realized and implied volatility regime (formerly "Temperature").',
  Liquidations: 'Recent liquidation notional, cascade intensity, and long/short imbalance.',
};

export function SignalCards({ dimensions }: { dimensions: Dimension[] }) {
  return (
    <section className="dimensions" aria-label="Signal cards">
      {dimensions.map((dimension) => (
        <Card className="dimension-card" key={dimension.key}>
          <div className="dimension-heading">
            <div>
              <p className="eyebrow">
                {dimension.key}
                <span
                  className="info-tip"
                  tabIndex={0}
                  role="note"
                  aria-label={DIMENSION_TOOLTIPS[dimension.key] ?? dimension.key}
                  title={DIMENSION_TOOLTIPS[dimension.key] ?? dimension.key}
                >
                  ⓘ
                </span>
              </p>
              <h2>
                <span aria-hidden>{arrow(dimension.direction)}</span> {dimension.label}
              </h2>
            </div>
            <span className="direction-text">{dimension.direction}</span>
          </div>
          <ScoreBar value={dimension.score} label={`${dimension.key} score`} />
          <p>{dimension.explanation}</p>
          <details className="evidence-details">
            <summary>
              View evidence <span aria-hidden>→</span>
            </summary>
            <dl>
              <div>
                <dt>Supports</dt>
                <dd>{dimension.support || 'No supporting signal recorded.'}</dd>
              </div>
              <div>
                <dt>Contradicts</dt>
                <dd>{dimension.contradict || 'No contradicting signal recorded.'}</dd>
              </div>
            </dl>
          </details>
        </Card>
      ))}
    </section>
  );
}
