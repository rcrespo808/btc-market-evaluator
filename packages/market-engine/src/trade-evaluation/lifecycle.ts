import { EngineThresholds } from '@bme/config';
import type { TradeLifecycleState, TradeVerdict } from '@bme/shared-types';

export interface LifecycleContext {
  /** Price is inside the planned entry zone. */
  priceInEntryZone?: boolean;
  /** Activation / confirmation condition is true. */
  activationMet?: boolean;
  /** User marked the trade as entered (or fill confirmed). */
  entered?: boolean;
  /** Overall score delta vs prior evaluation. */
  scoreDelta?: number;
  overallScore?: number;
  previousOverallScore?: number;
  stopHit?: boolean;
  stopApproaching?: boolean;
  targetHit?: boolean;
  /** At least one but not all targets filled. */
  partialTargetHit?: boolean;
  expired?: boolean;
  closed?: boolean;
  invalidated?: boolean;
  atRisk?: boolean;
  dataUnusable?: boolean;
  leverageDominates?: boolean;
}

export interface LifecycleTransition {
  state: TradeLifecycleState;
  reasons: string[];
}

const TERMINAL = new Set<TradeLifecycleState>([
  'invalidated',
  'closed',
  'expired',
]);

/**
 * Deterministic lifecycle transitions for a monitored trade intent.
 *
 * Flow: draft → watching → activation_met → entered →
 * strengthening|stable|weakening|at_risk → partially_realized|invalidated|closed|expired
 */
export function nextLifecycleState(
  current: TradeLifecycleState,
  context: LifecycleContext,
): LifecycleTransition {
  const reasons: string[] = [];

  if (TERMINAL.has(current) && !context.closed && current !== 'closed') {
    return { state: current, reasons: ['Terminal state retained.'] };
  }

  if (context.closed) {
    reasons.push('Trade marked closed.');
    return { state: 'closed', reasons };
  }
  if (context.expired && current !== 'entered' && !isPostEntry(current)) {
    reasons.push('Trade expired before entry.');
    return { state: 'expired', reasons };
  }
  if (context.invalidated || context.stopHit || context.dataUnusable) {
    reasons.push(
      context.stopHit
        ? 'Stop was crossed.'
        : context.dataUnusable
          ? 'Data became unusable for monitoring.'
          : 'Structural invalidation triggered.',
    );
    return { state: 'invalidated', reasons };
  }

  switch (current) {
    case 'draft':
      reasons.push('Monitoring started; moving to watching.');
      return { state: 'watching', reasons };

    case 'watching':
      if (context.activationMet || context.priceInEntryZone) {
        reasons.push(
          context.activationMet
            ? 'Activation condition met.'
            : 'Price entered the planned zone.',
        );
        return { state: 'activation_met', reasons };
      }
      return { state: 'watching', reasons: ['Still waiting for activation.'] };

    case 'activation_met':
      if (context.entered) {
        reasons.push('Fill/entry confirmed.');
        return { state: 'entered', reasons };
      }
      if (!context.priceInEntryZone && !context.activationMet) {
        reasons.push('Activation faded; returning to watching.');
        return { state: 'watching', reasons };
      }
      return { state: 'activation_met', reasons: ['Awaiting entry confirmation.'] };

    case 'entered':
    case 'strengthening':
    case 'stable':
    case 'weakening':
    case 'at_risk':
    case 'partially_realized':
      return postEntryTransition(current, context);

    default:
      return { state: current, reasons: ['No transition rule matched.'] };
  }
}

function isPostEntry(state: TradeLifecycleState): boolean {
  return (
    state === 'entered' ||
    state === 'strengthening' ||
    state === 'stable' ||
    state === 'weakening' ||
    state === 'at_risk' ||
    state === 'partially_realized'
  );
}

