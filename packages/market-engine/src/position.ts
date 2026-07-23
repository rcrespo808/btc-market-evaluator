import { EngineThresholds } from '@bme/config';
import { CONFIDENCE_DISCLAIMER } from '@bme/shared-types';
import { decimal } from './decimal.js';
import { candleAnatomy } from './features.js';
import type { Candle, FeatureSet, MarketInputs, MarketState, PositionProposal } from './types.js';

type Candidate = {
  setup: Exclude<PositionProposal['setup'], 'no_trade'>;
  direction: 'long' | 'short';
  activation: string;
  entry: string;
  invalidation: string;
  targets: string[];
  rationale: string;
};

const last = <T>(items: T[]): T | undefined => items[items.length - 1];
const min = (values: string[]) => decimal.min(values) ?? '0';
const max = (values: string[]) => decimal.max(values) ?? '0';

function trendPullback(candles: Candle[], features: FeatureSet): Candidate | null {
  const candle = last(candles);
  if (!candle || !features.ema || features.structure === 'insufficient_data') return null;
  if (features.structure === 'HH_HL' && decimal.compare(candle.close, features.ema) <= 0) {
    const invalidation = min(candles.slice(-5).map((item) => item.low));
    return {
      setup: 'trend_pullback',
      direction: 'long',
      activation: 'Close back above the 14-period EMA.',
      entry: candle.close,
      invalidation,
      targets: [
        decimal.add(candle.close, decimal.sub(candle.close, invalidation)),
        decimal.add(candle.close, decimal.mul(decimal.sub(candle.close, invalidation), '2')),
      ],
      rationale: 'Bullish structure is pulling back into the EMA.',
    };
  }
  if (features.structure === 'LH_LL' && decimal.compare(candle.close, features.ema) >= 0) {
    const invalidation = max(candles.slice(-5).map((item) => item.high));
    return {
      setup: 'trend_pullback',
      direction: 'short',
      activation: 'Close back below the 14-period EMA.',
      entry: candle.close,
      invalidation,
      targets: [
        decimal.sub(candle.close, decimal.sub(invalidation, candle.close)),
        decimal.sub(candle.close, decimal.mul(decimal.sub(invalidation, candle.close), '2')),
      ],
      rationale: 'Bearish structure is pulling back into the EMA.',
    };
  }
  return null;
}

export function detectBreakoutAcceptance(candles: Candle[]): Candidate | null {
  const candle = last(candles);
  const prior = candles.slice(-11, -1);
  if (!candle || prior.length < 5) return null;
  const resistance = max(prior.map((item) => item.high));
  const support = min(prior.map((item) => item.low));
  if (decimal.compare(candle.close, resistance) > 0) {
    const risk = decimal.sub(candle.close, resistance);
    return {
      setup: 'breakout_acceptance',
      direction: 'long',
      activation: 'Hold above prior resistance on a subsequent close.',
      entry: candle.close,
      invalidation: resistance,
      targets: [
        decimal.add(candle.close, decimal.mul(risk, '1.5')),
        decimal.add(candle.close, decimal.mul(risk, '2.5')),
      ],
      rationale: 'Close accepted above recent resistance.',
    };
  }
  if (decimal.compare(candle.close, support) < 0) {
    const risk = decimal.sub(support, candle.close);
    return {
      setup: 'breakout_acceptance',
      direction: 'short',
      activation: 'Hold below prior support on a subsequent close.',
      entry: candle.close,
      invalidation: support,
      targets: [
        decimal.sub(candle.close, decimal.mul(risk, '1.5')),
        decimal.sub(candle.close, decimal.mul(risk, '2.5')),
      ],
      rationale: 'Close accepted below recent support.',
    };
  }
  return null;
}

