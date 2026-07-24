import { describe, expect, it } from 'vitest';
import type { DimensionScore } from '@bme/shared-types';
import {
  evaluateTrade,
  nextLifecycleState,
  scoreEntryQuality,
  scoreFlowConfirmation,
  scoreLeverageRisk,
  scorePositioning,
  scoreStopQuality,
  scoreStructuralAlignment,
  scoreTargets,
  scoreTiming,
  shouldReevaluate,
  validateTradeIntent,
  type TradeIntentCreate,
} from './index.js';
import type { FeatureSet, MarketState, PositionProposal, Swing } from '../types.js';

const baseIntent = (overrides: Partial<TradeIntentCreate> = {}): TradeIntentCreate => ({
  instrument: 'BTCUSDT',
  marketType: 'perpetual',
  direction: 'long',
  status: 'planned',
  entryType: 'zone',
  entryMin: '95000',
  entryMax: '96000',
  stopPrice: '93000',
  targets: ['98000', '100000'],
  timeframe: 'intraday',
  leverage: 3,
  ...overrides,
});

function dim(
  score: number,
  label: string,
  direction: DimensionScore['direction'] = 'neutral',
): DimensionScore {
  return {
    score,
    label,
    direction,
    explanation: label,
    supportingSignal: 'n/a',
    contradictingSignal: 'n/a',
  };
}

const bullFeatures = (overrides: Partial<FeatureSet> = {}): FeatureSet => ({
  version: '0.2.0',
  atr: '1000',
  realizedVolatility: 40,
  rsi: 55,
  ema: '95500',
  vwap: '95200',
  swings: [
    { index: 1, time: 1, price: '94000', type: 'low' },
    { index: 2, time: 2, price: '97000', type: 'high' },
    { index: 3, time: 3, price: '93500', type: 'low' },
  ] satisfies Swing[],
  structure: 'HH_HL',
  aggression: {
    buyVolume: '10',
    sellVolume: '4',
    delta: '6',
    imbalance: 0.4,
  },
  fundingPercentile: 55,
  basisBps: 5,
  oiChangePercent: 1.2,
  dataQuality: { score: 90, state: 'excellent', reasons: [] },
  ...overrides,
});

const bullState = (overrides: Partial<MarketState> = {}): MarketState => ({
  structure: dim(70, 'bullish', 'bullish'),
  flow: dim(40, 'buyers', 'bullish'),
  pressure: dim(0, 'balanced'),
  temperature: { ...dim(0, 'normal'), state: 'normal', riskMultiplier: 1 },
  structuralRegime: 'bull_trend',
  tacticalCondition: 'pullback',
  positioningState: 'balanced',
  flowState: 'buyers_in_control',
  volatilityState: 'normal',
  liquidityState: 'normal',
  tradeability: 'favorable_long',
  ...overrides,
});

describe('validateTradeIntent', () => {
  it('accepts a well-formed long planned trade', () => {
    const result = validateTradeIntent(baseIntent());
    expect(result.ok).toBe(true);
  });

  it('rejects non-BTCUSDT instruments', () => {
    const result = validateTradeIntent(baseIntent({ instrument: 'ETHUSDT' }));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.some((e) => e.includes('BTCUSDT'))).toBe(true);
  });

  it('rejects invalid direction, status, and marketType', () => {
    const result = validateTradeIntent({
      ...baseIntent(),
      direction: 'flat',
      status: 'open',
      marketType: 'futures',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.join(' ')).toMatch(/direction/);
      expect(result.errors.join(' ')).toMatch(/status/);
      expect(result.errors.join(' ')).toMatch(/marketType/);
    }
  });

  it('rejects leverage outside 1–125', () => {
    expect(validateTradeIntent(baseIntent({ leverage: 0 })).ok).toBe(false);
    expect(validateTradeIntent(baseIntent({ leverage: 126 })).ok).toBe(false);
    expect(validateTradeIntent(baseIntent({ leverage: 125 })).ok).toBe(true);
  });

  it('requires long stop below entry and short stop above entry', () => {
    const longBad = validateTradeIntent(baseIntent({ stopPrice: '97000' }));
    expect(longBad.ok).toBe(false);
    if (!longBad.ok) expect(longBad.errors.join(' ')).toMatch(/below entry/);

    const shortBad = validateTradeIntent(
      baseIntent({
        direction: 'short',
        entryMin: '95000',
        entryMax: '96000',
        stopPrice: '94000',
        targets: ['92000', '90000'],
      }),
    );
    expect(shortBad.ok).toBe(false);
    if (!shortBad.ok) expect(shortBad.errors.join(' ')).toMatch(/above entry/);
  });

  it('requires directionally valid targets and ordered zones', () => {
    const badTargets = validateTradeIntent(baseIntent({ targets: ['90000'] }));
    expect(badTargets.ok).toBe(false);

    const badZone = validateTradeIntent(baseIntent({ entryMin: '97000', entryMax: '96000' }));
    expect(badZone.ok).toBe(false);
    if (!badZone.ok) expect(badZone.errors.join(' ')).toMatch(/entryMin/);
  });

  it('requires actualEntryPrice and openedAt for entered status', () => {
    const missing = validateTradeIntent(baseIntent({ status: 'entered' }));
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.errors.join(' ')).toMatch(/actualEntryPrice/);
      expect(missing.errors.join(' ')).toMatch(/openedAt/);
    }

    const ok = validateTradeIntent(
      baseIntent({
        status: 'entered',
        actualEntryPrice: '95500',
        openedAt: '2026-07-24T12:00:00.000Z',
      }),
    );
    expect(ok.ok).toBe(true);
  });
});

