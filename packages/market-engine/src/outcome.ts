import { decimal } from './decimal.js';
import type { Candle, OutcomeRecord, PositionProposal, ProposalOutcome } from './types.js';

function touches(candle: Candle, price: string): boolean {
  return decimal.compare(candle.low, price) <= 0 && decimal.compare(candle.high, price) >= 0;
}

function entryTouched(candle: Candle, proposal: PositionProposal): boolean {
  return proposal.entryZone
    ? decimal.compare(candle.high, proposal.entryZone.low) >= 0 &&
        decimal.compare(candle.low, proposal.entryZone.high) <= 0
    : false;
}

function initialOutcome(now: number): ProposalOutcome {
  return { outcome: 'not_activated', evaluatedAt: now, mfe: '0', mae: '0', notes: [] };
}

/** Returns a new immutable evaluation record; proposal and historical outcomes are never rewritten. */
export function updateOutcome(
  record: OutcomeRecord | PositionProposal,
  candles: Candle[],
  now = Date.now(),
): OutcomeRecord {
  const previous: OutcomeRecord =
    'proposal' in record ? record : { proposal: record, outcome: initialOutcome(now), history: [] };
  const proposal = previous.proposal;
  if (!candles.length) {
    const outcome = {
      ...previous.outcome,
      outcome: 'data_failure' as const,
      evaluatedAt: now,
      notes: [...previous.outcome.notes, 'No candles supplied.'],
    };
    return { proposal, outcome, history: [...previous.history, previous.outcome] };
  }
  if (
    previous.outcome.outcome === 'invalidated' ||
    previous.outcome.outcome === 'target3' ||
    previous.outcome.outcome === 'ambiguous' ||
    previous.outcome.outcome === 'expired'
  )
    return previous;
  let active = previous.outcome.outcome !== 'not_activated';
  let activatedAt = previous.outcome.activatedAt;
  let mfe = decimal.toNumber(previous.outcome.mfe);
  let mae = decimal.toNumber(previous.outcome.mae);
  for (const candle of candles) {
    if (candle.closeTime > proposal.expiresAt && !active) {
      const outcome = {
        ...previous.outcome,
        outcome: 'expired' as const,
        evaluatedAt: now,
        resolvedAt: candle.closeTime,
        notes: [...previous.outcome.notes, 'Proposal expired before activation.'],
      };
      return { proposal, outcome, history: [...previous.history, previous.outcome] };
    }
    if (!active && entryTouched(candle, proposal)) {
      active = true;
      activatedAt = candle.closeTime;
    }
    if (!active || !proposal.invalidation || !proposal.entryZone) continue;
    const entry = decimal.toNumber(proposal.entryZone.low);
    const high = decimal.toNumber(candle.high);
    const low = decimal.toNumber(candle.low);
    const favorable = proposal.direction === 'long' ? high - entry : entry - low;
    const adverse = proposal.direction === 'long' ? entry - low : high - entry;
    mfe = Math.max(mfe, favorable);
    mae = Math.max(mae, adverse);
    const hitInvalidation = touches(candle, proposal.invalidation);
    const hitTargets = proposal.targets.map((target) => touches(candle, target));
    if (hitInvalidation && hitTargets.some(Boolean)) {
      const outcome = {
        outcome: 'ambiguous' as const,
        evaluatedAt: now,
        activatedAt,
        resolvedAt: candle.closeTime,
        mfe: decimal.fromNumber(Math.max(0, mfe)),
        mae: decimal.fromNumber(Math.max(0, mae)),
        notes: [
          ...previous.outcome.notes,
          'Target and invalidation touched in the same candle; ordering is unknowable.',
        ],
      };
      return { proposal, outcome, history: [...previous.history, previous.outcome] };
    }
    if (hitInvalidation) {
      const outcome = {
        outcome: 'invalidated' as const,
        evaluatedAt: now,
        activatedAt,
        resolvedAt: candle.closeTime,
        mfe: decimal.fromNumber(Math.max(0, mfe)),
        mae: decimal.fromNumber(Math.max(0, mae)),
        notes: [...previous.outcome.notes, 'Structural invalidation touched.'],
      };
      return { proposal, outcome, history: [...previous.history, previous.outcome] };
    }
    const highestTarget = hitTargets.reduce((result, hit, index) => (hit ? index + 1 : result), 0);
    if (highestTarget) {
      const outcome = {
        outcome: `target${highestTarget}` as 'target1' | 'target2' | 'target3',
        evaluatedAt: now,
        activatedAt,
        resolvedAt: highestTarget === proposal.targets.length ? candle.closeTime : undefined,
        mfe: decimal.fromNumber(Math.max(0, mfe)),
        mae: decimal.fromNumber(Math.max(0, mae)),
        notes: [...previous.outcome.notes, `Target ${highestTarget} touched.`],
      };
      return { proposal, outcome, history: [...previous.history, previous.outcome] };
    }
  }
  const outcome: ProposalOutcome = {
    outcome: active ? 'active' : 'not_activated',
    evaluatedAt: now,
    activatedAt,
    mfe: decimal.fromNumber(Math.max(0, mfe)),
    mae: decimal.fromNumber(Math.max(0, mae)),
    notes: previous.outcome.notes,
  };
  return { proposal, outcome, history: [...previous.history, previous.outcome] };
}
