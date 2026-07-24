import { describe, expect, it } from 'vitest';
import {
  cascadeIntensity,
  LiquidationBucketAggregator,
  liquidationExhaustionScore,
  liquidationVelocity,
  type LiquidationTick,
} from './liquidation-aggregator.js';

function tick(partial: Partial<LiquidationTick> & Pick<LiquidationTick, 'eventTimeMs' | 'side'>): LiquidationTick {
  return {
    price: 100_000,
    quantity: 0.1,
    notional: 10_000,
    ...partial,
  };
}

describe('liquidation helpers', () => {
  it('computes velocity as notional per second', () => {
    expect(liquidationVelocity(60_000, 1_000)).toBe(60_000);
    expect(liquidationVelocity(60_000, 60_000)).toBe(1_000);
    expect(liquidationVelocity(10, 0)).toBe(0);
  });

  it('scores cascade intensity higher for dense fast liquidations', () => {
    const calm = cascadeIntensity({
      totalNotional: 1_000,
      velocity: 100,
      count: 1,
      durationMs: 60_000,
    });
    const cascade = cascadeIntensity({
      totalNotional: 1_000_000,
      velocity: 100_000,
      count: 50,
      durationMs: 1_000,
    });
    expect(cascade).toBeGreaterThan(calm);
  });

  it('raises exhaustion when percentile, OI drop, and recovery align', () => {
    const low = liquidationExhaustionScore({
      velocity: 10,
      acceleration: 1,
      rollingPercentile: 40,
      oiReduction: 0,
      priceRecovery: 0,
      cascadeIntensity: 1,
    });
    const high = liquidationExhaustionScore({
      velocity: 50_000,
      acceleration: -100,
      rollingPercentile: 99,
      oiReduction: 0.05,
      priceRecovery: 0.01,
      cascadeIntensity: 500,
    });
    expect(high).toBeGreaterThan(low);
    expect(high).toBeLessThanOrEqual(100);
  });
});

describe('LiquidationBucketAggregator', () => {
  it('aggregates long vs short liquidation notional by Binance side', () => {
    const agg = new LiquidationBucketAggregator();
    agg.onLiquidation(tick({ eventTimeMs: 0, side: 'SELL', notional: 20_000 }), {
      referencePrice: 100_000,
    });
    agg.onLiquidation(tick({ eventTimeMs: 100, side: 'BUY', notional: 5_000 }), {
      referencePrice: 100_000,
    });
    const closed = agg.flush(1_000);
    const oneSecond = closed.find((b) => b.interval === '1s')!;
    expect(oneSecond.longLiquidationNotional).toBe(20_000);
    expect(oneSecond.shortLiquidationNotional).toBe(5_000);
    expect(oneSecond.liquidationCount).toBe(2);
    expect(oneSecond.longShortImbalance).toBeCloseTo(0.6);
    expect(oneSecond.liquidationVelocity).toBe(25_000);
  });

  it('computes acceleration across consecutive buckets', () => {
    const agg = new LiquidationBucketAggregator();
    agg.onLiquidation(tick({ eventTimeMs: 0, side: 'SELL', notional: 10_000 }));
    agg.flush(1_000);
    agg.onLiquidation(tick({ eventTimeMs: 1_000, side: 'SELL', notional: 30_000 }));
    const second = agg.flush(2_000).find((b) => b.interval === '1s' && b.bucketTimeMs === 1_000)!;
    expect(second.liquidationAcceleration).toBe(20_000);
  });

  it('includes exhaustion score with OI reduction and price recovery', () => {
    const agg = new LiquidationBucketAggregator();
    agg.onLiquidation(tick({ eventTimeMs: 0, side: 'SELL', notional: 100_000, price: 99_000 }), {
      referencePrice: 100_000,
      recoveryPrice: 100_500,
      oiChange: -0.02,
    });
    const closed = agg.flush(1_000).find((b) => b.interval === '1s')!;
    expect(closed.oiReduction).toBeCloseTo(0.02);
    expect(closed.priceRecovery).toBeGreaterThan(0);
    expect(closed.exhaustionScore).toBeGreaterThan(0);
    expect(closed.cascadeIntensity).toBeGreaterThan(0);
  });
});
