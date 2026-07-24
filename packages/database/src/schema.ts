import { sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  bigint,
} from 'drizzle-orm/pg-core';

export const instruments = pgTable(
  'instruments',
  {
    id: serial('id').primaryKey(),
    exchange: text('exchange').notNull().default('binance'),
    symbol: text('symbol').notNull(),
    baseAsset: text('base_asset').notNull(),
    quoteAsset: text('quote_asset').notNull(),
    marketType: text('market_type').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    pricePrecision: integer('price_precision').notNull().default(2),
    quantityPrecision: integer('quantity_precision').notNull().default(5),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('instruments_exchange_symbol_market_uq').on(t.exchange, t.symbol, t.marketType),
  ],
);

export const candles = pgTable(
  'candles',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    interval: text('interval').notNull(),
    openTime: timestamp('open_time', { withTimezone: true }).notNull(),
    closeTime: timestamp('close_time', { withTimezone: true }).notNull(),
    open: numeric('open', { precision: 36, scale: 18 }).notNull(),
    high: numeric('high', { precision: 36, scale: 18 }).notNull(),
    low: numeric('low', { precision: 36, scale: 18 }).notNull(),
    close: numeric('close', { precision: 36, scale: 18 }).notNull(),
    baseVolume: numeric('base_volume', { precision: 36, scale: 18 }).notNull(),
    quoteVolume: numeric('quote_volume', { precision: 36, scale: 18 }).notNull(),
    tradeCount: integer('trade_count').notNull().default(0),
    takerBuyBaseVolume: numeric('taker_buy_base_volume', { precision: 36, scale: 18 }),
    takerBuyQuoteVolume: numeric('taker_buy_quote_volume', { precision: 36, scale: 18 }),
    isClosed: boolean('is_closed').notNull().default(false),
    sourceVersion: text('source_version').notNull().default('1'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('candles_instrument_interval_open_uq').on(t.instrumentId, t.interval, t.openTime),
    index('candles_open_time_idx').on(t.openTime),
    index('candles_instrument_interval_time_idx').on(t.instrumentId, t.interval, t.openTime),
  ],
);

export const rawTrades = pgTable(
  'raw_trades',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    aggregateTradeId: bigint('aggregate_trade_id', { mode: 'bigint' }).notNull(),
    tradeTime: timestamp('trade_time', { withTimezone: true }).notNull(),
    price: numeric('price', { precision: 36, scale: 18 }).notNull(),
    quantity: numeric('quantity', { precision: 36, scale: 18 }).notNull(),
    notional: numeric('notional', { precision: 36, scale: 18 }).notNull(),
    buyerMaker: boolean('buyer_maker').notNull(),
    aggressorSide: text('aggressor_side').notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    connectionId: text('connection_id').notNull(),
    schemaVersion: text('schema_version').notNull().default('1'),
  },
  (t) => [
    uniqueIndex('raw_trades_instrument_agg_uq').on(t.instrumentId, t.aggregateTradeId),
    index('raw_trades_trade_time_idx').on(t.tradeTime),
  ],
);

