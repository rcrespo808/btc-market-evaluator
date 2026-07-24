import type { TradeEvaluation } from '@bme/shared-types';

type EvaluationWithPrevious = TradeEvaluation & {
  previousOverallScore?: number | null;
  previousVerdict?: string | null;
};

export function TradeStrength({ evaluation }: { evaluation: EvaluationWithPrevious }) {
  const previous = evaluation.previousOverallScore;
  if (previous == null) {
    return <p className="conclusion-copy">First evaluation on record — no prior strength to compare.</p>;
  }
  const delta = evaluation.overallScore - previous;
  const direction = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const arrow = direction === 'up' ? '↑' : direction === 'down' ? '↓' : '→';

  return (
    <p className={`strength-change ${direction}`}>
      <span aria-hidden>{arrow}</span>
      <span>
        {previous} → {evaluation.overallScore} ({delta > 0 ? '+' : ''}
        {delta})
      </span>
      {evaluation.previousVerdict && evaluation.previousVerdict !== evaluation.verdict && (
        <span className="conclusion-copy">
          Verdict {evaluation.previousVerdict.replaceAll('_', ' ')} → {evaluation.verdict.replaceAll('_', ' ')}
        </span>
      )}
    </p>
  );
}
