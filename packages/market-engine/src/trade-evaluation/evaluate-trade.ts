import { ENGINE_VERSION } from '@bme/shared-types';
import type {
  FlowDivergenceInterpretation,
  RecommendedAction,
  TargetEvaluation,
  TemperatureState,
  TradeActivationState,
  TradeEvaluation,
  TradeVerdict,
} from '@bme/shared-types';
import { decimal } from '../decimal.js';
import type { FeatureSet, MarketState, PositionProposal } from '../types.js';
import {
  aggregateTargetScore,
  scoreEntryQuality,
  scoreFlowConfirmation,
  scoreLeverageRisk,
  scorePositioning,
  scoreStopQuality,
  scoreStructuralAlignment,
  scoreTargets,
  scoreTiming,
  type DimensionScoreResult,
  type LeverageScoreResult,
} from './dimensions.js';
import { resolveEntryReference, validateTradeIntent, type TradeIntentCreate } from './validation.js';

export type EvidenceGroup = 'supports' | 'weakens' | 'invalidates' | 'still_required';

export interface TradeEvidenceItem {
  category: string;
  timeframe: string;
  signal: string;
  rawValue: string | number | null;
  normalizedScore: number;
  weight: number;
  contribution: number;
  supportsTrade: boolean;
  evidenceGroup: EvidenceGroup;
  explanation: string;
}

export interface EvidenceLedger {
  supports: TradeEvidenceItem[];
  weakens: TradeEvidenceItem[];
  invalidates: TradeEvidenceItem[];
  still_required: TradeEvidenceItem[];
}

export const DIMENSION_WEIGHTS = {
  structural: 0.2,
  entry: 0.15,
  stop: 0.15,
  target: 0.1,
  flow: 0.15,
  positioning: 0.1,
  timing: 0.05,
  risk: 0.1,
} as const;

export interface EvaluateTradeInput {
  intent: TradeIntentCreate | unknown;
  marketState: MarketState;
  features: FeatureSet;
  currentPrice: string;
  marketSnapshotId?: string;
  tradeIntentId?: string;
  evaluatedAt?: string;
  id?: string;
  proposal?: PositionProposal | null;
  spotDelta?: number;
  futuresDelta?: number;
  spotCvd?: number;
  futuresCvd?: number;
  divergence?: FlowDivergenceInterpretation;
  fundingPercentile?: number | null;
  oiChange?: number | null;
  basis?: number | null;
  liquidationState?: string;
  temperature?: TemperatureState;
  atrPercentile?: number | null;
  realizedVol?: number | null;
  priceVelocity?: number | null;
  structuralInvalidation?: string | null;
}

export interface TradeEvaluationResult {
  ok: true;
  evaluation: TradeEvaluation;
  dimensions: {
    structural: DimensionScoreResult;
    entry: DimensionScoreResult;
    stop: DimensionScoreResult;
    target: DimensionScoreResult;
    flow: DimensionScoreResult;
    positioning: DimensionScoreResult;
    timing: DimensionScoreResult;
    risk: LeverageScoreResult;
  };
  targetEvaluations: TargetEvaluation[];
  evidence: EvidenceLedger;
  dimensionDetails: Record<string, unknown>;
}

export interface TradeEvaluationFailure {
  ok: false;
  errors: string[];
}

export type EvaluateTradeOutput = TradeEvaluationResult | TradeEvaluationFailure;

function distanceAtr(from: string, to: string, atr: string | null): number | null {
  if (!atr) return null;
  const a = decimal.toNumber(atr);
  if (!Number.isFinite(a) || a <= 0) return null;
  return Math.abs(decimal.toNumber(decimal.sub(from, to))) / a;
}

function mapActivation(entryLabel: string, intent: TradeIntentCreate): TradeActivationState {
  if (intent.status === 'entered') return 'active';
  switch (entryLabel) {
    case 'premature':
      return 'premature';
    case 'waiting_for_confirmation':
      return 'watching';
    case 'well_positioned':
      return 'active';
    case 'late':
      return 'late';
    case 'chasing':
    case 'missed':
      return 'chasing';
    case 'invalid':
      return 'invalid';
    default:
      return 'watching';
  }
}