export const tradeFlowBuckets = pgTable(
  'trade_flow_buckets',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    interval: text('interval').notNull(),
    bucketTime: timestamp('bucket_time', { withTimezone: true }).notNull(),
    openPrice: numeric('open_price', { precision: 36, scale: 18 }),
    closePrice: numeric('close_price', { precision: 36, scale: 18 }),
    buyVolume: numeric('buy_volume', { precision: 36, scale: 18 }).notNull().default('0'),
    sellVolume: numeric('sell_volume', { precision: 36, scale: 18 }).notNull().default('0'),
    delta: numeric('delta', { precision: 36, scale: 18 }).notNull().default('0'),
    cumulativeDelta: numeric('cumulative_delta', { precision: 36, scale: 18 }).notNull().default('0'),
    buyTradeCount: integer('buy_trade_count').notNull().default(0),
    sellTradeCount: integer('sell_trade_count').notNull().default(0),
    meanTradeNotional: numeric('mean_trade_notional', { precision: 36, scale: 18 }),
    maxTradeNotional: numeric('max_trade_notional', { precision: 36, scale: 18 }),
    largeBuyNotional: numeric('large_buy_notional', { precision: 36, scale: 18 }).default('0'),
    largeSellNotional: numeric('large_sell_notional', { precision: 36, scale: 18 }).default('0'),
    buyNotional: numeric('buy_notional', { precision: 36, scale: 18 }).default('0'),
    sellNotional: numeric('sell_notional', { precision: 36, scale: 18 }).default('0'),
    tradeFrequency: numeric('trade_frequency', { precision: 36, scale: 18 }),
    tradeFrequencyAcceleration: numeric('trade_frequency_acceleration', { precision: 36, scale: 18 }),
    priceChange: numeric('price_change', { precision: 36, scale: 18 }),
    priceImpactRatio: numeric('price_impact_ratio', { precision: 36, scale: 18 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('trade_flow_instrument_interval_bucket_uq').on(
      t.instrumentId,
      t.interval,
      t.bucketTime,
    ),
    index('trade_flow_bucket_time_idx').on(t.bucketTime),
  ],
);

export const fundingRates = pgTable(
  'funding_rates',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    fundingTime: timestamp('funding_time', { withTimezone: true }).notNull(),
    fundingRate: numeric('funding_rate', { precision: 36, scale: 18 }).notNull(),
    markPrice: numeric('mark_price', { precision: 36, scale: 18 }),
    nextFundingTime: timestamp('next_funding_time', { withTimezone: true }),
    fundingIntervalHours: integer('funding_interval_hours').default(8),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('funding_rates_instrument_time_uq').on(t.instrumentId, t.fundingTime),
    index('funding_rates_funding_time_idx').on(t.fundingTime),
  ],
);

export const openInterestSnapshots = pgTable(
  'open_interest_snapshots',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    openInterest: numeric('open_interest', { precision: 36, scale: 18 }).notNull(),
    openInterestNotional: numeric('open_interest_notional', { precision: 36, scale: 18 }),
    lastPrice: numeric('last_price', { precision: 36, scale: 18 }),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('oi_instrument_observed_uq').on(t.instrumentId, t.observedAt),
    index('oi_observed_at_idx').on(t.observedAt),
  ],
);

export const liquidationEvents = pgTable(
  'liquidation_events',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    eventTime: timestamp('event_time', { withTimezone: true }).notNull(),
    side: text('side').notNull(),
    price: numeric('price', { precision: 36, scale: 18 }).notNull(),
    quantity: numeric('quantity', { precision: 36, scale: 18 }).notNull(),
    notional: numeric('notional', { precision: 36, scale: 18 }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    connectionId: text('connection_id').notNull(),
  },
  (t) => [index('liquidation_events_event_time_idx').on(t.eventTime)],
);

