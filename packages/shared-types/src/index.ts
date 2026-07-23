import { z } from 'zod';

export const MarketTypeSchema = z.enum(['spot', 'futures']);
export type MarketType = z.infer<typeof MarketTypeSchema>;

export const CandleIntervalSchema = z.enum(['1m', '5m', '15m', '1h', '4h', '1d']);
export type CandleInterval = z.infer<typeof CandleIntervalSchema>;

export const StructuralRegimeSchema = z.enum([
  'bull_trend',
  'bear_trend',
  'range',
  'transition',
  'dislocation',
  'insufficient_data',
]);
export type StructuralRegime = z.infer<typeof StructuralRegimeSchema>;

export const TacticalConditionSchema = z.enum([
  'trend_continuation',
  'pullback',
  'breakout_attempt',
  'breakout_acceptance',
  'failed_breakout',
  'mean_reversion',
  'liquidity_sweep',
  'liquidation_cascade',
  'compression',
  'volatility_expansion',
  'exhaustion',
  'indeterminate',
]);
export type TacticalCondition = z.infer<typeof TacticalConditionSchema>;

export const TradeabilitySchema = z.enum([
  'favorable_long',
  'favorable_short',
  'conditional_long',
  'conditional_short',
  'no_trade',
  'unstable',
  'insufficient_data',
]);
export type Tradeability = z.infer<typeof TradeabilitySchema>;

export const FlowStateSchema = z.enum([
  'buyers_in_control',
  'sellers_in_control',
  'absorbed_buying',
  'absorbed_selling',
  'balanced',
  'flow_divergence',
]);
export type FlowState = z.infer<typeof FlowStateSchema>;

export const PressureStateSchema = z.enum([
  'underleveraged',
  'balanced',
  'long_crowded',
  'short_crowded',
  'leverage_building',
  'deleveraging',
  'unstable',
]);
export type PressureState = z.infer<typeof PressureStateSchema>;

export const TemperatureStateSchema = z.enum([
  'cold',
  'quiet',
  'normal',
  'warm',
  'hot',
  'extreme',
]);
export type TemperatureState = z.infer<typeof TemperatureStateSchema>;

export const ProposalDirectionSchema = z.enum(['long', 'short', 'none']);
export type ProposalDirection = z.infer<typeof ProposalDirectionSchema>;

export const ProposalStatusSchema = z.enum([
  'watching',
  'conditional',
  'active',
  'expired',
  'invalidated',
  'resolved',
  'no_trade',
]);
export type ProposalStatus = z.infer<typeof ProposalStatusSchema>;

export const SetupTypeSchema = z.enum([
  'trend_pullback',
  'breakout_acceptance',
  'failed_breakout',
  'liquidity_sweep',
  'liquidation_exhaustion',
  'no_trade',
]);
export type SetupType = z.infer<typeof SetupTypeSchema>;

export const ConfidenceBandSchema = z.enum(['very_low', 'low', 'moderate', 'high']);
export type ConfidenceBand = z.infer<typeof ConfidenceBandSchema>;

export const DataQualityStateSchema = z.enum([
  'excellent',
  'good',
  'degraded',
  'poor',
  'unusable',
]);
export type DataQualityState = z.infer<typeof DataQualityStateSchema>;

export const LeverageGuidanceSchema = z.enum(['avoid_leverage', '1x', '2x', '3x', '5x']);
export type LeverageGuidance = z.infer<typeof LeverageGuidanceSchema>;

export const RiskClassificationSchema = z.enum([
  'low',
  'moderate',
  'elevated',
  'high',
  'extreme',
]);
export type RiskClassification = z.infer<typeof RiskClassificationSchema>;

export const OutcomeSchema = z.enum([
  'not_activated',
  'active',
  'target1',
  'target2',
  'target3',
  'invalidated',
  'expired',
  'ambiguous',
  'data_failure',
]);
export type Outcome = z.infer<typeof OutcomeSchema>;

export const AggressorSideSchema = z.enum(['buy', 'sell']);
export type AggressorSide = z.infer<typeof AggressorSideSchema>;

export const NormalizedEventEnvelopeSchema = z.object({
  exchange: z.literal('binance'),
  symbol: z.string(),
  marketType: MarketTypeSchema,
  eventType: z.string(),
  exchangeTimestamp: z.number().int(),
  receivedTimestamp: z.number().int(),
  processedTimestamp: z.number().int(),
  sequenceId: z.string().nullable(),
  connectionId: z.string(),
  schemaVersion: z.string(),
  payload: z.unknown(),
});
export type NormalizedEventEnvelope = z.infer<typeof NormalizedEventEnvelopeSchema>;

export const DimensionScoreSchema = z.object({
  score: z.number().min(-100).max(100),
  label: z.string(),
  direction: z.enum(['bullish', 'bearish', 'neutral']),
  explanation: z.string(),
  supportingSignal: z.string(),
  contradictingSignal: z.string(),
});
export type DimensionScore = z.infer<typeof DimensionScoreSchema>;

export const EvidenceItemSchema = z.object({
  category: z.string(),
  timeframe: z.string(),
  signal: z.string(),
  rawValue: z.union([z.string(), z.number(), z.null()]),
  normalizedScore: z.number(),
  weight: z.number(),
  contribution: z.number(),
  supportsProposal: z.boolean(),
  explanation: z.string(),
  metadata: z.record(z.unknown()).optional(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const CONFIDENCE_DISCLAIMER =
  'Confidence reflects evidence coherence, not guaranteed probability.';

export const ENGINE_VERSION = '0.1.0';
export const FEATURE_VERSION = '0.1.0';
export const SCHEMA_VERSION = '1';
