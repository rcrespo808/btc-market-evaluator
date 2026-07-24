import { Badge, Panel } from '@bme/ui';
import type { TradeEvaluation } from '@bme/shared-types';

const VERDICT_TONE: Record<string, 'positive' | 'warning' | 'negative' | 'neutral'> = {
  strong: 'positive',
  acceptable: 'positive',
  conditional: 'warning',
  weak: 'warning',
  invalid: 'negative',
  insufficient_data: 'neutral',
};

export function TradeTimeline({ evaluations, compact = false }: { evaluations: TradeEvaluation[]; compact?: boolean }) {
  const items = compact ? evaluations.slice(0, 5) : evaluations;

  const body = (
    <ol className="trade-timeline-list">
      {items.map((evaluation) => (
        <li key={evaluation.id}>
          <span className="timeline-time">{new Date(evaluation.evaluatedAt).toLocaleString()}</span>
          <div className="timeline-body">
            <Badge tone={VERDICT_TONE[evaluation.verdict] ?? 'neutral'}>{evaluation.verdict.replaceAll('_', ' ')}</Badge>
            <p>
              Score {evaluation.overallScore} · {evaluation.recommendedAction.replaceAll('_', ' ')}
            </p>
            <p>{evaluation.summary}</p>
          </div>
        </li>
      ))}
    </ol>
  );

  if (compact) {
    return (
      <Panel title="Timeline" eyebrow="Recent evaluations" className="trade-timeline">
        {items.length === 0 ? <p className="conclusion-copy">No evaluations recorded yet.</p> : body}
      </Panel>
    );
  }

  return items.length === 0 ? <p className="conclusion-copy">No evaluations recorded yet.</p> : body;
}