export const derivativesSnapshots = pgTable(
  'derivatives_snapshots',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    lastPrice: numeric('last_price', { precision: 36, scale: 18 }),
    markPrice: numeric('mark_price', { precision: 36, scale: 18 }),
    indexPrice: numeric('index_price', { precision: 36, scale: 18 }),
    spotPrice: numeric('spot_price', { precision: 36, scale: 18 }),
    basis: numeric('basis', { precision: 36, scale: 18 }),
    basisBps: numeric('basis_bps', { precision: 36, scale: 18 }),
    openInterest: numeric('open_interest', { precision: 36, scale: 18 }),
    openInterestNotional: numeric('open_interest_notional', { precision: 36, scale: 18 }),
    fundingRate: numeric('funding_rate', { precision: 36, scale: 18 }),
    nextFundingAt: timestamp('next_funding_at', { withTimezone: true }),
    longLiquidationNotional1m: numeric('long_liquidation_notional_1m', {
      precision: 36,
      scale: 18,
    }),
    shortLiquidationNotional1m: numeric('short_liquidation_notional_1m', {
      precision: 36,
      scale: 18,
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('derivatives_instrument_observed_uq').on(t.instrumentId, t.observedAt),
    index('derivatives_observed_at_idx').on(t.observedAt),
  ],
);

export const orderBookFeatures = pgTable(
  'order_book_features',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    observedAt: timestamp('observed_at', { withTimezone: true }).notNull(),
    bestBid: numeric('best_bid', { precision: 36, scale: 18 }),
    bestAsk: numeric('best_ask', { precision: 36, scale: 18 }),
    spread: numeric('spread', { precision: 36, scale: 18 }),
    spreadBps: numeric('spread_bps', { precision: 36, scale: 18 }),
    bidDepth5Bps: numeric('bid_depth_5_bps', { precision: 36, scale: 18 }),
    askDepth5Bps: numeric('ask_depth_5_bps', { precision: 36, scale: 18 }),
    bidDepth10Bps: numeric('bid_depth_10_bps', { precision: 36, scale: 18 }),
    askDepth10Bps: numeric('ask_depth_10_bps', { precision: 36, scale: 18 }),
    bidDepth25Bps: numeric('bid_depth_25_bps', { precision: 36, scale: 18 }),
    askDepth25Bps: numeric('ask_depth_25_bps', { precision: 36, scale: 18 }),
    imbalance5Bps: numeric('imbalance_5_bps', { precision: 36, scale: 18 }),
    imbalance10Bps: numeric('imbalance_10_bps', { precision: 36, scale: 18 }),
    imbalance25Bps: numeric('imbalance_25_bps', { precision: 36, scale: 18 }),
    nearestLargeBid: numeric('nearest_large_bid', { precision: 36, scale: 18 }),
    nearestLargeAsk: numeric('nearest_large_ask', { precision: 36, scale: 18 }),
    bidWallPersistence: numeric('bid_wall_persistence', { precision: 36, scale: 18 }),
    askWallPersistence: numeric('ask_wall_persistence', { precision: 36, scale: 18 }),
    bookPressure: numeric('book_pressure', { precision: 36, scale: 18 }),
    snapshotQuality: numeric('snapshot_quality', { precision: 36, scale: 18 }),
    bookSlope: numeric('book_slope', { precision: 36, scale: 18 }),
    liquidityAdded: numeric('liquidity_added', { precision: 36, scale: 18 }),
    liquidityRemoved: numeric('liquidity_removed', { precision: 36, scale: 18 }),
    rapidWallCancellation: numeric('rapid_wall_cancellation', { precision: 36, scale: 18 }),
    bookDegradation: numeric('book_degradation', { precision: 36, scale: 18 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('ob_features_instrument_observed_uq').on(t.instrumentId, t.observedAt),
    index('ob_features_observed_at_idx').on(t.observedAt),
  ],
);

export const marketSnapshots = pgTable(
  'market_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    evaluatedAt: timestamp('evaluated_at', { withTimezone: true }).notNull(),
    spotTradeDataAt: timestamp('spot_trade_data_at', { withTimezone: true }),
    futuresTradeDataAt: timestamp('futures_trade_data_at', { withTimezone: true }),
    spotBookDataAt: timestamp('spot_book_data_at', { withTimezone: true }),
    futuresBookDataAt: timestamp('futures_book_data_at', { withTimezone: true }),
    candleDataAt: timestamp('candle_data_at', { withTimezone: true }),
    openInterestDataAt: timestamp('open_interest_data_at', { withTimezone: true }),
    fundingDataAt: timestamp('funding_data_at', { withTimezone: true }),
    markPriceDataAt: timestamp('mark_price_data_at', { withTimezone: true }),
    dataQualityScore: integer('data_quality_score'),
    dataQualityState: text('data_quality_state'),
    engineVersion: text('engine_version'),
    featureVersion: text('feature_version'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('market_snapshots_evaluated_at_idx').on(t.evaluatedAt),
    index('market_snapshots_created_at_idx').on(t.createdAt),
  ],
);

export const liquidationBuckets = pgTable(
  'liquidation_buckets',
  {
    id: serial('id').primaryKey(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    interval: text('interval').notNull(),
    bucketTime: timestamp('bucket_time', { withTimezone: true }).notNull(),
    longLiquidationNotional: numeric('long_liquidation_notional', {
      precision: 36,
      scale: 18,
    })
      .notNull()
      .default('0'),
    shortLiquidationNotional: numeric('short_liquidation_notional', {
      precision: 36,
      scale: 18,
    })
      .notNull()
      .default('0'),
    liquidationCount: integer('liquidation_count').notNull().default(0),
    liquidationVelocity: numeric('liquidation_velocity', { precision: 36, scale: 18 }),
    liquidationAcceleration: numeric('liquidation_acceleration', { precision: 36, scale: 18 }),
    rollingPercentile: numeric('rolling_percentile', { precision: 36, scale: 18 }),
    longShortImbalance: numeric('long_short_imbalance', { precision: 36, scale: 18 }),
    cascadeIntensity: numeric('cascade_intensity', { precision: 36, scale: 18 }),
    distanceFromPrice: numeric('distance_from_price', { precision: 36, scale: 18 }),
    priceRecovery: numeric('price_recovery', { precision: 36, scale: 18 }),
    oiReduction: numeric('oi_reduction', { precision: 36, scale: 18 }),
    exhaustionScore: numeric('exhaustion_score', { precision: 36, scale: 18 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('liquidation_buckets_instrument_interval_bucket_uq').on(
      t.instrumentId,
      t.interval,
      t.bucketTime,
    ),
    index('liquidation_buckets_bucket_time_idx').on(t.bucketTime),
  ],
);

export const marketLevels = pgTable('market_levels', {
  id: uuid('id').primaryKey().defaultRandom(),
  instrumentId: integer('instrument_id')
    .notNull()
    .references(() => instruments.id),
  timeframe: text('timeframe').notNull(),
  levelType: text('level_type').notNull(),
  price: numeric('price', { precision: 36, scale: 18 }).notNull(),
  strength: numeric('strength', { precision: 36, scale: 18 }),
  touchCount: integer('touch_count').notNull().default(0),
  firstObservedAt: timestamp('first_observed_at', { withTimezone: true }).notNull(),
  lastObservedAt: timestamp('last_observed_at', { withTimezone: true }).notNull(),
  invalidatedAt: timestamp('invalidated_at', { withTimezone: true }),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  engineVersion: text('engine_version').notNull(),
});

export const featureSnapshots = pgTable(
  'feature_snapshots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    evaluatedAt: timestamp('evaluated_at', { withTimezone: true }).notNull(),
    timeframe: text('timeframe').notNull(),
    close: numeric('close', { precision: 36, scale: 18 }),
    atr: numeric('atr', { precision: 36, scale: 18 }),
    atrPercentile: numeric('atr_percentile', { precision: 36, scale: 18 }),
    realizedVolatility: numeric('realized_volatility', { precision: 36, scale: 18 }),
    realizedVolatilityPercentile: numeric('realized_volatility_percentile', {
      precision: 36,
      scale: 18,
    }),
    rsi: numeric('rsi', { precision: 36, scale: 18 }),
    ema20: numeric('ema20', { precision: 36, scale: 18 }),
    ema50: numeric('ema50', { precision: 36, scale: 18 }),
    ema200: numeric('ema200', { precision: 36, scale: 18 }),
    vwap: numeric('vwap', { precision: 36, scale: 18 }),
    volumeZScore: numeric('volume_z_score', { precision: 36, scale: 18 }),
    delta: numeric('delta', { precision: 36, scale: 18 }),
    deltaZScore: numeric('delta_z_score', { precision: 36, scale: 18 }),
    cumulativeDelta: numeric('cumulative_delta', { precision: 36, scale: 18 }),
    openInterestChangePercent: numeric('open_interest_change_percent', {
      precision: 36,
      scale: 18,
    }),
    openInterestZScore: numeric('open_interest_z_score', { precision: 36, scale: 18 }),
    fundingPercentile: numeric('funding_percentile', { precision: 36, scale: 18 }),
    basisBps: numeric('basis_bps', { precision: 36, scale: 18 }),
    basisPercentile: numeric('basis_percentile', { precision: 36, scale: 18 }),
    rangePosition: numeric('range_position', { precision: 36, scale: 18 }),
    bodyToRangeRatio: numeric('body_to_range_ratio', { precision: 36, scale: 18 }),
    upperWickRatio: numeric('upper_wick_ratio', { precision: 36, scale: 18 }),
    lowerWickRatio: numeric('lower_wick_ratio', { precision: 36, scale: 18 }),
    structureState: text('structure_state'),
    experimentalFeatures: jsonb('experimental_features').$type<Record<string, unknown>>().default({}),
    featureVersion: text('feature_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('feature_snapshots_evaluated_at_idx').on(t.evaluatedAt),
    index('feature_snapshots_instrument_tf_idx').on(t.instrumentId, t.timeframe, t.evaluatedAt),
  ],
);

export const marketStateEvaluations = pgTable(
  'market_state_evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    instrumentId: integer('instrument_id')
      .notNull()
      .references(() => instruments.id),
    evaluatedAt: timestamp('evaluated_at', { withTimezone: true }).notNull(),
    engineVersion: text('engine_version').notNull(),
    structuralRegime: text('structural_regime').notNull(),
    tacticalCondition: text('tactical_condition').notNull(),
    positioningState: text('positioning_state').notNull(),
    flowState: text('flow_state').notNull(),
    volatilityState: text('volatility_state').notNull(),
    liquidityState: text('liquidity_state').notNull(),
    tradeability: text('tradeability').notNull(),
    structureScore: integer('structure_score').notNull(),
    flowScore: integer('flow_score').notNull(),
    pressureScore: integer('pressure_score').notNull(),
    temperatureScore: integer('temperature_score').notNull(),
    confidenceScore: integer('confidence_score').notNull(),
    confidenceBand: text('confidence_band').notNull(),
    dataQualityScore: integer('data_quality_score').notNull(),
    summary: text('summary').notNull(),
    dimensions: jsonb('dimensions').$type<Record<string, unknown>>().default({}),
    scenarios: jsonb('scenarios').$type<Record<string, unknown>>().default({}),
    triggerReason: text('trigger_reason'),
    marketSnapshotId: uuid('market_snapshot_id').references(() => marketSnapshots.id),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('mse_evaluated_at_idx').on(t.evaluatedAt),
    index('mse_instrument_evaluated_idx').on(t.instrumentId, t.evaluatedAt),
    index('mse_market_snapshot_idx').on(t.marketSnapshotId),
  ],
);

export const positionProposals = pgTable(
  'position_proposals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketStateEvaluationId: uuid('market_state_evaluation_id')
      .notNull()
      .references(() => marketStateEvaluations.id),
    direction: text('direction').notNull(),
    status: text('status').notNull(),
    setupType: text('setup_type').notNull(),
    entryType: text('entry_type'),
    activationCondition: text('activation_condition'),
    entryMin: numeric('entry_min', { precision: 36, scale: 18 }),
    entryMax: numeric('entry_max', { precision: 36, scale: 18 }),
    invalidationPrice: numeric('invalidation_price', { precision: 36, scale: 18 }),
    invalidationCondition: text('invalidation_condition'),
    target1: numeric('target1', { precision: 36, scale: 18 }),
    target2: numeric('target2', { precision: 36, scale: 18 }),
    target3: numeric('target3', { precision: 36, scale: 18 }),
    expectedRewardRisk: numeric('expected_reward_risk', { precision: 36, scale: 18 }),
    maximumSuggestedLeverage: text('maximum_suggested_leverage').notNull(),
    riskClassification: text('risk_classification').notNull(),
    confidenceScore: integer('confidence_score').notNull(),
    confidenceBand: text('confidence_band').notNull(),
    alternativeScenario: text('alternative_scenario'),
    abstentionReason: text('abstention_reason'),
    timeHorizon: text('time_horizon'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (t) => [index('proposals_created_at_idx').on(t.createdAt)],
);

export const evaluationEvidence = pgTable('evaluation_evidence', {
  id: uuid('id').primaryKey().defaultRandom(),
  proposalId: uuid('proposal_id').references(() => positionProposals.id),
  marketStateEvaluationId: uuid('market_state_evaluation_id')
    .notNull()
    .references(() => marketStateEvaluations.id),
  category: text('category').notNull(),
  timeframe: text('timeframe').notNull(),
  signal: text('signal').notNull(),
  rawValue: text('raw_value'),
  normalizedScore: numeric('normalized_score', { precision: 36, scale: 18 }),
  weight: numeric('weight', { precision: 36, scale: 18 }),
  contribution: numeric('contribution', { precision: 36, scale: 18 }),
  supportsProposal: boolean('supports_proposal').notNull(),
  explanation: text('explanation').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const evaluationOutcomes = pgTable('evaluation_outcomes', {
  id: uuid('id').primaryKey().defaultRandom(),
  proposalId: uuid('proposal_id')
    .notNull()
    .references(() => positionProposals.id),
  measuredAt: timestamp('measured_at', { withTimezone: true }).notNull(),
  entryTouched: boolean('entry_touched').notNull().default(false),
  entryTouchedAt: timestamp('entry_touched_at', { withTimezone: true }),
  invalidationTouched: boolean('invalidation_touched').notNull().default(false),
  invalidationTouchedAt: timestamp('invalidation_touched_at', { withTimezone: true }),
  target1Touched: boolean('target1_touched').notNull().default(false),
  target1TouchedAt: timestamp('target1_touched_at', { withTimezone: true }),
  target2Touched: boolean('target2_touched').notNull().default(false),
  target2TouchedAt: timestamp('target2_touched_at', { withTimezone: true }),
  target3Touched: boolean('target3_touched').notNull().default(false),
  target3TouchedAt: timestamp('target3_touched_at', { withTimezone: true }),
  maximumFavorableExcursion: numeric('maximum_favorable_excursion', { precision: 36, scale: 18 }),
  maximumAdverseExcursion: numeric('maximum_adverse_excursion', { precision: 36, scale: 18 }),
  outcome: text('outcome').notNull(),
  timeToResolutionSeconds: integer('time_to_resolution_seconds'),
  outcomeEngineVersion: text('outcome_engine_version').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const collectorHealth = pgTable(
  'collector_health',
  {
    id: serial('id').primaryKey(),
    connector: text('connector').notNull(),
    stream: text('stream').notNull(),
    status: text('status').notNull(),
    lastEventAt: timestamp('last_event_at', { withTimezone: true }),
    lastSuccessfulWriteAt: timestamp('last_successful_write_at', { withTimezone: true }),
    reconnectCount: integer('reconnect_count').notNull().default(0),
    duplicateCount: integer('duplicate_count').notNull().default(0),
    lateEventCount: integer('late_event_count').notNull().default(0),
    gapCount: integer('gap_count').notNull().default(0),
    clockDriftMs: integer('clock_drift_ms'),
    errorMessage: text('error_message'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('collector_health_connector_stream_uq').on(t.connector, t.stream)],
);

export const engineVersions = pgTable('engine_versions', {
  id: serial('id').primaryKey(),
  engineName: text('engine_name').notNull(),
  version: text('version').notNull(),
  configuration: jsonb('configuration').$type<Record<string, unknown>>().default({}),
  gitCommitSha: text('git_commit_sha'),
  activatedAt: timestamp('activated_at', { withTimezone: true }).notNull().defaultNow(),
  retiredAt: timestamp('retired_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const tradeIntents = pgTable(
  'trade_intents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    instrument: text('instrument').notNull().default('BTCUSDT'),
    marketType: text('market_type').notNull().default('spot'),
    direction: text('direction').notNull(),
    status: text('status').notNull().default('idea'),
    lifecycleState: text('lifecycle_state').notNull().default('draft'),
    entryType: text('entry_type'),
    entryPrice: numeric('entry_price', { precision: 36, scale: 18 }),
    entryMin: numeric('entry_min', { precision: 36, scale: 18 }),
    entryMax: numeric('entry_max', { precision: 36, scale: 18 }),
    stopPrice: numeric('stop_price', { precision: 36, scale: 18 }),
    targets: jsonb('targets').$type<string[]>().default([]),
    timeframe: text('timeframe'),
    leverage: numeric('leverage', { precision: 36, scale: 18 }),
    positionNotional: numeric('position_notional', { precision: 36, scale: 18 }),
    collateral: numeric('collateral', { precision: 36, scale: 18 }),
    liquidationPrice: numeric('liquidation_price', { precision: 36, scale: 18 }),
    marginMode: text('margin_mode'),
    actualEntryPrice: numeric('actual_entry_price', { precision: 36, scale: 18 }),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    thesis: text('thesis'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('trade_intents_user_id_idx').on(t.userId),
    index('trade_intents_lifecycle_state_idx').on(t.lifecycleState),
    index('trade_intents_created_at_idx').on(t.createdAt),
  ],
);

export const tradeEvaluations = pgTable(
  'trade_evaluations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tradeIntentId: uuid('trade_intent_id')
      .notNull()
      .references(() => tradeIntents.id, { onDelete: 'cascade' }),
    marketSnapshotId: uuid('market_snapshot_id').references(() => marketSnapshots.id),
    evaluatedAt: timestamp('evaluated_at', { withTimezone: true }).notNull(),
    engineVersion: text('engine_version').notNull(),
    verdict: text('verdict').notNull(),
    overallScore: integer('overall_score').notNull(),
    structuralScore: integer('structural_score'),
    entryScore: integer('entry_score'),
    stopScore: integer('stop_score'),
    targetScore: integer('target_score'),
    flowScore: integer('flow_score'),
    positioningScore: integer('positioning_score'),
    timingScore: integer('timing_score'),
    riskScore: integer('risk_score'),
    activationState: text('activation_state'),
    expectedRewardRisk: numeric('expected_reward_risk', { precision: 36, scale: 18 }),
    invalidationDistanceAtr: numeric('invalidation_distance_atr', { precision: 36, scale: 18 }),
    liquidationDistanceAtr: numeric('liquidation_distance_atr', { precision: 36, scale: 18 }),
    recommendedAction: text('recommended_action'),
    summary: text('summary'),
    targetEvaluations: jsonb('target_evaluations').$type<unknown[]>().default([]),
    dimensionDetails: jsonb('dimension_details').$type<Record<string, unknown>>().default({}),
    previousOverallScore: integer('previous_overall_score'),
    previousVerdict: text('previous_verdict'),
    triggeringEvent: text('triggering_event'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('trade_evaluations_intent_evaluated_idx').on(t.tradeIntentId, t.evaluatedAt),
    index('trade_evaluations_evaluated_at_idx').on(t.evaluatedAt),
    index('trade_evaluations_market_snapshot_idx').on(t.marketSnapshotId),
  ],
);

export const tradeEvaluationEvidence = pgTable(
  'trade_evaluation_evidence',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tradeEvaluationId: uuid('trade_evaluation_id')
      .notNull()
      .references(() => tradeEvaluations.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    timeframe: text('timeframe'),
    signal: text('signal').notNull(),
    rawValue: text('raw_value'),
    normalizedScore: numeric('normalized_score', { precision: 36, scale: 18 }),
    weight: numeric('weight', { precision: 36, scale: 18 }),
    contribution: numeric('contribution', { precision: 36, scale: 18 }),
    supportsTrade: boolean('supports_trade').notNull().default(false),
    evidenceGroup: text('evidence_group'),
    explanation: text('explanation'),
    sourceTimestamp: timestamp('source_timestamp', { withTimezone: true }),
    stale: boolean('stale').notNull().default(false),
    qualityScore: numeric('quality_score', { precision: 36, scale: 18 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trade_evaluation_evidence_eval_idx').on(t.tradeEvaluationId)],
);

export const tradeEvaluationTransitions = pgTable(
  'trade_evaluation_transitions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tradeIntentId: uuid('trade_intent_id')
      .notNull()
      .references(() => tradeIntents.id, { onDelete: 'cascade' }),
    fromEvaluationId: uuid('from_evaluation_id').references(() => tradeEvaluations.id),
    toEvaluationId: uuid('to_evaluation_id')
      .notNull()
      .references(() => tradeEvaluations.id),
    previousOverallScore: integer('previous_overall_score'),
    newOverallScore: integer('new_overall_score'),
    previousVerdict: text('previous_verdict'),
    newVerdict: text('new_verdict'),
    previousLifecycle: text('previous_lifecycle'),
    newLifecycle: text('new_lifecycle'),
    changedDimensions: jsonb('changed_dimensions').$type<unknown[]>().default([]),
    changeReasons: jsonb('change_reasons').$type<unknown[]>().default([]),
    triggeringEvent: text('triggering_event'),
    marketSnapshotId: uuid('market_snapshot_id').references(() => marketSnapshots.id),
    engineVersion: text('engine_version'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('trade_evaluation_transitions_intent_idx').on(t.tradeIntentId, t.createdAt)],
);

export const tradeNotifications = pgTable(
  'trade_notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    tradeIntentId: uuid('trade_intent_id')
      .notNull()
      .references(() => tradeIntents.id, { onDelete: 'cascade' }),
    tradeEvaluationId: uuid('trade_evaluation_id').references(() => tradeEvaluations.id),
    type: text('type').notNull(),
    severity: text('severity').notNull().default('info'),
    title: text('title').notNull(),
    message: text('message').notNull(),
    previousState: text('previous_state'),
    currentState: text('current_state'),
    evidenceSummary: jsonb('evidence_summary').$type<Record<string, unknown>>().default({}),
    deduplicationKey: text('deduplication_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    acknowledgedAt: timestamp('acknowledged_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('trade_notifications_user_dedup_active_uq')
      .on(t.userId, t.deduplicationKey)
      .where(sql`${t.acknowledgedAt} IS NULL AND ${t.deduplicationKey} IS NOT NULL`),
    index('trade_notifications_user_read_created_idx').on(t.userId, t.readAt, t.createdAt),
    index('trade_notifications_created_at_idx').on(t.createdAt),
  ],
);

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    globalEnabled: boolean('global_enabled').notNull().default(true),
    quietHoursStart: integer('quiet_hours_start'),
    quietHoursEnd: integer('quiet_hours_end'),
    quietHoursTz: text('quiet_hours_tz'),
    perType: jsonb('per_type').$type<Record<string, unknown>>().notNull().default({}),
    webPushEnabled: boolean('web_push_enabled').notNull().default(false),
    minScoreChange: integer('min_score_change').notNull().default(5),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('notification_preferences_user_uq').on(t.userId)],
);

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').notNull(),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('push_subscriptions_endpoint_uq').on(t.endpoint),
    index('push_subscriptions_user_id_idx').on(t.userId),
  ],
);

export const schema = {
  instruments,
  candles,
  rawTrades,
  tradeFlowBuckets,
  fundingRates,
  openInterestSnapshots,
  liquidationEvents,
  derivativesSnapshots,
  orderBookFeatures,
  marketLevels,
  featureSnapshots,
  marketSnapshots,
  liquidationBuckets,
  marketStateEvaluations,
  positionProposals,
  evaluationEvidence,
  evaluationOutcomes,
  collectorHealth,
  engineVersions,
  tradeIntents,
  tradeEvaluations,
  tradeEvaluationEvidence,
  tradeEvaluationTransitions,
  tradeNotifications,
  notificationPreferences,
  pushSubscriptions,
};
