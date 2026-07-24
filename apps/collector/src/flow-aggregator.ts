import { EngineThresholds } from '@bme/config';
import type { FlowDivergenceInterpretation, MarketType } from '@bme/shared-types';

export type AggressorTrade = {
  marketType: 'spot' | 'futures';
  aggregateTradeId: string | number | bigint;
  tradeTimeMs: number;
  price: number;
  quantity: number;
  notional: number;
  buyerMaker: boolean;
  aggressorSide: 'buy' | 'sell'; // buyerMaker true → sell (aggressive seller)
};

export type FlowInterval = keyof typeof EngineThresholds.flowBucketIntervalsMs;

export type ClosedFlowBucket = {
  marketType: MarketType;
  interval: FlowInterval;
  bucketTimeMs: number;
  openPrice: number;
  closePrice: number;
  buyVolume: number;
  sellVolume: number;
  buyNotional: number;
  sellNotional: number;
  delta: number;
  cumulativeDelta: number;
  buyTradeCount: number;
  sellTradeCount: number;
  totalTradeCount: number;
  meanTradeNotional: number;
  maxTradeNotional: number;
  largeBuyNotional: number;
  largeSellNotional: number;
  tradeFrequency: number;
  tradeFrequencyAcceleration: number | null;
  priceChange: number;
  priceImpactRatio: number | null;
};

export type FlowAggregatorOptions = {
  largeTradeNotionalUsd?: number;
  largeTradePercentile?: number;
  rollingNotionalWindow?: number;
  divergenceEpsilon?: number;
};

type OpenBucket = {
  interval: FlowInterval;
  intervalMs: number;
  bucketTimeMs: number;
  openPrice: number;
  closePrice: number;
  buyVolume: number;
  sellVolume: number;
  buyNotional: number;
  sellNotional: number;
  buyTradeCount: number;
  sellTradeCount: number;
  notionalSum: number;
  maxTradeNotional: number;
  largeBuyNotional: number;
  largeSellNotional: number;
};

type MarketFlowState = {
  cvd: number;
  open: Map<FlowInterval, OpenBucket>;
  closed: ClosedFlowBucket[];
  previousFrequency: Map<FlowInterval, number>;
};

const FLOW_INTERVALS = Object.keys(
  EngineThresholds.flowBucketIntervalsMs,
) as FlowInterval[];

export function classifyAggressor(buyerMaker: boolean): 'buy' | 'sell' {
  return buyerMaker ? 'sell' : 'buy';
}

function bucketStart(timeMs: number, intervalMs: number): number {
  return Math.floor(timeMs / intervalMs) * intervalMs;
}

function percentileValue(sortedAsc: number[], percentile: number): number {
  if (!sortedAsc.length) return 0;
  const rank = (percentile / 100) * (sortedAsc.length - 1);
  const lower = Math.floor(rank);
  const upper = Math.ceil(rank);
  if (lower === upper) return sortedAsc[lower]!;
  const weight = rank - lower;
  return sortedAsc[lower]! * (1 - weight) + sortedAsc[upper]! * weight;
}

function emptyMarketState(): MarketFlowState {
  return {
    cvd: 0,
    open: new Map(),
    closed: [],
    previousFrequency: new Map(),
  };
}

/**
 * Aggregates aggressor trades into fixed-interval flow buckets with CVD tracking.
 * Spot and futures maintain independent state.
 */
export class FlowBucketAggregator {
  private readonly largeTradeNotionalUsd: number;
  private readonly largeTradePercentile: number;
  private readonly rollingNotionalWindow: number;
  private readonly divergenceEpsilon: number;
  private readonly markets: Record<MarketType, MarketFlowState> = {
    spot: emptyMarketState(),
    futures: emptyMarketState(),
  };
  private readonly recentNotionals: number[] = [];

  constructor(options: FlowAggregatorOptions = {}) {
    this.largeTradeNotionalUsd =
      options.largeTradeNotionalUsd ?? EngineThresholds.largeTradeNotionalUsd;
    this.largeTradePercentile =
      options.largeTradePercentile ?? EngineThresholds.largeTradePercentile;
    this.rollingNotionalWindow = options.rollingNotionalWindow ?? 500;
    this.divergenceEpsilon = options.divergenceEpsilon ?? 1e-9;
  }

