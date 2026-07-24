import { Badge, Panel } from '@bme/ui';
import type { Evaluation } from '../lib/evaluation';

const directionCopy: Record<string, string> = {
  long: 'Long',
  short: 'Short',
  none: 'No trade',
};

function mainRisk(evaluation: Evaluation): string {
  const topContradiction = evaluation.contradicts[0];
  if (topContradiction) return topContradiction.explanation;
  if (evaluation.risk) return `Risk classification: ${evaluation.risk}.`;
  return 'No dominant risk factor identified from current evidence.';
}

export function PrimaryMarketConclusion({ evaluation }: { evaluation: Evaluation }) {
  const { proposal } = evaluation;
  const badgeTone =
    proposal.direction === 'none' ? 'warning' : proposal.direction === 'long' ? 'positive' : 'negative';

  return (
    <Panel
      title="Market conclusion"
      eyebrow="What the evidence supports right now"
      action={<Badge tone={badgeTone}>{directionCopy[proposal.direction] ?? proposal.status}</Badge>}
      className="market-conclusion"
    >
      <div className="conclusion-grid">
        <div className="conclusion-block conclusion-primary">
          <p className="eyebrow">Market is doing</p>
          <p className="conclusion-lead">
            {evaluation.structural} · {evaluation.tactical}
          </p>
          <p className="conclusion-copy">{proposal.reason}</p>
        </div>
        <div className="conclusion-block">
          <p className="eyebrow">Defensible position</p>
          <p className="conclusion-value">
            {directionCopy[proposal.direction] ?? proposal.status} · {proposal.setup}
          </p>
          <p className="conclusion-copy">
            Entry {proposal.entry} · Invalidation {proposal.invalidation}
          </p>
        </div>
        <div className="conclusion-block">
          <p className="eyebrow">Main risk</p>
          <p className="conclusion-copy conclusion-risk">{mainRisk(evaluation)}</p>
        </div>
        <div className="conclusion-block">
          <p className="eyebrow">Confidence</p>
          <p className="conclusion-value">{evaluation.confidence}/100</p>
          <p className="conclusion-copy">Reflects evidence coherence, not guaranteed probability.</p>
        </div>
      </div>
    </Panel>
  );
}
