import type {
  DataQualitySnapshot,
  MarketStateEvaluationSnapshot,
  TickerSnapshot,
  TradeEvaluation,
  TradeNotification,
} from '@bme/shared-types';

const DEMO_START = Date.parse('2025-01-01T00:00:00.000Z');

/** Fixed demo user for private WS payloads (trade evaluation / alerts). Not written to DB. */
export const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001';
export const DEMO_TRADE_INTENT_ID = '00000000-0000-4000-8000-0000000000aa';
export const DEMO_TRADE_EVALUATION_ID = '00000000-0000-4000-8000-0000000000bb';
export const DEMO_MARKET_SNAPSHOT_ID = '00000000-0000-4000-8000-0000000000cc';

export const demoInstrument = {
  id: 1,
  exchange: 'binance',
  symbol: 'BTCUSDT',
  baseAsset: 'BTC',
  quoteAsset: 'USDT',
  marketType: 'spot',
  enabled: true,
  pricePrecision: 2,
  quantityPrecision: 5,
};

export const demoScenarios = [
  ['bull_trend', 'trend_continuation', 'favorable_long'],
  ['bull_trend', 'pullback', 'conditional_long'],
  ['range', 'mean_reversion', 'no_trade'],
  ['bear_trend', 'trend_continuation', 'favorable_short'],
  ['transition', 'breakout_attempt', 'conditional_long'],
  ['dislocation', 'liquidation_cascade', 'unstable'],
  ['range', 'liquidity_sweep', 'conditional_short'],
  ['bull_trend', 'exhaustion', 'no_trade'],
] as const;

export const demoMarketStates = demoScenarios.map(([structuralRegime, tacticalCondition, tradeability], index) => ({
  id: `demo-market-state-${index + 1}`,
  instrumentId: 1,
  evaluatedAt: new Date(DEMO_START + index * 60 * 60 * 1000).toISOString(),
  engineVersion: '0.2.0',
  structuralRegime,
  tacticalCondition,
  positioningState: index % 2 ? 'balanced' : 'long_crowded',
  flowState: index % 3 ? 'buyers_in_control' : 'balanced',
  volatilityState: index === 5 ? 'extreme' : 'normal',
  liquidityState: index === 5 ? 'thin' : 'healthy',
  tradeability,
  structureScore: 48 + index * 4,
  flowScore: 45 + index * 3,
  pressureScore: 50 - index,
  temperatureScore: 42 + index * 4,
  confidenceScore: 55 + index * 4,
  confidenceBand: index > 3 ? 'high' : 'moderate',
  dataQualityScore: 96,
  summary: `Deterministic demo scenario ${index + 1}.`,
  dimensions: {
    structure: { score: 60 + index, direction: index === 3 ? 'bearish' : 'bullish' },
    flow: { score: 55 + index, direction: 'bullish' },
    spotVsFutures: {
      spotDelta: index % 2 === 0 ? 12.5 : -4.2,
      futuresDelta: index % 3 === 0 ? 18.1 : 2.0,
      interpretation: index === 5 ? 'long_liquidation' : index % 2 === 0 ? 'spot_led' : 'futures_led',
    },
  },
  scenarios: {},
  flowDivergence:
    index === 5 ? 'long_liquidation' : index % 2 === 0 ? 'spot_led' : ('futures_led' as const),
}));

export const demoProposals = demoMarketStates.map((state, index) => ({
  id: `demo-proposal-${index + 1}`,
  marketStateEvaluationId: state.id,
  direction: state.tradeability.includes('short')
    ? 'short'
    : state.tradeability === 'no_trade' || state.tradeability === 'unstable'
      ? 'none'
      : 'long',
  status:
    state.tradeability === 'no_trade' || state.tradeability === 'unstable'
      ? 'no_trade'
      : index < 2
        ? 'conditional'
        : 'resolved',
  setupType:
    state.tradeability === 'no_trade' || state.tradeability === 'unstable'
      ? 'no_trade'
      : index === 3
        ? 'trend_pullback'
        : index === 6
          ? 'liquidity_sweep'
          : 'breakout_acceptance',
  entryType: 'limit',
  activationCondition:
    state.tradeability === 'no_trade'
      ? null
      : 'Price holds activation zone with confirming flow',
  entryMin: 95000 + index * 250,
  entryMax: 95500 + index * 250,
  invalidationPrice: 94000 + index * 250,
  invalidationCondition: 'Close beyond structural invalidation invalidates the thesis',
  target1: 97000 + index * 250,
  target2: 98500 + index * 250,
  target3: 100000 + index * 250,
  expectedRewardRisk: 2.1,
  maximumSuggestedLeverage: index === 5 ? 'avoid_leverage' : '2x',
  riskClassification: index === 5 ? 'extreme' : 'moderate',
  confidenceScore: state.confidenceScore,
  confidenceBand: state.confidenceBand,
  alternativeScenario: 'If opposing flow accelerates, wait for a clean reclaim before reassessing.',
  abstentionReason:
    state.tradeability === 'no_trade' || state.tradeability === 'unstable'
      ? 'Evidence conflicts and reward-to-risk is insufficient under current temperature and positioning.'
      : null,
  timeHorizon: '4h–1d',
  createdAt: state.evaluatedAt,
  expiresAt: new Date(Date.parse(state.evaluatedAt) + 4 * 60 * 60 * 1000).toISOString(),
}));