export function detectFailedBreakout(candles: Candle[]): Candidate | null {
  const candle = last(candles);
  const prior = candles.slice(-11, -1);
  if (!candle || prior.length < 5) return null;
  const resistance = max(prior.map((item) => item.high));
  const support = min(prior.map((item) => item.low));
  if (
    decimal.compare(candle.high, resistance) > 0 &&
    decimal.compare(candle.close, resistance) < 0
  ) {
    const risk = decimal.sub(candle.high, candle.close);
    return {
      setup: 'failed_breakout',
      direction: 'short',
      activation: 'Remain below failed breakout level.',
      entry: candle.close,
      invalidation: candle.high,
      targets: [
        decimal.sub(candle.close, decimal.mul(risk, '1.5')),
        decimal.sub(candle.close, decimal.mul(risk, '2.5')),
      ],
      rationale: 'Upside breakout failed and closed back below resistance.',
    };
  }
  if (decimal.compare(candle.low, support) < 0 && decimal.compare(candle.close, support) > 0) {
    const risk = decimal.sub(candle.close, candle.low);
    return {
      setup: 'failed_breakout',
      direction: 'long',
      activation: 'Remain above failed breakdown level.',
      entry: candle.close,
      invalidation: candle.low,
      targets: [
        decimal.add(candle.close, decimal.mul(risk, '1.5')),
        decimal.add(candle.close, decimal.mul(risk, '2.5')),
      ],
      rationale: 'Downside breakout failed and closed back above support.',
    };
  }
  return null;
}

export function detectLiquiditySweep(candles: Candle[]): Candidate | null {
  const candle = last(candles);
  const prior = candles.slice(-21, -1);
  if (!candle || prior.length < 8) return null;
  const high = max(prior.map((item) => item.high));
  const low = min(prior.map((item) => item.low));
  if (decimal.compare(candle.low, low) < 0 && decimal.compare(candle.close, low) > 0) {
    const risk = decimal.sub(candle.close, candle.low);
    return {
      setup: 'liquidity_sweep',
      direction: 'long',
      activation: 'Hold above swept low.',
      entry: candle.close,
      invalidation: candle.low,
      targets: [decimal.add(candle.close, decimal.mul(risk, '1.5')), high],
      rationale: 'Sell-side liquidity was swept and reclaimed.',
    };
  }
  if (decimal.compare(candle.high, high) > 0 && decimal.compare(candle.close, high) < 0) {
    const risk = decimal.sub(candle.high, candle.close);
    return {
      setup: 'liquidity_sweep',
      direction: 'short',
      activation: 'Hold below swept high.',
      entry: candle.close,
      invalidation: candle.high,
      targets: [decimal.sub(candle.close, decimal.mul(risk, '1.5')), low],
      rationale: 'Buy-side liquidity was swept and rejected.',
    };
  }
  return null;
}

function liquidationExhaustion(candles: Candle[], features: FeatureSet): Candidate | null {
  const candle = last(candles);
  if (!candle || (features.realizedVolatility ?? 0) < 1) return null;
  const anatomy = candleAnatomy(candle);
  if (anatomy.lowerWick > 0.55 && features.aggression.imbalance > 0) {
    const risk = decimal.sub(candle.close, candle.low);
    return {
      setup: 'liquidation_exhaustion',
      direction: 'long',
      activation: 'Reclaim the exhaustion candle midpoint.',
      entry: candle.close,
      invalidation: candle.low,
      targets: [
        decimal.add(candle.close, decimal.mul(risk, '1.5')),
        decimal.add(candle.close, decimal.mul(risk, '2.5')),
      ],
      rationale: 'High-volatility downside rejection with buyer aggression.',
    };
  }
  if (anatomy.upperWick > 0.55 && features.aggression.imbalance < 0) {
    const risk = decimal.sub(candle.high, candle.close);
    return {
      setup: 'liquidation_exhaustion',
      direction: 'short',
      activation: 'Reject the exhaustion candle midpoint.',
      entry: candle.close,
      invalidation: candle.high,
      targets: [
        decimal.sub(candle.close, decimal.mul(risk, '1.5')),
        decimal.sub(candle.close, decimal.mul(risk, '2.5')),
      ],
      rationale: 'High-volatility upside rejection with seller aggression.',
    };
  }
  return null;
}