function postEntryTransition(
  current: TradeLifecycleState,
  context: LifecycleContext,
): LifecycleTransition {
  const reasons: string[] = [];

  if (context.expired) {
    reasons.push('Trade expired while open — treat as closed.');
    return { state: 'closed', reasons };
  }

  if (context.partialTargetHit || context.targetHit) {
    if (context.targetHit && !context.partialTargetHit) {
      reasons.push('Final target reached; position can be closed.');
      // Keep partially_realized if more management expected; prefer closed only when explicit.
    }
    reasons.push(
      context.partialTargetHit
        ? 'Partial target realized.'
        : 'Target reached.',
    );
    return { state: 'partially_realized', reasons };
  }

  if (context.atRisk || context.stopApproaching || context.leverageDominates) {
    reasons.push(
      context.leverageDominates
        ? 'Leverage risk dominates the market thesis.'
        : context.stopApproaching
          ? 'Stop is approaching.'
          : 'Position flagged at risk.',
    );
    return { state: 'at_risk', reasons };
  }

  const delta =
    context.scoreDelta ??
    (context.overallScore !== undefined && context.previousOverallScore !== undefined
      ? context.overallScore - context.previousOverallScore
      : 0);

  if (delta >= EngineThresholds.minNotificationScoreChange) {
    reasons.push(`Score improved by ${delta}.`);
    return { state: 'strengthening', reasons };
  }
  if (delta <= -EngineThresholds.minNotificationScoreChange) {
    reasons.push(`Score weakened by ${Math.abs(delta)}.`);
    return { state: 'weakening', reasons };
  }

  if (current === 'entered') {
    reasons.push('Post-entry evidence is stable.');
    return { state: 'stable', reasons };
  }

  reasons.push('No material change; holding current post-entry state.');
  return {
    state:
      current === 'partially_realized'
        ? 'partially_realized'
        : current === 'at_risk'
          ? 'at_risk'
          : 'stable',
    reasons,
  };
}

export interface ReevaluateEvent {
  type: string;
  timestamp?: number;
}

export interface LastEvaluationRef {
  evaluatedAt: string;
  overallScore: number;
  verdict: TradeVerdict | string;
  activationState?: string;
  lifecycleState?: string;
}

export interface ReevaluateThresholds {
  debounceMs?: number;
  minScoreChange?: number;
  now?: number;
}

/** Events that always warrant reevaluation (subject only to a short debounce). */
const ALWAYS_REEVALUATE = new Set([
  'trade_entry_reached',
  'trade_activation_confirmed',
  'trade_invalidated',
  'trade_expired',
  'target_reached',
  'stop_approaching',
  'stop_crossed',
  'liquidation_risk',
  'leverage_warning',
  'data_quality_warning',
  'market_instability',
  'structure_changed',
  'CandleClosed',
  'DataQualityChanged',
  'LiquidationReceived',
  'OpenInterestUpdated',
  'FundingUpdated',
]);

/** High-frequency events that need meaningful thresholds / longer debounce. */
const TICK_LIKE = new Set([
  'SpotTradeReceived',
  'FuturesTradeReceived',
  'MarkPriceUpdated',
  'SpotOrderBookUpdated',
  'FuturesOrderBookUpdated',
  'price_tick',
]);

/**
 * Decide whether a new evaluation should run.
 * Avoids reevaluating on every tick; uses debounce + meaningful event classes.
 */
export function shouldReevaluate(
  event: ReevaluateEvent,
  lastEval: LastEvaluationRef,
  thresholds: ReevaluateThresholds = {},
): boolean {
  const debounceMs = thresholds.debounceMs ?? EngineThresholds.tradeEvalDebounceMs;
  const now = thresholds.now ?? event.timestamp ?? Date.now();
  const lastAt = Date.parse(lastEval.evaluatedAt);
  const elapsed = Number.isFinite(lastAt) ? now - lastAt : Number.POSITIVE_INFINITY;

  if (ALWAYS_REEVALUATE.has(event.type)) {
    // Critical events: allow after a short floor to coalesce bursts.
    const floor = Math.min(debounceMs, 500);
    return elapsed >= floor;
  }

  if (TICK_LIKE.has(event.type)) {
    // Tick-like: require full debounce; caller should also check score/price thresholds.
    return elapsed >= debounceMs * 2;
  }

  // Default market events: standard debounce.
  return elapsed >= debounceMs;
}