export function demoCandles(limit: number) {
  return Array.from({ length: limit }, (_, index) => {
    const openTime = DEMO_START + index * 60_000;
    const open = 95000 + index * 2;
    return {
      instrumentId: 1,
      interval: '1m',
      openTime: new Date(openTime).toISOString(),
      closeTime: new Date(openTime + 59_999).toISOString(),
      open,
      high: open + 18,
      low: open - 12,
      close: open + (index % 2 ? 8 : -4),
      baseVolume: 20 + index / 10,
      quoteVolume: (20 + index / 10) * open,
      tradeCount: 100 + index,
      isClosed: true,
    };
  });
}

export const demoEvidence = (proposalId: string) => [
  {
    id: `${proposalId}-evidence-1`,
    proposalId,
    category: 'structure',
    timeframe: '1h',
    signal: 'higher_high',
    rawValue: '95600',
    normalizedScore: 0.72,
    weight: 0.35,
    contribution: 0.25,
    supportsProposal: true,
    explanation: 'Demo structure signal supports the proposal.',
  },
];

export const demoOutcome = (proposalId: string) => ({
  id: `${proposalId}-outcome`,
  proposalId,
  measuredAt: '2025-01-01T08:00:00.000Z',
  entryTouched: true,
  target1Touched: true,
  invalidationTouched: false,
  outcome: 'target1',
  outcomeEngineVersion: '0.2.0',
});

/** Spot vs futures 1m flow buckets (demo only — never written to production tables). */
export const demoFlowBuckets = {
  spot: [
    {
      bucketTime: '2025-01-01T07:57:00.000Z',
      interval: '1m',
      marketType: 'spot',
      buyVolume: 18.2,
      sellVolume: 14.1,
      delta: 4.1,
      cumulativeDelta: 42.5,
      buyNotional: 1_720_000,
      sellNotional: 1_335_000,
    },
    {
      bucketTime: '2025-01-01T07:58:00.000Z',
      interval: '1m',
      marketType: 'spot',
      buyVolume: 22.4,
      sellVolume: 11.0,
      delta: 11.4,
      cumulativeDelta: 53.9,
      buyNotional: 2_120_000,
      sellNotional: 1_040_000,
    },
    {
      bucketTime: '2025-01-01T07:59:00.000Z',
      interval: '1m',
      marketType: 'spot',
      buyVolume: 20.0,
      sellVolume: 15.0,
      delta: 5.0,
      cumulativeDelta: 58.9,
      buyNotional: 1_900_000,
      sellNotional: 1_425_000,
    },
  ],
  futures: [
    {
      bucketTime: '2025-01-01T07:57:00.000Z',
      interval: '1m',
      marketType: 'futures',
      buyVolume: 31.5,
      sellVolume: 28.2,
      delta: 3.3,
      cumulativeDelta: 12.0,
      buyNotional: 2_980_000,
      sellNotional: 2_670_000,
    },
    {
      bucketTime: '2025-01-01T07:58:00.000Z',
      interval: '1m',
      marketType: 'futures',
      buyVolume: 19.0,
      sellVolume: 34.5,
      delta: -15.5,
      cumulativeDelta: -3.5,
      buyNotional: 1_800_000,
      sellNotional: 3_270_000,
    },
    {
      bucketTime: '2025-01-01T07:59:00.000Z',
      interval: '1m',
      marketType: 'futures',
      buyVolume: 40.2,
      sellVolume: 22.1,
      delta: 18.1,
      cumulativeDelta: 14.6,
      buyNotional: 3_810_000,
      sellNotional: 2_095_000,
    },
  ],
};

/** Liquidation cascade / squeeze sample buckets + recent events. */
export const demoLiquidationFlow = {
  buckets: [
    {
      bucketTime: '2025-01-01T07:57:00.000Z',
      interval: '1m',
      longLiquidationNotional: 420_000,
      shortLiquidationNotional: 85_000,
      liquidationCount: 14,
      liquidationVelocity: 1.2,
      cascadeIntensity: 0.35,
      longShortImbalance: 0.66,
    },
    {
      bucketTime: '2025-01-01T07:58:00.000Z',
      interval: '1m',
      longLiquidationNotional: 1_850_000,
      shortLiquidationNotional: 120_000,
      liquidationCount: 48,
      liquidationVelocity: 3.8,
      cascadeIntensity: 0.82,
      longShortImbalance: 0.88,
    },
    {
      bucketTime: '2025-01-01T07:59:00.000Z',
      interval: '1m',
      longLiquidationNotional: 0,
      shortLiquidationNotional: 114_240,
      liquidationCount: 6,
      liquidationVelocity: 0.9,
      cascadeIntensity: 0.22,
      longShortImbalance: -1,
    },
  ],
  recentEvents: [
    {
      eventTime: '2025-01-01T07:58:12.000Z',
      side: 'sell',
      price: 94_850,
      quantity: 2.4,
      notional: 227_640,
      interpretation: 'long_liquidation',
    },
    {
      eventTime: '2025-01-01T07:59:00.000Z',
      side: 'buy',
      price: 95_200,
      quantity: 1.2,
      notional: 114_240,
      interpretation: 'short_covering',
    },
  ],
};