function mapVerdict(
  overall: number,
  opts: {
    dataUnusable: boolean;
    leverageDominates: boolean;
    stopInvalid: boolean;
    structuralBroken: boolean;
  },
): TradeVerdict {
  if (opts.dataUnusable) return 'insufficient_data';
  if (opts.stopInvalid || opts.structuralBroken || (opts.leverageDominates && overall < 40)) {
    return 'invalid';
  }
  if (overall >= 75) return 'strong';
  if (overall >= 60) return 'acceptable';
  if (overall >= 45) return 'conditional';
  return 'weak';
}

function mapAction(
  verdict: TradeVerdict,
  activation: TradeActivationState,
  dims: TradeEvaluationResult['dimensions'],
  intent: TradeIntentCreate,
): RecommendedAction {
  if (intent.status === 'entered') return 'manage_active_position';
  if (verdict === 'invalid' || verdict === 'insufficient_data') return 'avoid';
  if (dims.risk.leverageDominatesThesis || (intent.leverage ?? 1) > 5) return 'reduce_leverage';
  if (dims.stop.score < 40) return 'adjust_stop';
  if (dims.target.score < 40) return 'adjust_target';
  if (activation === 'chasing' || activation === 'late' || dims.entry.score < 45) {
    return 'improve_entry';
  }
  if (activation === 'premature' || dims.flow.score < 45) return 'wait_for_confirmation';
  if (verdict === 'weak') return 'avoid';
  return 'watch';
}

function pushEvidence(
  ledger: EvidenceLedger,
  item: Omit<TradeEvidenceItem, 'supportsTrade'>,
): void {
  const full: TradeEvidenceItem = {
    ...item,
    supportsTrade: item.evidenceGroup === 'supports',
  };
  ledger[item.evidenceGroup].push(full);
}

function buildEvidence(
  dims: TradeEvaluationResult['dimensions'],
  intent: TradeIntentCreate,
): EvidenceLedger {
  const ledger: EvidenceLedger = {
    supports: [],
    weakens: [],
    invalidates: [],
    still_required: [],
  };

  const addDim = (
    category: string,
    dim: DimensionScoreResult,
    weight: number,
  ): void => {
    for (const text of dim.supporting) {
      pushEvidence(ledger, {
        category,
        timeframe: intent.timeframe,
        signal: dim.label,
        rawValue: dim.score,
        normalizedScore: dim.score,
        weight,
        contribution: Number((dim.score * weight).toFixed(2)),
        evidenceGroup: 'supports',
        explanation: text,
      });
    }
    for (const text of dim.contradictory) {
      const invalidates =
        text.includes('Leverage risk dominates') ||
        dim.label === 'invalid' ||
        dim.label === 'liquidation_dominates';
      pushEvidence(ledger, {
        category,
        timeframe: intent.timeframe,
        signal: dim.label,
        rawValue: dim.score,
        normalizedScore: dim.score,
        weight,
        contribution: Number((dim.score * weight).toFixed(2)),
        evidenceGroup: invalidates ? 'invalidates' : 'weakens',
        explanation: text,
      });
    }
  };

  addDim('structure', dims.structural, DIMENSION_WEIGHTS.structural);
  addDim('entry', dims.entry, DIMENSION_WEIGHTS.entry);
  addDim('stop', dims.stop, DIMENSION_WEIGHTS.stop);
  addDim('target', dims.target, DIMENSION_WEIGHTS.target);
  addDim('flow', dims.flow, DIMENSION_WEIGHTS.flow);
  addDim('pressure', dims.positioning, DIMENSION_WEIGHTS.positioning);
  addDim('temperature', dims.timing, DIMENSION_WEIGHTS.timing);
  addDim('liquidations', dims.risk, DIMENSION_WEIGHTS.risk);

  if (dims.entry.label === 'waiting_for_confirmation' || dims.entry.label === 'premature') {
    pushEvidence(ledger, {
      category: 'entry',
      timeframe: intent.timeframe,
      signal: 'activation',
      rawValue: null,
      normalizedScore: dims.entry.score,
      weight: DIMENSION_WEIGHTS.entry,
      contribution: 0,
      evidenceGroup: 'still_required',
      explanation: 'Price activation / confirmation inside the entry zone is still required.',
    });
  }

  if (dims.flow.label === 'neutral' || dims.flow.label === 'partial_confirmation') {
    pushEvidence(ledger, {
      category: 'flow',
      timeframe: intent.timeframe,
      signal: 'flow_confirmation',
      rawValue: null,
      normalizedScore: dims.flow.score,
      weight: DIMENSION_WEIGHTS.flow,
      contribution: 0,
      evidenceGroup: 'still_required',
      explanation: 'Stronger spot/futures flow confirmation would improve the case.',
    });
  }

  return ledger;
}

