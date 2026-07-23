const DEMO_START = Date.parse('2025-01-01T00:00:00.000Z');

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
  engineVersion: 'demo-1.0.0',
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
  },
  scenarios: {},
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
  outcomeEngineVersion: 'demo-1.0.0',
});