  onTrade(trade: AggressorTrade): ClosedFlowBucket[] {
    const side = trade.aggressorSide ?? classifyAggressor(trade.buyerMaker);
    const market = this.markets[trade.marketType];
    const closed: ClosedFlowBucket[] = [];

    const open1s = market.open.get('1s');
    if (open1s && trade.tradeTimeMs < open1s.bucketTimeMs) {
      return closed;
    }

    this.pushNotional(trade.notional);
    const largeThreshold = this.largeTradeThreshold();

    // Close completed buckets before applying this trade to CVD / open state.
    for (const interval of FLOW_INTERVALS) {
      const intervalMs = EngineThresholds.flowBucketIntervalsMs[interval];
      const start = bucketStart(trade.tradeTimeMs, intervalMs);
      const open = market.open.get(interval);
      if (open && trade.tradeTimeMs >= open.bucketTimeMs + intervalMs && start > open.bucketTimeMs) {
        closed.push(this.closeBucket(trade.marketType, market, open));
      }
    }

    market.cvd += side === 'buy' ? trade.quantity : -trade.quantity;

    for (const interval of FLOW_INTERVALS) {
      const intervalMs = EngineThresholds.flowBucketIntervalsMs[interval];
      const start = bucketStart(trade.tradeTimeMs, intervalMs);
      let open = market.open.get(interval);

      if (open && trade.tradeTimeMs < open.bucketTimeMs) {
        continue;
      }

      if (!open) {
        open = {
          interval,
          intervalMs,
          bucketTimeMs: start,
          openPrice: trade.price,
          closePrice: trade.price,
          buyVolume: 0,
          sellVolume: 0,
          buyNotional: 0,
          sellNotional: 0,
          buyTradeCount: 0,
          sellTradeCount: 0,
          notionalSum: 0,
          maxTradeNotional: 0,
          largeBuyNotional: 0,
          largeSellNotional: 0,
        };
        market.open.set(interval, open);
      }

      open.closePrice = trade.price;
      open.notionalSum += trade.notional;
      open.maxTradeNotional = Math.max(open.maxTradeNotional, trade.notional);

      if (side === 'buy') {
        open.buyVolume += trade.quantity;
        open.buyNotional += trade.notional;
        open.buyTradeCount += 1;
        if (trade.notional >= largeThreshold) open.largeBuyNotional += trade.notional;
      } else {
        open.sellVolume += trade.quantity;
        open.sellNotional += trade.notional;
        open.sellTradeCount += 1;
        if (trade.notional >= largeThreshold) open.largeSellNotional += trade.notional;
      }
    }

    return closed;
  }

  flush(nowMs: number): ClosedFlowBucket[] {
    const closed: ClosedFlowBucket[] = [];
    for (const marketType of ['spot', 'futures'] as const) {
      const market = this.markets[marketType];
      for (const interval of FLOW_INTERVALS) {
        const open = market.open.get(interval);
        if (!open) continue;
        if (nowMs >= open.bucketTimeMs + open.intervalMs) {
          closed.push(this.closeBucket(marketType, market, open));
          market.open.delete(interval);
        }
      }
    }
    return closed;
  }

  getCvd(marketType: MarketType): number {
    return this.markets[marketType].cvd;
  }

  /** Sum of closed-bucket deltas within the lookback window, plus the open bucket delta. */
  getDelta(windowMs: number, marketType: MarketType = 'spot', nowMs: number = Date.now()): number {
    const market = this.markets[marketType];
    const cutoff = nowMs - windowMs;
    let delta = 0;
    for (const bucket of market.closed) {
      if (bucket.bucketTimeMs >= cutoff) delta += bucket.delta;
    }
    for (const open of market.open.values()) {
      if (open.bucketTimeMs >= cutoff) {
        delta += open.buyVolume - open.sellVolume;
      }
    }
    return delta;
  }

