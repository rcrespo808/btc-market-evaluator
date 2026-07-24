import { describe, expect, it } from 'vitest';
import {
  classifyAggressor,
  FlowBucketAggregator,
  type AggressorTrade,
} from './flow-aggregator.js';

function trade(partial: Partial<AggressorTrade> & Pick<AggressorTrade, 'tradeTimeMs' | 'aggressorSide'>): AggressorTrade {
  const buyerMaker = partial.aggressorSide === 'sell';
  return {
    marketType: 'spot',
    aggregateTradeId: partial.aggregateTradeId ?? 1,
    price: 100,
    quantity: 1,
    notional: 100,
    buyerMaker,
    ...partial,
    aggressorSide: partial.aggressorSide,
  };
}

describe('classifyAggressor', () => {
  it('maps buyerMaker true to sell (aggressive seller)', () => {
    expect(classifyAggressor(true)).toBe('sell');
  });
  it('maps buyerMaker false to buy (aggressive buyer)', () => {
    expect(classifyAggressor(false)).toBe('buy');
  });
});

describe('FlowBucketAggregator', () => {
  it('updates open buckets and returns closed buckets on interval rollover', () => {
    const agg = new FlowBucketAggregator({ largeTradeNotionalUsd: 10_000 });
    const first = agg.onTrade(
      trade({ tradeTimeMs: 1_000, aggressorSide: 'buy', quantity: 2, notional: 200, price: 100 }),
    );
    expect(first).toEqual([]);
    expect(agg.getOpenBucket('spot', '1s')?.buyVolume).toBe(2);
    expect(agg.getOpenBucket('spot', '1s')?.buyNotional).toBe(200);

    const closed = agg.onTrade(
      trade({
        tradeTimeMs: 2_500,
        aggressorSide: 'sell',
        quantity: 1,
        notional: 101,
        price: 101,
        aggregateTradeId: 2,
      }),
    );
    const oneSecond = closed.filter((b) => b.interval === '1s');
    expect(oneSecond).toHaveLength(1);
    expect(oneSecond[0]).toMatchObject({
      buyVolume: 2,
      sellVolume: 0,
      buyNotional: 200,
      sellNotional: 0,
      delta: 2,
      cumulativeDelta: 2,
      openPrice: 100,
      closePrice: 100,
    });
    // Live CVD includes the rollover sell trade.
    expect(agg.getCvd('spot')).toBe(1);
  });

  it('tracks CVD independently per market type', () => {
    const agg = new FlowBucketAggregator({ largeTradeNotionalUsd: 1_000_000 });
    agg.onTrade(trade({ marketType: 'spot', tradeTimeMs: 0, aggressorSide: 'buy', quantity: 5 }));
    agg.onTrade(
      trade({ marketType: 'futures', tradeTimeMs: 0, aggressorSide: 'sell', quantity: 3 }),
    );
    agg.flush(1_000);
    expect(agg.getCvd('spot')).toBe(5);
    expect(agg.getCvd('futures')).toBe(-3);
  });

  it('flags large trades using max(fixed, rolling percentile)', () => {
    const agg = new FlowBucketAggregator({
      largeTradeNotionalUsd: 500,
      largeTradePercentile: 95,
      rollingNotionalWindow: 20,
    });
    for (let i = 0; i < 20; i += 1) {
      agg.onTrade(
        trade({
          tradeTimeMs: i,
          aggressorSide: 'buy',
          notional: 100,
          quantity: 1,
          aggregateTradeId: i,
        }),
      );
    }
    agg.onTrade(
      trade({
        tradeTimeMs: 50,
        aggressorSide: 'buy',
        notional: 600,
        quantity: 1,
        aggregateTradeId: 99,
      }),
    );
    const closed = agg.flush(1_000);
    const bucket = closed.find((b) => b.interval === '1s' && b.bucketTimeMs === 0);
    expect(bucket?.largeBuyNotional).toBeGreaterThanOrEqual(600);
  });

  it('computes price impact ratio as price change per unit aggressive volume', () => {
    const agg = new FlowBucketAggregator({ largeTradeNotionalUsd: 1_000_000 });
    agg.onTrade(
      trade({ tradeTimeMs: 0, aggressorSide: 'buy', quantity: 2, price: 100, notional: 200 }),
    );
    agg.onTrade(
      trade({
        tradeTimeMs: 100,
        aggressorSide: 'buy',
        quantity: 2,
        price: 104,
        notional: 208,
        aggregateTradeId: 2,
      }),
    );
    const closed = agg.flush(1_000);
    const bucket = closed.find((b) => b.interval === '1s')!;
    expect(bucket.priceChange).toBe(4);
    expect(bucket.priceImpactRatio).toBeCloseTo(1);
  });

  it('classifies spot/futures divergence interpretations', () => {
    const agg = new FlowBucketAggregator();
    expect(agg.classifyDivergence(0, 0, 1)).toBe('balanced');
    expect(agg.classifyDivergence(10, 10, 5)).toBe('confirmed');
    expect(agg.classifyDivergence(10, -10, 5)).toBe('spot_led');
    expect(agg.classifyDivergence(-10, 10, 5)).toBe('futures_led');
    expect(agg.classifyDivergence(10, 10, -5)).toBe('divergent');
    expect(agg.classifyDivergence(1, 10, 5)).toBe('short_covering');
    expect(agg.classifyDivergence(-1, -10, -5)).toBe('long_liquidation');
  });

  it('flush closes stale open buckets', () => {
    const agg = new FlowBucketAggregator({ largeTradeNotionalUsd: 1_000_000 });
    agg.onTrade(trade({ tradeTimeMs: 0, aggressorSide: 'sell', quantity: 1 }));
    expect(agg.getOpenBucket('spot', '1s')).toBeTruthy();
    const closed = agg.flush(1_000);
    expect(closed.some((b) => b.interval === '1s')).toBe(true);
    expect(agg.getOpenBucket('spot', '1s')).toBeUndefined();
    expect(agg.getCvd('spot')).toBe(-1);
  });
});