export function demoTicker(): TickerSnapshot {
  return {
    symbol: 'BTCUSDT',
    spotPrice: '118432.5',
    futuresPrice: '118469.2',
    markPrice: '118450.1',
    basisBps: 3.1,
    fundingRate: '0.0001',
    openInterest: '120000',
    updatedAt: '2025-01-01T12:00:00.000Z',
  };
}

export function demoMarketStateSnapshot(): MarketStateEvaluationSnapshot {
  return {
    id: 'demo-market-state-current',
    evaluatedAt: '2025-01-01T12:00:00.000Z',
    engineVersion: '0.2.0',
    structuralRegime: 'bull_trend',
    tacticalCondition: 'pullback',
    positioningState: 'balanced',
    flowState: 'buyers_in_control',
    volatilityState: 'normal',
    tradeability: 'conditional_long',
    confidenceScore: 62,
    confidenceBand: 'moderate',
    dataQualityScore: 96,
    summary: 'Demo market state with spot-led flow bias.',
    flowDivergence: 'spot_led',
  };
}

export function demoDataQuality(): DataQualitySnapshot {
  return {
    score: 96,
    state: 'excellent',
    reasons: [],
    updatedAt: '2025-01-01T12:00:00.000Z',
  };
}

/** Sample user trade evaluation (in-memory demo only). Score ≠ probability. */
export function demoTradeEvaluation(): TradeEvaluation {
  return {
    id: DEMO_TRADE_EVALUATION_ID,
    tradeIntentId: DEMO_TRADE_INTENT_ID,
    marketSnapshotId: DEMO_MARKET_SNAPSHOT_ID,
    evaluatedAt: '2025-01-01T12:00:00.000Z',
    engineVersion: '0.2.0',
    verdict: 'acceptable',
    overallScore: 64,
    structuralScore: 70,
    entryScore: 66,
    stopScore: 62,
    targetScore: 58,
    flowScore: 68,
    positioningScore: 55,
    timingScore: 60,
    riskScore: 50,
    activationState: 'watching',
    expectedRewardRisk: 2.1,
    invalidationDistanceAtr: 1.6,
    liquidationDistanceAtr: 3.2,
    recommendedAction: 'wait_for_confirmation',
    summary:
      'Demo trade evaluation: structure and flow support a conditional long. overallScore measures evidence coherence, not probability of profit.',
    targetEvaluations: [
      {
        targetIndex: 0,
        price: '97000',
        score: 62,
        rewardRisk: 1.8,
        label: 'T1',
        explanation: 'Nearest structural target with acceptable R:R.',
      },
      {
        targetIndex: 1,
        price: '98500',
        score: 54,
        rewardRisk: 2.4,
        label: 'T2',
        explanation: 'Extended target; requires trend continuation.',
      },
    ],
    lifecycleState: 'watching',
  };
}

export function demoTradeNotification(): TradeNotification {
  return {
    id: '00000000-0000-4000-8000-0000000000dd',
    userId: DEMO_USER_ID,
    tradeIntentId: DEMO_TRADE_INTENT_ID,
    tradeEvaluationId: DEMO_TRADE_EVALUATION_ID,
    type: 'trade_entry_approaching',
    severity: 'info',
    title: 'Entry approaching',
    message: 'Price is approaching your planned entry zone.',
    previousState: 'watching',
    currentState: 'watching',
    evidenceSummary: ['spot_delta_positive', 'structure_holds'],
    deduplicationKey: `${DEMO_TRADE_INTENT_ID}:trade_entry_approaching:watching`,
    createdAt: '2025-01-01T12:00:00.000Z',
  };
}

export const demoTradeIntent = {
  id: DEMO_TRADE_INTENT_ID,
  userId: DEMO_USER_ID,
  instrument: 'BTCUSDT' as const,
  marketType: 'perpetual' as const,
  direction: 'long' as const,
  status: 'planned' as const,
  entryType: 'zone' as const,
  entryMin: '95000',
  entryMax: '95500',
  stopPrice: '94000',
  targets: ['97000', '98500'],
  timeframe: 'swing' as const,
  leverage: 3,
  liquidationPrice: '92000',
  marginMode: 'isolated' as const,
  thesis: 'Demo: pullback into demand with spot-led reclaim.',
  lifecycleState: 'watching' as const,
  createdAt: '2025-01-01T11:00:00.000Z',
  updatedAt: '2025-01-01T12:00:00.000Z',
};