function compareToProposal(
  intent: TradeIntentCreate,
  proposal: PositionProposal | null | undefined,
): Record<string, unknown> {
  if (!proposal) return { proposalComparison: null };
  const entry = resolveEntryReference(intent);
  const directionMatch =
    proposal.direction === 'none' ? false : proposal.direction === intent.direction;
  const proposalEntry =
    proposal.entryZone !== null
      ? {
          low: proposal.entryZone.low,
          high: proposal.entryZone.high,
        }
      : null;
  const overlapsZone =
    entry !== null &&
    proposal.entryZone !== null &&
    decimal.compare(entry, proposal.entryZone.low) >= 0 &&
    decimal.compare(entry, proposal.entryZone.high) <= 0;

  return {
    proposalComparison: {
      note: 'System proposal is compared independently; it is not reused as the user trade.',
      proposalDirection: proposal.direction,
      proposalSetup: proposal.setup,
      directionMatch,
      proposalEntryZone: proposalEntry,
      userEntry: entry,
      entryOverlapsProposalZone: overlapsZone,
      proposalInvalidation: proposal.invalidation,
      userStop: intent.stopPrice,
      proposalTargets: proposal.targets,
      userTargets: intent.targets,
      proposalLeverage: proposal.leverage,
      userLeverage: intent.leverage ?? null,
      proposalRiskClass: proposal.riskClass,
      abstentionReason: proposal.abstentionReason,
    },
  };
}