describe('dimension scores', () => {
  it('scores structural alignment higher when regime matches direction', () => {
    const aligned = scoreStructuralAlignment(baseIntent(), bullState(), bullFeatures());
    const counter = scoreStructuralAlignment(
      baseIntent({ direction: 'short', stopPrice: '98000', targets: ['92000'] }),
      bullState(),
      bullFeatures(),
    );
    expect(aligned.score).toBeGreaterThan(counter.score);
    expect(aligned.supporting.length).toBeGreaterThan(0);
    expect(counter.contradictory.length).toBeGreaterThan(0);
  });

  it('scores entry quality as premature when price is far from zone', () => {
    const near = scoreEntryQuality(baseIntent(), '95500', '1000', bullFeatures());
    const far = scoreEntryQuality(baseIntent(), '110000', '1000', bullFeatures());
    expect(near.score).toBeGreaterThan(far.score);
    expect(['well_positioned', 'waiting_for_confirmation']).toContain(near.label);
    expect(['premature', 'late', 'chasing']).toContain(far.label);
  });

  it('flags stops that are too tight vs ATR', () => {
    const tight = scoreStopQuality(
      baseIntent({ stopPrice: '95400', entryMin: '95500', entryMax: '95500' }),
      '1000',
      bullFeatures().swings,
    );
    const ok = scoreStopQuality(baseIntent({ stopPrice: '93500' }), '1000', bullFeatures().swings);
    expect(tight.label).toMatch(/tight/);
    expect(tight.score).toBeLessThan(ok.score);
  });

  it('evaluates each target with reward/risk', () => {
    const targets = scoreTargets(baseIntent(), '1000');
    expect(targets).toHaveLength(2);
    expect(targets[0]?.rewardRisk).not.toBeNull();
    expect(targets[0]?.rewardRisk!).toBeGreaterThan(0);
    expect(targets.every((t) => t.score >= 0 && t.score <= 100)).toBe(true);
  });

  it('scores flow confirmation from spot/futures deltas', () => {
    const confirmed = scoreFlowConfirmation(baseIntent(), 10, 8, 100, 80, 'confirmed');
    const against = scoreFlowConfirmation(baseIntent(), -10, -8, -100, -80, 'divergent');
    expect(confirmed.label).toBe('strong_confirmation');
    expect(confirmed.score).toBeGreaterThan(against.score);
    expect(against.contradictory.length).toBeGreaterThan(0);
  });

  it('scores positioning crowding against the trade as relatively supportive', () => {
    const crowdedWith = scorePositioning(baseIntent(), 90, 1, 10, 'normal');
    const crowdedAgainst = scorePositioning(baseIntent(), 10, 1, -10, 'normal');
    expect(crowdedAgainst.score).toBeGreaterThan(crowdedWith.score);
    expect(crowdedWith.label).toBe('crowded_with_trade');
  });

  it('downgrades timing in extreme temperature', () => {
    const calm = scoreTiming(baseIntent(), 'quiet', 30, 20, 0.5);
    const extreme = scoreTiming(baseIntent(), 'extreme', 95, 90, -3);
    expect(calm.score).toBeGreaterThan(extreme.score);
    expect(extreme.label).toMatch(/extreme|unstable|hot/);
  });

  it('warns when leverage exceeds endorsement and never recommends >5x', () => {
    const high = scoreLeverageRisk(baseIntent({ leverage: 20 }), '1000', '93000');
    expect(high.contradictory.join(' ')).toMatch(/exceeds the maximum endorsed 5x/);
    expect(['avoid_leverage', '1x', '2x', '3x', '5x']).toContain(high.recommendedLeverage);
    expect(high.recommendedLeverage).not.toBe('10x');
  });

  it('flags liquidation-before-invalidation as thesis-dominating leverage risk', () => {
    const result = scoreLeverageRisk(
      baseIntent({
        leverage: 25,
        entryMin: '100000',
        entryMax: '100000',
        stopPrice: '90000',
        liquidationPrice: '96000',
      }),
      '1000',
      '90000',
    );
    expect(result.leverageDominatesThesis).toBe(true);
    expect(result.contradictory).toContain('Leverage risk dominates the market thesis.');
    expect(result.recommendedLeverage).toBe('avoid_leverage');
    expect(result.score).toBeLessThan(30);
  });
});

