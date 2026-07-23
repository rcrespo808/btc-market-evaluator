import { EngineThresholds } from '@bme/config';
import type { DimensionScore } from '@bme/shared-types';
import type { FeatureSet, MarketState } from './types.js';

const clamp = (value: number) => Math.max(-100, Math.min(100, Math.round(value)));
const direction = (score: number): DimensionScore['direction'] =>
  score > 10 ? 'bullish' : score < -10 ? 'bearish' : 'neutral';

function dimension(
  score: number,
  label: string,
  explanation: string,
  supportingSignal: string,
  contradictingSignal: string,
): DimensionScore {
  return {
    score: clamp(score),
    label,
    direction: direction(score),
    explanation,
    supportingSignal,
    contradictingSignal,
  };
}

export function computeMarketState(features: FeatureSet): MarketState {
  const structureScore =
    features.structure === 'HH_HL'
      ? 70
      : features.structure === 'LH_LL'
        ? -70
        : features.structure === 'mixed'
          ? 0
          : -20;
  const flowScore = clamp(features.aggression.imbalance * 100);
  const pressureScore = clamp(
    (features.fundingPercentile === null ? 0 : (50 - features.fundingPercentile) * 1.2) +
      (features.oiChangePercent ?? 0) * 3 +
      (features.basisBps ?? 0) / 5,
  );
  const temperatureScore = clamp(
    (features.realizedVolatility ?? 0) * 2 +
      Math.abs(features.basisBps ?? 0) / 2 +
      (features.dataQuality.score < 70 ? 20 : 0) -
      35,
  );
  const temperatureState =
    temperatureScore <= -50
      ? 'cold'
      : temperatureScore <= -20
        ? 'quiet'
        : temperatureScore < 25
          ? 'normal'
          : temperatureScore < 50
            ? 'warm'
            : temperatureScore < 75
              ? 'hot'
              : 'extreme';
  const structuralRegime =
    features.dataQuality.state === 'unusable'
      ? 'insufficient_data'
      : features.structure === 'HH_HL'
        ? 'bull_trend'
        : features.structure === 'LH_LL'
          ? 'bear_trend'
          : features.structure === 'mixed'
            ? 'range'
            : 'transition';
  const tacticalCondition =
    temperatureState === 'extreme'
      ? 'volatility_expansion'
      : features.structure === 'mixed'
        ? 'mean_reversion'
        : Math.abs(flowScore) < 10
          ? 'compression'
          : 'trend_continuation';
  const positioningState =
    pressureScore > 55
      ? 'long_crowded'
      : pressureScore < -55
        ? 'short_crowded'
        : Math.abs(features.oiChangePercent ?? 0) > 5
          ? 'leverage_building'
          : 'balanced';
  const flowState =
    flowScore > 20 ? 'buyers_in_control' : flowScore < -20 ? 'sellers_in_control' : 'balanced';
  const liquidityState =
    features.dataQuality.score < 50
      ? 'unknown'
      : temperatureState === 'extreme'
        ? 'thin'
        : 'normal';
  const tradeability =
    features.dataQuality.score < 50
      ? 'insufficient_data'
      : temperatureState === 'extreme'
        ? 'unstable'
        : structuralRegime === 'bull_trend' && flowScore > 0
          ? 'favorable_long'
          : structuralRegime === 'bear_trend' && flowScore < 0
            ? 'favorable_short'
            : structuralRegime === 'bull_trend'
              ? 'conditional_long'
              : structuralRegime === 'bear_trend'
                ? 'conditional_short'
                : 'no_trade';
  return {
    structure: dimension(
      structureScore,
      structuralRegime,
      `Swing structure is ${features.structure}.`,
      features.structure,
      'Mixed or incomplete swing sequence.',
    ),
    flow: dimension(
      flowScore,
      flowState,
      `Aggressor imbalance is ${(features.aggression.imbalance * 100).toFixed(1)}%.`,
      `${features.aggression.delta} volume delta`,
      'Opposite-side aggression can reverse flow.',
    ),
    pressure: dimension(
      pressureScore,
      positioningState,
      'Funding, basis, and open-interest changes describe derivative positioning.',
      `Funding percentile: ${features.fundingPercentile ?? 'n/a'}`,
      'Positioning data may be incomplete.',
    ),
    temperature: {
      ...dimension(
        temperatureScore,
        temperatureState,
        'Temperature combines volatility, basis dislocation, and data health.',
        `Realized volatility: ${features.realizedVolatility?.toFixed(2) ?? 'n/a'}`,
        'Low volatility can mask pending expansion.',
      ),
      state: temperatureState,
      riskMultiplier: EngineThresholds.temperatureRiskMultipliers[temperatureState],
    },
    structuralRegime,
    tacticalCondition,
    positioningState,
    flowState,
    volatilityState: temperatureState,
    liquidityState,
    tradeability,
  };
}