export function evaluateTrade(input: EvaluateTradeInput): EvaluateTradeOutput {
  const validated = validateTradeIntent(input.intent);
  if (!validated.ok) {
    return { ok: false, errors: validated.errors };
  }
  const intent = validated.value;
  const { features, marketState } = input;
  const atr = features.atr;

  const structural = scoreStructuralAlignment(intent, marketState, features);
  const entry = scoreEntryQuality(intent, input.currentPrice, atr, features);
  const stop = scoreStopQuality(intent, atr, features.swings);
  const targetEvaluations = scoreTargets(intent, atr);
  const target = aggregateTargetScore(targetEvaluations);
  const flow = scoreFlowConfirmation(
    intent,
    input.spotDelta ?? decimal.toNumber(features.aggression.delta),
    input.futuresDelta ?? 0,
    input.spotCvd ?? decimal.toNumber(features.aggression.delta),
    input.futuresCvd ?? 0,
    input.divergence ??
      (Math.abs(features.aggression.imbalance) > 0.2 ? 'confirmed' : 'balanced'),
  );
  const positioning = scorePositioning(
    intent,
    input.fundingPercentile ?? features.fundingPercentile,
    input.oiChange ?? features.oiChangePercent,
    input.basis ?? features.basisBps,
    input.liquidationState ?? 'normal',
  );
  const timing = scoreTiming(
    intent,
    input.temperature ?? marketState.volatilityState,
    input.atrPercentile ?? null,
    input.realizedVol ?? features.realizedVolatility,
    input.priceVelocity ?? null,
  );
  const risk = scoreLeverageRisk(
    intent,
    atr,
    input.structuralInvalidation ?? input.proposal?.invalidation ?? intent.stopPrice,
  );

  const dimensions = {
    structural,
    entry,
    stop,
    target,
    flow,
    positioning,
    timing,
    risk,
  };

  const overallScore = Math.round(
    structural.score * DIMENSION_WEIGHTS.structural +
      entry.score * DIMENSION_WEIGHTS.entry +
      stop.score * DIMENSION_WEIGHTS.stop +
      target.score * DIMENSION_WEIGHTS.target +
      flow.score * DIMENSION_WEIGHTS.flow +
      positioning.score * DIMENSION_WEIGHTS.positioning +
      timing.score * DIMENSION_WEIGHTS.timing +
      risk.score * DIMENSION_WEIGHTS.risk,
  );

  const dataUnusable =
    features.dataQuality.state === 'unusable' ||
    features.dataQuality.state === 'poor' ||
    marketState.structuralRegime === 'insufficient_data';

  const activationState = mapActivation(entry.label, intent);
  const verdict = mapVerdict(overallScore, {
    dataUnusable,
    leverageDominates: risk.leverageDominatesThesis,
    stopInvalid: stop.label === 'invalid',
    structuralBroken: structural.label === 'misaligned' && structural.score < 30,
  });
  const recommendedAction = mapAction(verdict, activationState, dimensions, intent);

  const entryRef = resolveEntryReference(intent);
  const expectedRewardRisk =
    targetEvaluations[0]?.rewardRisk ??
    (entryRef
      ? (() => {
          const riskAmt = Math.abs(decimal.toNumber(decimal.sub(entryRef, intent.stopPrice)));
          const rewardAmt = Math.abs(
            decimal.toNumber(decimal.sub(intent.targets[0]!, entryRef)),
          );
          return riskAmt > 0 ? Number((rewardAmt / riskAmt).toFixed(4)) : null;
        })()
      : null);

  const invalidationDistanceAtr = entryRef
    ? distanceAtr(
        entryRef,
        input.structuralInvalidation ?? intent.stopPrice,
        atr,
      )
    : null;
  const liquidationDistanceAtr =
    entryRef && intent.liquidationPrice
      ? distanceAtr(entryRef, intent.liquidationPrice, atr)
      : null;

  const evidence = buildEvidence(dimensions, intent);
  const dimensionDetails: Record<string, unknown> = {
    weights: DIMENSION_WEIGHTS,
    labels: {
      structural: structural.label,
      entry: entry.label,
      stop: stop.label,
      target: target.label,
      flow: flow.label,
      positioning: positioning.label,
      timing: timing.label,
      risk: risk.label,
    },
    recommendedLeverage: risk.recommendedLeverage,
    leverageDominatesThesis: risk.leverageDominatesThesis,
    ...compareToProposal(intent, input.proposal),
  };

  const summaryParts = [
    `Verdict ${verdict} (score ${overallScore}).`,
    `Activation ${activationState}.`,
    `Action: ${recommendedAction}.`,
  ];
  if (risk.leverageDominatesThesis) {
    summaryParts.push('Leverage risk dominates the market thesis.');
  }
  if (structural.supporting[0]) summaryParts.push(structural.supporting[0]);
  if (entry.contradictory[0]) summaryParts.push(entry.contradictory[0]);

  const evaluation: TradeEvaluation = {
    id: input.id ?? 'eval-local',
    tradeIntentId: input.tradeIntentId ?? 'intent-local',
    marketSnapshotId: input.marketSnapshotId ?? 'snapshot-local',
    evaluatedAt: input.evaluatedAt ?? new Date(0).toISOString(),
    engineVersion: ENGINE_VERSION,
    verdict,
    overallScore,
    structuralScore: structural.score,
    entryScore: entry.score,
    stopScore: stop.score,
    targetScore: target.score,
    flowScore: flow.score,
    positioningScore: positioning.score,
    timingScore: timing.score,
    riskScore: risk.score,
    activationState,
    expectedRewardRisk,
    invalidationDistanceAtr:
      invalidationDistanceAtr !== null
        ? Number(invalidationDistanceAtr.toFixed(4))
        : null,
    liquidationDistanceAtr:
      liquidationDistanceAtr !== null
        ? Number(liquidationDistanceAtr.toFixed(4))
        : null,
    recommendedAction,
    summary: summaryParts.join(' '),
    targetEvaluations,
    lifecycleState: intent.status === 'entered' ? 'entered' : 'watching',
  };

  return {
    ok: true,
    evaluation,
    dimensions,
    targetEvaluations,
    evidence,
    dimensionDetails,
  };
}