  /**
   * Interprets spot vs futures aggressive flow relative to price change.
   * Prefer short_covering / long_liquidation when futures flow dominates in the price direction.
   */
  classifyDivergence(
    spotDelta: number,
    futuresDelta: number,
    priceChange: number,
  ): FlowDivergenceInterpretation {
    const eps = this.divergenceEpsilon;
    const absSpot = Math.abs(spotDelta);
    const absFut = Math.abs(futuresDelta);

    if (absSpot <= eps && absFut <= eps) return 'balanced';

    const spotSign = Math.sign(spotDelta);
    const futSign = Math.sign(futuresDelta);
    const priceSign = Math.sign(priceChange);

    if (priceSign > 0 && futSign > 0 && absFut > absSpot * 1.5) return 'short_covering';
    if (priceSign < 0 && futSign < 0 && absFut > absSpot * 1.5) return 'long_liquidation';

    if (spotSign !== 0 && futSign !== 0 && spotSign !== futSign) {
      if (priceSign !== 0 && spotSign === priceSign) return 'spot_led';
      if (priceSign !== 0 && futSign === priceSign) return 'futures_led';
      return 'divergent';
    }

    if (spotSign !== 0 && futSign !== 0 && spotSign === futSign) {
      if (priceSign === 0 || spotSign === priceSign) return 'confirmed';
      return 'divergent';
    }

    // Only one market has meaningful flow
    if (absSpot > eps && absFut <= eps) {
      if (priceSign === 0 || spotSign === priceSign) return 'spot_led';
      return 'divergent';
    }
    if (absFut > eps && absSpot <= eps) {
      if (priceSign === 0 || futSign === priceSign) return 'futures_led';
      return 'divergent';
    }

    return 'balanced';
  }

  getOpenBucket(marketType: MarketType, interval: FlowInterval): OpenBucket | undefined {
    return this.markets[marketType].open.get(interval);
  }

  private largeTradeThreshold(): number {
    if (this.recentNotionals.length < 5) return this.largeTradeNotionalUsd;
    const sorted = [...this.recentNotionals].sort((a, b) => a - b);
    const rolling = percentileValue(sorted, this.largeTradePercentile);
    return Math.max(this.largeTradeNotionalUsd, rolling);
  }

  private pushNotional(notional: number): void {
    this.recentNotionals.push(notional);
    if (this.recentNotionals.length > this.rollingNotionalWindow) {
      this.recentNotionals.shift();
    }
  }

  private closeBucket(
    marketType: MarketType,
    market: MarketFlowState,
    open: OpenBucket,
  ): ClosedFlowBucket {
    const delta = open.buyVolume - open.sellVolume;
    const totalTradeCount = open.buyTradeCount + open.sellTradeCount;
    const aggressiveVolume = open.buyVolume + open.sellVolume;
    const tradeFrequency =
      open.intervalMs > 0 ? totalTradeCount / (open.intervalMs / 1000) : 0;
    const previous = market.previousFrequency.get(open.interval);
    const tradeFrequencyAcceleration =
      previous === undefined ? null : tradeFrequency - previous;
    market.previousFrequency.set(open.interval, tradeFrequency);

    const priceChange = open.closePrice - open.openPrice;
    const closed: ClosedFlowBucket = {
      marketType,
      interval: open.interval,
      bucketTimeMs: open.bucketTimeMs,
      openPrice: open.openPrice,
      closePrice: open.closePrice,
      buyVolume: open.buyVolume,
      sellVolume: open.sellVolume,
      buyNotional: open.buyNotional,
      sellNotional: open.sellNotional,
      delta,
      cumulativeDelta: market.cvd,
      buyTradeCount: open.buyTradeCount,
      sellTradeCount: open.sellTradeCount,
      totalTradeCount,
      meanTradeNotional: totalTradeCount > 0 ? open.notionalSum / totalTradeCount : 0,
      maxTradeNotional: open.maxTradeNotional,
      largeBuyNotional: open.largeBuyNotional,
      largeSellNotional: open.largeSellNotional,
      tradeFrequency,
      tradeFrequencyAcceleration,
      priceChange,
      priceImpactRatio: aggressiveVolume > 0 ? priceChange / aggressiveVolume : null,
    };

    market.closed.push(closed);
    // Cap closed history to avoid unbounded growth (keep ~1h of 1s buckets).
    if (market.closed.length > 4000) {
      market.closed.splice(0, market.closed.length - 4000);
    }
    market.open.delete(open.interval);
    return closed;
  }
}
