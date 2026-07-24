import { z } from 'zod';
import type { EventEnvelope } from './event-bus.js';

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

export const FlowDivergenceInterpretationSchema = z.enum([
  'spot_led',
  'futures_led',
  'confirmed',
  'divergent',
  'short_covering',
  'long_liquidation',
  'balanced',
]);
export type FlowDivergenceInterpretation = z.infer<typeof FlowDivergenceInterpretationSchema>;

export const TradeLifecycleStateSchema = z.enum([
  'draft',
  'watching',
  'activation_met',
  'entered',
  'strengthening',
  'stable',
  'weakening',
  'at_risk',
  'partially_realized',
  'invalidated',
  'closed',
  'expired',
]);
export type TradeLifecycleState = z.infer<typeof TradeLifecycleStateSchema>;

export const TradeVerdictSchema = z.enum([
  'strong',
  'acceptable',
  'conditional',
  'weak',
  'invalid',
  'insufficient_data',
]);
export type TradeVerdict = z.infer<typeof TradeVerdictSchema>;

export const RecommendedActionSchema = z.enum([
  'watch',
  'wait_for_confirmation',
  'improve_entry',
  'reduce_leverage',
  'adjust_stop',
  'adjust_target',
  'avoid',
  'manage_active_position',
]);
export type RecommendedAction = z.infer<typeof RecommendedActionSchema>;

