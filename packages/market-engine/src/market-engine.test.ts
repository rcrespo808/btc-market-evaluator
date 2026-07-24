import { describe, expect, it } from 'vitest';
import {
  atr,
  computeFeatures,
  detectBreakoutAcceptance,
  detectFailedBreakout,
  detectLiquiditySweep,
  ema,
  evaluateMarket,
  evaluatePosition,
  rsi,
  scoreDataQuality,
  structureClassification,
  swingHighsLows,
  tradeAggression,
  updateOutcome,
} from './index.js';
import type { Candle, MarketInputs, PositionProposal } from './types.js';

const candle = (index: number, open: string, high: string, low: string, close: string): Candle => ({
  openTime: index * 60_000,
  closeTime: (index + 1) * 60_000,
  open,
  high,
  low,
  close,
  volume: '10',
});
const rising = Array.from({ length: 25 }, (_, index) =>
  candle(index, `${100 + index}`, `${102 + index}`, `${99 + index}`, `${101 + index}`),
);

describe('deterministic features', () => {
  it('calculates aggression and delta from buyerMaker', () => {
    expect(
      tradeAggression([
        { price: '1', quantity: '3', buyerMaker: false },
        { price: '1', quantity: '1', buyerMaker: true },
      ]),
    ).toMatchObject({ buyVolume: '3', sellVolume: '1', delta: '2', imbalance: 0.5 });
  });
  it('calculates ATR, RSI, and EMA', () => {
    expect(atr(rising, 14)).toBe('3');
    expect(
      rsi(
        rising.map((item) => item.close),
        14,
      ),
    ).toBe(100);
    expect(ema(['1', '2', '3'], 3)).toBe('2');
  });
  it('identifies swings and bullish structure', () => {
    const candles = [
      candle(0, '5', '6', '4', '5'),
      candle(1, '5', '10', '5', '7'),
      candle(2, '7', '8', '6', '7'),
      candle(3, '7', '8', '3', '5'),
      candle(4, '5', '7', '4', '6'),
      candle(5, '6', '12', '7', '10'),
      candle(6, '10', '11', '8', '9'),
      candle(7, '9', '10', '6', '8'),
      candle(8, '8', '9', '7', '8'),
    ];
    expect(swingHighsLows(candles, 1).length).toBeGreaterThan(2);
    expect(
      structureClassification([
        { index: 1, time: 1, price: '10', type: 'high' },
        { index: 2, time: 2, price: '5', type: 'low' },
        { index: 3, time: 3, price: '12', type: 'high' },
        { index: 4, time: 4, price: '7', type: 'low' },
      ]),
    ).toBe('HH_HL');
  });
});

describe('setup detectors and risk', () => {
  it('detects a liquidity sweep', () => {
    const candles = [...rising.slice(0, 20), candle(21, '120', '122', '90', '110')];
    expect(detectLiquiditySweep(candles)?.setup).toBe('liquidity_sweep');
  });
  it('detects breakout acceptance and failure', () => {
    const base = Array.from({ length: 10 }, (_, index) => candle(index, '100', '105', '95', '100'));
    expect(
      detectBreakoutAcceptance([...base, candle(11, '104', '111', '103', '110')])?.direction,
    ).toBe('long');
    expect(detectFailedBreakout([...base, candle(11, '104', '112', '101', '103')])?.direction).toBe(
      'short',
    );
  });
  it('rejects unsafe risk and supplies a no-trade proposal', () => {
    const input: MarketInputs = { candles: rising, now: 1, fundingRates: Array(10).fill('0.01') };
    const features = computeFeatures(input);
    const state = evaluateMarket(input).state;
    expect(
      evaluatePosition(input, features, {
        ...state,
        temperature: { ...state.temperature, state: 'extreme' },
      }).setup,
    ).toBe('no_trade');
  });
  it('uses confidence bands without presenting probability', () => {
    const proposal = evaluateMarket({ candles: rising, now: 1 }).proposal;
    expect(proposal.confidence.disclaimer).toContain('not guaranteed probability');
  });
  it('builds a decision framework with scenarios and if/then paths', () => {
    const result = evaluateMarket({ candles: rising, now: 1, spotPrice: '120' });
    expect(result.decision.scenarios).toHaveLength(3);
    expect(result.decision.scenarios.map((s) => s.name)).toEqual(['Bull', 'Base', 'Bear']);
    expect(result.decision.ifThen.length).toBeGreaterThan(0);
    expect(result.decision.entryEvaluation.status).toMatch(/active|watching|abstain/);
  });
});

describe('data quality and outcomes', () => {
  it('degrades incomplete and stale data', () => {
    expect(
      scoreDataQuality({
        candleCount: 1,
        expectedCandleCount: 10,
        staleMs: 400_000,
        requiredStreamsPresent: false,
      }).state,
    ).toBe('unusable');
  });
  it('expires an unactivated proposal', () => {
    const proposal: PositionProposal = {
      version: '0.1.0',
      createdAt: 0,
      expiresAt: 10,
      direction: 'long',
      setup: 'breakout_acceptance',
      activation: 'x',
      entryZone: { low: '100', high: '100' },
      invalidation: '90',
      targets: ['120'],
      rewardRisk: 2,
      leverage: '1x',
      riskClass: 'moderate',
      confidence: { score: 50, band: 'moderate', disclaimer: 'x' },
      evidence: [],
      contradictingEvidence: [],
      alternativeScenario: 'x',
      abstentionReason: null,
    };
    expect(updateOutcome(proposal, [candle(1, '80', '90', '70', '80')], 20).outcome.outcome).toBe(
      'expired',
    );
  });
  it('marks a target/invalidation same-candle result ambiguous', () => {
    const proposal: PositionProposal = {
      version: '0.1.0',
      createdAt: 0,
      expiresAt: 1_000_000,
      direction: 'long',
      setup: 'breakout_acceptance',
      activation: 'x',
      entryZone: { low: '100', high: '100' },
      invalidation: '90',
      targets: ['110'],
      rewardRisk: 1,
      leverage: '1x',
      riskClass: 'moderate',
      confidence: { score: 50, band: 'moderate', disclaimer: 'x' },
      evidence: [],
      contradictingEvidence: [],
      alternativeScenario: 'x',
      abstentionReason: null,
    };
    expect(updateOutcome(proposal, [candle(1, '100', '112', '88', '100')]).outcome.outcome).toBe(
      'ambiguous',
    );
  });
});