describe('evaluateTrade', () => {
  it('returns validation errors without scoring', () => {
    const result = evaluateTrade({
      intent: baseIntent({ instrument: 'ETHUSDT' }),
      marketState: bullState(),
      features: bullFeatures(),
      currentPrice: '95500',
    });
    expect(result.ok).toBe(false);
  });

  it('produces a full evaluation with verdict, evidence, and weighted score', () => {
    const proposal: PositionProposal = {
      version: '0.2.0',
      createdAt: 0,
      expiresAt: 1,
      direction: 'long',
      setup: 'trend_pullback',
      activation: 'hold',
      entryZone: { low: '95000', high: '96000' },
      invalidation: '93000',
      targets: ['98000'],
      rewardRisk: 1.8,
      leverage: '3x',
      riskClass: 'moderate',
      confidence: {
        score: 60,
        band: 'moderate',
        disclaimer: 'Confidence reflects evidence coherence, not guaranteed probability.',
      },
      evidence: [],
      contradictingEvidence: [],
      alternativeScenario: 'range',
      abstentionReason: null,
    };

    const result = evaluateTrade({
      intent: baseIntent(),
      marketState: bullState(),
      features: bullFeatures(),
      currentPrice: '95500',
      proposal,
      spotDelta: 5,
      futuresDelta: 4,
      spotCvd: 50,
      futuresCvd: 40,
      divergence: 'confirmed',
      evaluatedAt: '2026-07-24T12:00:00.000Z',
      id: 'e1',
      tradeIntentId: 't1',
      marketSnapshotId: 's1',
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.evaluation.verdict).toMatch(
      /strong|acceptable|conditional|weak|invalid|insufficient_data/,
    );
    expect(result.evaluation.overallScore).toBeGreaterThanOrEqual(0);
    expect(result.evaluation.overallScore).toBeLessThanOrEqual(100);
    expect(result.evaluation.activationState).toBeDefined();
    expect(result.evaluation.recommendedAction).toBeDefined();
    expect(result.evidence.supports.length + result.evidence.weakens.length).toBeGreaterThan(0);
    expect(result.dimensionDetails.proposalComparison).toMatchObject({
      directionMatch: true,
      note: expect.stringContaining('not reused'),
    });
    expect(result.targetEvaluations.length).toBe(2);
  });

  it('marks insufficient_data when quality is poor', () => {
    const result = evaluateTrade({
      intent: baseIntent(),
      marketState: bullState({ structuralRegime: 'insufficient_data' }),
      features: bullFeatures({
        dataQuality: { score: 20, state: 'unusable', reasons: ['stale'] },
        structure: 'insufficient_data',
      }),
      currentPrice: '95500',
      evaluatedAt: '2026-07-24T12:00:00.000Z',
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.evaluation.verdict).toBe('insufficient_data');
    expect(result.evaluation.recommendedAction).toBe('avoid');
  });
});

describe('lifecycle', () => {
  it('transitions draft → watching → activation_met → entered', () => {
    expect(nextLifecycleState('draft', {}).state).toBe('watching');
    expect(nextLifecycleState('watching', { priceInEntryZone: true }).state).toBe(
      'activation_met',
    );
    expect(nextLifecycleState('activation_met', { entered: true }).state).toBe('entered');
  });

  it('moves post-entry to strengthening, weakening, at_risk, and partially_realized', () => {
    expect(
      nextLifecycleState('entered', { scoreDelta: 10 }).state,
    ).toBe('strengthening');
    expect(
      nextLifecycleState('stable', { scoreDelta: -10 }).state,
    ).toBe('weakening');
    expect(
      nextLifecycleState('stable', { stopApproaching: true }).state,
    ).toBe('at_risk');
    expect(
      nextLifecycleState('strengthening', { partialTargetHit: true }).state,
    ).toBe('partially_realized');
  });

  it('invalidates on stop hit and closes when marked closed', () => {
    expect(nextLifecycleState('watching', { stopHit: true }).state).toBe('invalidated');
    expect(nextLifecycleState('entered', { closed: true }).state).toBe('closed');
    expect(nextLifecycleState('watching', { expired: true }).state).toBe('expired');
  });

  it('debounces tick-like events but allows meaningful reevaluation triggers', () => {
    const last = {
      evaluatedAt: '2026-07-24T12:00:00.000Z',
      overallScore: 60,
      verdict: 'conditional',
    };
    const now = Date.parse(last.evaluatedAt) + 500;
    expect(
      shouldReevaluate({ type: 'price_tick', timestamp: now }, last, {
        debounceMs: 2000,
        now,
      }),
    ).toBe(false);

    const later = Date.parse(last.evaluatedAt) + 6000;
    expect(
      shouldReevaluate({ type: 'CandleClosed', timestamp: later }, last, {
        debounceMs: 2000,
        now: later,
      }),
    ).toBe(true);

    expect(
      shouldReevaluate(
        { type: 'stop_crossed', timestamp: Date.parse(last.evaluatedAt) + 600 },
        last,
        { debounceMs: 2000, now: Date.parse(last.evaluatedAt) + 600 },
      ),
    ).toBe(true);
  });
});