export const NotificationTypeSchema = z.enum([
  'trade_entry_approaching',
  'trade_entry_reached',
  'trade_activation_confirmed',
  'trade_strengthened',
  'trade_weakened',
  'trade_at_risk',
  'trade_invalidated',
  'trade_expired',
  'target_reached',
  'stop_approaching',
  'liquidation_risk',
  'leverage_warning',
  'data_quality_warning',
  'market_instability',
]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

export const NotificationSeveritySchema = z.enum(['info', 'warning', 'critical']);
export type NotificationSeverity = z.infer<typeof NotificationSeveritySchema>;

export const TradeIntentStatusSchema = z.enum(['idea', 'planned', 'entered']);
export type TradeIntentStatus = z.infer<typeof TradeIntentStatusSchema>;

export const TradeMarketTypeSchema = z.enum(['spot', 'perpetual']);
export type TradeMarketType = z.infer<typeof TradeMarketTypeSchema>;

export const TradeDirectionSchema = z.enum(['long', 'short']);
export type TradeDirection = z.infer<typeof TradeDirectionSchema>;

export const TradeEntryTypeSchema = z.enum(['market', 'limit', 'zone']);
export type TradeEntryType = z.infer<typeof TradeEntryTypeSchema>;

export const TradeTimeframeSchema = z.enum(['scalp', 'intraday', 'swing']);
export type TradeTimeframe = z.infer<typeof TradeTimeframeSchema>;

export const MarginModeSchema = z.enum(['isolated', 'cross']);
export type MarginMode = z.infer<typeof MarginModeSchema>;

export const TradeActivationStateSchema = z.enum([
  'premature',
  'watching',
  'active',
  'late',
  'chasing',
  'invalid',
]);
export type TradeActivationState = z.infer<typeof TradeActivationStateSchema>;

export const OrderBookQualitySchema = z.enum([
  'excellent',
  'good',
  'degraded',
  'stale',
  'empty',
]);
export type OrderBookQuality = z.infer<typeof OrderBookQualitySchema>;

export const SignalCategorySchema = z.enum([
  'structure',
  'flow',
  'pressure',
  'temperature',
  'liquidations',
  'cross_exchange',
  'options',
  'onchain',
  'macro',
]);
export type SignalCategory = z.infer<typeof SignalCategorySchema>;

export const SignalNormalizationSchema = z.enum([
  'z_score',
  'percentile',
  'bounded',
  'categorical',
]);
export type SignalNormalization = z.infer<typeof SignalNormalizationSchema>;

export const MarketEventTypeSchema = z.enum([
  'SpotTradeReceived',
  'FuturesTradeReceived',
  'LiquidationReceived',
  'SpotOrderBookUpdated',
  'FuturesOrderBookUpdated',
  'CandleClosed',
  'OpenInterestUpdated',
  'FundingUpdated',
  'MarkPriceUpdated',
  'DataQualityChanged',
]);
export type MarketEventType = z.infer<typeof MarketEventTypeSchema>;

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

export const ENGINE_VERSION = '0.2.0';
export const FEATURE_VERSION = '0.2.0';
export const SCHEMA_VERSION = '2';

export const EventEnvelopeSchema = z.object({
  id: z.string(),
  type: z.string(),
  exchange: z.literal('binance'),
  symbol: z.literal('BTCUSDT'),
  marketType: MarketTypeSchema,
  exchangeTimestamp: z.string(),
  receivedTimestamp: z.string(),
  processedTimestamp: z.string(),
  connectionId: z.string(),
  schemaVersion: z.string(),
  payload: z.unknown(),
});

export const PriceLevelSchema = z.object({
  price: z.string(),
  quantity: z.string(),
});
export type PriceLevel = z.infer<typeof PriceLevelSchema>;

export const TradeReceivedPayloadSchema = z.object({
  aggregateTradeId: z.number().int(),
  price: z.string(),
  quantity: z.string(),
  notional: z.string(),
  buyerMaker: z.boolean(),
  aggressorSide: AggressorSideSchema,
});
export type TradeReceivedPayload = z.infer<typeof TradeReceivedPayloadSchema>;

export const LiquidationReceivedPayloadSchema = z.object({
  side: AggressorSideSchema,
  price: z.string(),
  quantity: z.string(),
  notional: z.string(),
});
export type LiquidationReceivedPayload = z.infer<typeof LiquidationReceivedPayloadSchema>;

export const OrderBookUpdatedPayloadSchema = z.object({
  bestBid: PriceLevelSchema.nullable(),
  bestAsk: PriceLevelSchema.nullable(),
  spreadBps: z.number().nullable(),
  imbalance: z.number().nullable(),
  quality: OrderBookQualitySchema,
});
export type OrderBookUpdatedPayload = z.infer<typeof OrderBookUpdatedPayloadSchema>;

export const CandleClosedPayloadSchema = z.object({
  interval: CandleIntervalSchema,
  open: z.string(),
  high: z.string(),
  low: z.string(),
  close: z.string(),
  volume: z.string(),
});
export type CandleClosedPayload = z.infer<typeof CandleClosedPayloadSchema>;

export const OpenInterestUpdatedPayloadSchema = z.object({
  openInterest: z.string(),
  openInterestValue: z.string().optional(),
});
export type OpenInterestUpdatedPayload = z.infer<typeof OpenInterestUpdatedPayloadSchema>;

export const FundingUpdatedPayloadSchema = z.object({
  fundingRate: z.string(),
  markPrice: z.string().optional(),
  nextFundingTime: z.string().optional(),
});
export type FundingUpdatedPayload = z.infer<typeof FundingUpdatedPayloadSchema>;

export const MarkPriceUpdatedPayloadSchema = z.object({
  markPrice: z.string(),
  indexPrice: z.string().optional(),
  basisBps: z.number().nullable().optional(),
});
export type MarkPriceUpdatedPayload = z.infer<typeof MarkPriceUpdatedPayloadSchema>;

export const DataQualityChangedPayloadSchema = z.object({
  score: z.number(),
  state: DataQualityStateSchema,
  reasons: z.array(z.string()),
});
export type DataQualityChangedPayload = z.infer<typeof DataQualityChangedPayloadSchema>;

export type SpotTradeReceived = EventEnvelope<TradeReceivedPayload> & {
  type: 'SpotTradeReceived';
};
export type FuturesTradeReceived = EventEnvelope<TradeReceivedPayload> & {
  type: 'FuturesTradeReceived';
};
export type LiquidationReceived = EventEnvelope<LiquidationReceivedPayload> & {
  type: 'LiquidationReceived';
};
export type SpotOrderBookUpdated = EventEnvelope<OrderBookUpdatedPayload> & {
  type: 'SpotOrderBookUpdated';
};
export type FuturesOrderBookUpdated = EventEnvelope<OrderBookUpdatedPayload> & {
  type: 'FuturesOrderBookUpdated';
};
export type CandleClosed = EventEnvelope<CandleClosedPayload> & {
  type: 'CandleClosed';
};
export type OpenInterestUpdated = EventEnvelope<OpenInterestUpdatedPayload> & {
  type: 'OpenInterestUpdated';
};
export type FundingUpdated = EventEnvelope<FundingUpdatedPayload> & {
  type: 'FundingUpdated';
};
export type MarkPriceUpdated = EventEnvelope<MarkPriceUpdatedPayload> & {
  type: 'MarkPriceUpdated';
};
export type DataQualityChanged = EventEnvelope<DataQualityChangedPayload> & {
  type: 'DataQualityChanged';
};

export type MarketEvent =
  | SpotTradeReceived
  | FuturesTradeReceived
  | LiquidationReceived
  | SpotOrderBookUpdated
  | FuturesOrderBookUpdated
  | CandleClosed
  | OpenInterestUpdated
  | FundingUpdated
  | MarkPriceUpdated
  | DataQualityChanged;

export const MarketSnapshotReferenceSchema = z.object({
  id: z.string(),
  evaluatedAt: z.string(),
  spotTradeDataAt: z.string().nullable(),
  futuresTradeDataAt: z.string().nullable(),
  spotBookDataAt: z.string().nullable(),
  futuresBookDataAt: z.string().nullable(),
  candleDataAt: z.string().nullable(),
  openInterestDataAt: z.string().nullable(),
  fundingDataAt: z.string().nullable(),
  markPriceDataAt: z.string().nullable(),
  dataQualityScore: z.number(),
  dataQualityState: z.string(),
  engineVersion: z.string(),
  featureVersion: z.string(),
});
export type MarketSnapshotReference = z.infer<typeof MarketSnapshotReferenceSchema>;

export const TradeIntentSchema = z.object({
  id: z.string(),
  userId: z.string(),
  instrument: z.literal('BTCUSDT'),
  marketType: TradeMarketTypeSchema,
  direction: TradeDirectionSchema,
  status: TradeIntentStatusSchema,
  entryType: TradeEntryTypeSchema,
  entryPrice: z.string().optional(),
  entryMin: z.string().optional(),
  entryMax: z.string().optional(),
  stopPrice: z.string(),
  targets: z.array(z.string()).min(1).max(3),
  timeframe: TradeTimeframeSchema,
  leverage: z.number().min(1).max(125).optional(),
  positionNotional: z.string().optional(),
  collateral: z.string().optional(),
  liquidationPrice: z.string().optional(),
  marginMode: MarginModeSchema.optional(),
  actualEntryPrice: z.string().optional(),
  openedAt: z.string().optional(),
  thesis: z.string().optional(),
  expiresAt: z.string().optional(),
  lifecycleState: TradeLifecycleStateSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TradeIntent = z.infer<typeof TradeIntentSchema>;

export const TargetEvaluationSchema = z.object({
  targetIndex: z.number().int().nonnegative(),
  price: z.string(),
  score: z.number(),
  rewardRisk: z.number().nullable(),
  label: z.string(),
  explanation: z.string(),
});
export type TargetEvaluation = z.infer<typeof TargetEvaluationSchema>;

export const TradeEvaluationSchema = z.object({
  id: z.string(),
  tradeIntentId: z.string(),
  marketSnapshotId: z.string(),
  evaluatedAt: z.string(),
  engineVersion: z.string(),
  verdict: TradeVerdictSchema,
  overallScore: z.number(),
  structuralScore: z.number(),
  entryScore: z.number(),
  stopScore: z.number(),
  targetScore: z.number(),
  flowScore: z.number(),
  positioningScore: z.number(),
  timingScore: z.number(),
  riskScore: z.number(),
  activationState: TradeActivationStateSchema,
  expectedRewardRisk: z.number().nullable(),
  invalidationDistanceAtr: z.number().nullable(),
  liquidationDistanceAtr: z.number().nullable(),
  recommendedAction: RecommendedActionSchema,
  summary: z.string(),
  targetEvaluations: z.array(TargetEvaluationSchema).optional(),
  lifecycleState: TradeLifecycleStateSchema.optional(),
});
export type TradeEvaluation = z.infer<typeof TradeEvaluationSchema>;

export const TradeNotificationSchema = z.object({
  id: z.string(),
  userId: z.string(),
  tradeIntentId: z.string(),
  tradeEvaluationId: z.string().optional(),
  type: NotificationTypeSchema,
  severity: NotificationSeveritySchema,
  title: z.string(),
  message: z.string(),
  previousState: z.string().optional(),
  currentState: z.string().optional(),
  evidenceSummary: z.array(z.string()),
  deduplicationKey: z.string(),
  createdAt: z.string(),
  expiresAt: z.string().optional(),
  acknowledgedAt: z.string().optional(),
});
export type TradeNotification = z.infer<typeof TradeNotificationSchema>;

export const SignalDefinitionSchema = z.object({
  id: z.string(),
  version: z.string(),
  category: SignalCategorySchema,
  source: z.string(),
  requiredInputs: z.array(z.string()),
  supportedHorizons: z.array(z.string()),
  updateFrequency: z.string(),
  maximumAgeMs: z.number().int().nonnegative(),
  minimumHistory: z.number().int().nonnegative(),
  normalization: SignalNormalizationSchema,
});
export type SignalDefinition = z.infer<typeof SignalDefinitionSchema>;

export const TickerSnapshotSchema = z.object({
  symbol: z.literal('BTCUSDT'),
  spotPrice: z.string().nullable(),
  futuresPrice: z.string().nullable(),
  markPrice: z.string().nullable(),
  basisBps: z.number().nullable(),
  fundingRate: z.string().nullable(),
  openInterest: z.string().nullable(),
  updatedAt: z.string(),
});
export type TickerSnapshot = z.infer<typeof TickerSnapshotSchema>;

export const MarketStateEvaluationSnapshotSchema = z.object({
  id: z.string(),
  evaluatedAt: z.string(),
  engineVersion: z.string(),
  structuralRegime: StructuralRegimeSchema,
  tacticalCondition: TacticalConditionSchema,
  positioningState: PressureStateSchema,
  flowState: FlowStateSchema,
  volatilityState: TemperatureStateSchema,
  tradeability: TradeabilitySchema,
  confidenceScore: z.number(),
  confidenceBand: ConfidenceBandSchema,
  dataQualityScore: z.number(),
  summary: z.string().optional(),
  flowDivergence: FlowDivergenceInterpretationSchema.optional(),
});
export type MarketStateEvaluationSnapshot = z.infer<typeof MarketStateEvaluationSnapshotSchema>;

export const MarketStateChangeSchema = z.object({
  evaluatedAt: z.string(),
  previous: z.record(z.unknown()).nullable(),
  current: z.record(z.unknown()),
  changedFields: z.array(z.string()),
  summary: z.string(),
});
export type MarketStateChange = z.infer<typeof MarketStateChangeSchema>;

export const PositionProposalSnapshotSchema = z.object({
  id: z.string(),
  direction: ProposalDirectionSchema,
  status: ProposalStatusSchema,
  setupType: SetupTypeSchema,
  entryMin: z.union([z.string(), z.number()]).nullable().optional(),
  entryMax: z.union([z.string(), z.number()]).nullable().optional(),
  invalidationPrice: z.union([z.string(), z.number()]).nullable().optional(),
  target1: z.union([z.string(), z.number()]).nullable().optional(),
  target2: z.union([z.string(), z.number()]).nullable().optional(),
  target3: z.union([z.string(), z.number()]).nullable().optional(),
  expectedRewardRisk: z.number().nullable().optional(),
  maximumSuggestedLeverage: LeverageGuidanceSchema.optional(),
  riskClassification: RiskClassificationSchema.optional(),
  confidenceScore: z.number().optional(),
  confidenceBand: ConfidenceBandSchema.optional(),
  abstentionReason: z.string().nullable().optional(),
  createdAt: z.string().optional(),
  expiresAt: z.string().optional(),
});
export type PositionProposalSnapshot = z.infer<typeof PositionProposalSnapshotSchema>;

export const CollectorHealthSnapshotSchema = z.object({
  connector: z.string(),
  stream: z.string(),
  status: z.string(),
  lastEventAt: z.string().nullable(),
  lastSuccessfulWriteAt: z.string().nullable().optional(),
  reconnectCount: z.number().int().nonnegative().optional(),
  duplicateCount: z.number().int().nonnegative().optional(),
  lateEventCount: z.number().int().nonnegative().optional(),
  gapCount: z.number().int().nonnegative().optional(),
  clockDriftMs: z.number().int().nullable().optional(),
  errorMessage: z.string().nullable().optional(),
  updatedAt: z.string(),
});
export type CollectorHealthSnapshot = z.infer<typeof CollectorHealthSnapshotSchema>;

export const DataQualitySnapshotSchema = z.object({
  score: z.number(),
  state: DataQualityStateSchema,
  reasons: z.array(z.string()),
  updatedAt: z.string().optional(),
});
export type DataQualitySnapshot = z.infer<typeof DataQualitySnapshotSchema>;

export const HeartbeatPayloadSchema = z.object({
  serverTime: z.string(),
});
export type HeartbeatPayload = z.infer<typeof HeartbeatPayloadSchema>;

export const RealtimeSnapshotPayloadSchema = z.object({
  ticker: TickerSnapshotSchema.nullable().optional(),
  marketState: MarketStateEvaluationSnapshotSchema.nullable().optional(),
  proposal: PositionProposalSnapshotSchema.nullable().optional(),
  dataQuality: DataQualitySnapshotSchema.nullable().optional(),
  collectorHealth: z.array(CollectorHealthSnapshotSchema).optional(),
});
export type RealtimeSnapshotPayload = z.infer<typeof RealtimeSnapshotPayloadSchema>;

export type RealtimeMessage =
  | {
      type: 'ticker.updated';
      id: string;
      timestamp: string;
      payload: TickerSnapshot;
    }
  | {
      type: 'market_state.updated';
      id: string;
      timestamp: string;
      payload: MarketStateEvaluationSnapshot;
    }
  | {
      type: 'market_state.changed';
      id: string;
      timestamp: string;
      payload: MarketStateChange;
    }
  | {
      type: 'proposal.updated';
      id: string;
      timestamp: string;
      payload: PositionProposalSnapshot;
    }
  | {
      type: 'trade_evaluation.updated';
      id: string;
      timestamp: string;
      payload: TradeEvaluation;
    }
  | {
      type: 'trade_alert.created';
      id: string;
      timestamp: string;
      payload: TradeNotification;
    }
  | {
      type: 'collector_health.updated';
      id: string;
      timestamp: string;
      payload: CollectorHealthSnapshot;
    }
  | {
      type: 'data_quality.updated';
      id: string;
      timestamp: string;
      payload: DataQualitySnapshot;
    }
  | {
      type: 'heartbeat';
      id: string;
      timestamp: string;
      payload: HeartbeatPayload;
    }
  | {
      type: 'snapshot';
      id: string;
      timestamp: string;
      payload: RealtimeSnapshotPayload;
    };

export * from './event-bus.js';