function confidence(
  features: FeatureSet,
  state: MarketState,
  candidate: Candidate,
): { score: number; band: 'very_low' | 'low' | 'moderate' | 'high' } {
  let score = 45 + (features.dataQuality.score - 50) * 0.4;
  score +=
    candidate.direction === 'long'
      ? state.structure.score * 0.2 + state.flow.score * 0.15
      : -state.structure.score * 0.2 - state.flow.score * 0.15;
  if (state.temperature.state === 'extreme') score -= 25;
  if (state.positioningState.includes('crowded')) score -= 10;
  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score,
    band: score < 25 ? 'very_low' : score < 45 ? 'low' : score < 70 ? 'moderate' : 'high',
  };
}

export function evaluatePosition(
  input: MarketInputs,
  features: FeatureSet,
  state: MarketState,
): PositionProposal {
  const now = input.now ?? Date.now();
  const candidates = [
    detectLiquiditySweep(input.candles),
    detectFailedBreakout(input.candles),
    detectBreakoutAcceptance(input.candles),
    trendPullback(input.candles, features),
    liquidationExhaustion(input.candles, features),
  ].filter((candidate): candidate is Candidate => candidate !== null);
  const candidate = candidates[0];
  const noTrade = (reason: string, candidateHint?: Candidate): PositionProposal => ({
    version: '0.1.0',
    createdAt: now,
    expiresAt: now + EngineThresholds.proposalTtlMs,
    direction: 'none',
    setup: 'no_trade',
    activation: 'No activation; wait for defensible structure.',
    entryZone: null,
    invalidation: null,
    targets: [],
    rewardRisk: null,
    leverage: 'avoid_leverage',
    riskClass: features.dataQuality.score < 50 ? 'extreme' : 'elevated',
    confidence: {
      score: Math.max(0, Math.min(100, Math.round(features.dataQuality.score * 0.6))),
      band:
        features.dataQuality.score < 40
          ? 'very_low'
          : features.dataQuality.score < 60
            ? 'low'
            : 'moderate',
      disclaimer: CONFIDENCE_DISCLAIMER,
    },
    evidence: [
      {
        category: 'structure',
        timeframe: 'multi',
        signal: state.structure.label,
        rawValue: state.structure.score,
        normalizedScore: state.structure.score,
        weight: 1,
        contribution: state.structure.score,
        supportsProposal: true,
        explanation: `${state.structure.explanation} Support: ${state.structure.supportingSignal}`,
      },
      {
        category: 'flow',
        timeframe: 'multi',
        signal: state.flow.label,
        rawValue: state.flow.score,
        normalizedScore: state.flow.score,
        weight: 0.8,
        contribution: state.flow.score * 0.8,
        supportsProposal: true,
        explanation: `${state.flow.explanation} Support: ${state.flow.supportingSignal}`,
      },
      ...(candidateHint
        ? [
            {
              category: 'setup',
              timeframe: 'current',
              signal: candidateHint.setup,
              rawValue: candidateHint.entry,
              normalizedScore: 40,
              weight: 0.5,
              contribution: 20,
              supportsProposal: true,
              explanation: `Candidate considered then rejected: ${candidateHint.rationale}`,
            },
          ]
        : []),
    ],
    contradictingEvidence: [
      {
        category: 'pressure',
        timeframe: 'multi',
        signal: state.pressure.label,
        rawValue: state.pressure.score,
        normalizedScore: state.pressure.score,
        weight: 1,
        contribution: -Math.abs(state.pressure.score),
        supportsProposal: false,
        explanation: `${state.pressure.explanation} Contradicts: ${state.pressure.contradictingSignal}`,
      },
      {
        category: 'temperature',
        timeframe: 'multi',
        signal: state.temperature.state,
        rawValue: state.temperature.score,
        normalizedScore: state.temperature.score,
        weight: 1,
        contribution: -Math.abs(state.temperature.score),
        supportsProposal: false,
        explanation: `${state.temperature.explanation} Risk multiplier ${state.temperature.riskMultiplier}.`,
      },
      {
        category: 'risk',
        timeframe: 'current',
        signal: 'abstention',
        rawValue: reason,
        normalizedScore: 0,
        weight: 1.2,
        contribution: -50,
        supportsProposal: false,
        explanation: reason,
      },
    ],
    alternativeScenario: 'Re-evaluate after new structure forms or risk conditions normalize.',
    abstentionReason: reason,
  });
  if (!candidate) return noTrade('No recognized setup with a structural invalidation.');
  const risk =
    candidate.direction === 'long'
      ? decimal.sub(candidate.entry, candidate.invalidation)
      : decimal.sub(candidate.invalidation, candidate.entry);
  const reward = candidate.targets[0]
    ? candidate.direction === 'long'
      ? decimal.sub(candidate.targets[0], candidate.entry)
      : decimal.sub(candidate.entry, candidate.targets[0])
    : '0';
  const rewardRisk =
    decimal.compare(risk, '0') > 0 ? decimal.toNumber(decimal.div(reward, risk)!) : null;
  const invalidationDistance = decimal.toNumber(decimal.div(risk, candidate.entry)!) * 100;
  const rejected =
    !candidate.invalidation ||
    rewardRisk === null ||
    rewardRisk < EngineThresholds.minRewardRisk ||
    invalidationDistance < 0.1 ||
    invalidationDistance > 10 ||
    state.temperature.state === 'extreme' ||
    features.dataQuality.score < 50 ||
    state.positioningState.includes('crowded');
  if (rejected) {
    const reasons = [
      rewardRisk !== null && rewardRisk < EngineThresholds.minRewardRisk
        ? 'reward/risk below minimum'
        : '',
      invalidationDistance < 0.1 || invalidationDistance > 10
        ? 'invalidation distance is not defensible'
        : '',
      state.temperature.state === 'extreme' ? 'temperature is extreme' : '',
      features.dataQuality.score < 50 ? 'data quality is poor' : '',
      state.positioningState.includes('crowded') ? 'funding/positioning is crowded' : '',
    ]
      .filter(Boolean)
      .join('; ');
    return noTrade(reasons || 'Risk controls rejected the setup.', candidate);
  }
  const model = confidence(features, state, candidate);
  const leverage =
    model.score >= 75 && state.temperature.state === 'normal'
      ? '3x'
      : model.score >= 60
        ? '2x'
        : '1x';
  const evidence = [
    {
      category: 'setup',
      timeframe: 'current',
      signal: candidate.setup,
      rawValue: candidate.entry,
      normalizedScore: model.score,
      weight: 1,
      contribution: model.score,
      supportsProposal: true,
      explanation: candidate.rationale,
    },
  ];
  const contradictingEvidence = [
    {
      category: 'risk',
      timeframe: 'current',
      signal: 'temperature',
      rawValue: state.temperature.state,
      normalizedScore: state.temperature.score,
      weight: 1,
      contribution: -Math.abs(state.temperature.score),
      supportsProposal: false,
      explanation: `Temperature is ${state.temperature.state}.`,
    },
  ];
  return {
    version: '0.1.0',
    createdAt: now,
    expiresAt: now + EngineThresholds.proposalTtlMs,
    direction: candidate.direction,
    setup: candidate.setup,
    activation: candidate.activation,
    entryZone: { low: candidate.entry, high: candidate.entry },
    invalidation: candidate.invalidation,
    targets: candidate.targets.slice(0, 3),
    rewardRisk,
    leverage,
    riskClass: model.score >= 70 ? 'moderate' : 'elevated',
    confidence: { ...model, disclaimer: CONFIDENCE_DISCLAIMER },
    evidence,
    contradictingEvidence,
    alternativeScenario:
      candidate.direction === 'long'
        ? 'Failure below invalidation favors downside continuation.'
        : 'Failure above invalidation favors upside continuation.',
    abstentionReason: null,
  };
}
