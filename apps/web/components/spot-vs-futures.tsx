import { Panel } from '@bme/ui';
import type { Evaluation } from '../lib/evaluation';

const INTERPRETATIONS: Record<string, { headline: string; detail: string }> = {
  spot_led: {
    headline: 'Spot is leading the move',
    detail: 'Real demand/supply in spot is driving price; futures are following rather than forcing it.',
  },
  futures_led: {
    headline: 'Futures are leading the move',
    detail: 'Leveraged futures flow is pushing price; spot is reacting rather than initiating. Watch for reversion if leverage unwinds.',
  },
  confirmed: {
    headline: 'Spot and futures agree',
    detail: 'Both venues show the same directional pressure — a more durable signal than either alone.',
  },
  divergent: {
    headline: 'Spot and futures disagree',
    detail: 'One market is buying while the other sells. Divergence like this often resolves with a sharp move once one side capitulates.',
  },
  short_covering: {
    headline: 'Short covering in futures',
    detail: 'Futures short positions are being closed out (forced buying), inflating upside momentum without matching spot conviction.',
  },
  long_liquidation: {
    headline: 'Long liquidations in futures',
    detail: 'Leveraged longs are being forced out, accelerating downside without matching spot selling pressure.',
  },
  balanced: {
    headline: 'Spot and futures are balanced',
    detail: 'Neither market shows a directional edge over the other right now.',
  },
};

export function SpotVsFutures({ evaluation }: { evaluation: Evaluation }) {
  const interpretation = INTERPRETATIONS[evaluation.flowDivergence] ?? INTERPRETATIONS.balanced!;
  const basisLabel = `${evaluation.basis > 0 ? '+' : ''}${evaluation.basis.toFixed(3)}%`;
  const premium = evaluation.basis > 0 ? 'futures trade at a premium to spot' : evaluation.basis < 0 ? 'futures trade at a discount to spot' : 'futures track spot closely';

  return (
    <Panel title="Spot vs. futures" eyebrow="Cross-market read" className="spot-vs-futures">
      <p className="conclusion-lead">{interpretation.headline}</p>
      <p className="conclusion-copy">{interpretation.detail}</p>
      <p className="conclusion-copy">
        Basis is {basisLabel} — {premium}.
      </p>
    </Panel>
  );
}
