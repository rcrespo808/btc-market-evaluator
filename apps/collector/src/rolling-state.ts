import { randomUUID } from 'node:crypto';
import { EngineThresholds } from '@bme/config';
import {
  ENGINE_VERSION,
  FEATURE_VERSION,
  type DataQualityState,
  type MarketSnapshotReference,
  type MarketType,
  type OrderBookQuality,
} from '@bme/shared-types';
import type { ClosedFlowBucket, FlowInterval } from './flow-aggregator.js';
import type { ClosedLiquidationBucket, LiquidationInterval } from './liquidation-aggregator.js';

export type BookSummary = {
  bestBid: number | null;
  bestAsk: number | null;
  spreadBps: number | null;
  imbalance: number | null;
  quality: OrderBookQuality;
  updatedAtMs: number;
};

export type FlowWindowSummary = {
  interval: FlowInterval;
  delta: number;
  cumulativeDelta: number;
  buyNotional: number;
  sellNotional: number;
  tradeFrequency: number;
  bucketTimeMs: number;
};

export type LiquidationWindowSummary = {
  interval: LiquidationInterval;
  longLiquidationNotional: number;
  shortLiquidationNotional: number;
  velocity: number;
  exhaustionScore: number;
  bucketTimeMs: number;
};

export type RollingMarketStateOptions = {
  snapshotIdFactory?: () => string;
};

const clamp = (value: number, lower: number, upper: number) =>
  Math.min(upper, Math.max(lower, value));

function dataQualityStateFromScore(score: number): DataQualityState {
  const bands = EngineThresholds.dataQualityBands;
  if (score >= bands.excellent[0]) return 'excellent';
  if (score >= bands.good[0]) return 'good';
  if (score >= bands.degraded[0]) return 'degraded';
  if (score >= bands.poor[0]) return 'poor';
  return 'unusable';
}

/**
 * In-memory rolling market state used by the collector between persistence writes.
 */
export class RollingMarketState {
  private readonly snapshotIdFactory: () => string;

  spotCvd = 0;
  futuresCvd = 0;

  spotFlowWindows = new Map<FlowInterval, FlowWindowSummary>();
  futuresFlowWindows = new Map<FlowInterval, FlowWindowSummary>();
  liquidationWindows = new Map<LiquidationInterval, LiquidationWindowSummary>();

  spotBook: BookSummary | null = null;
  futuresBook: BookSummary | null = null;

  openInterest: number | null = null;
  openInterestNotional: number | null = null;
  fundingRate: number | null = null;
  basisBps: number | null = null;
  markPrice: number | null = null;
  spotPrice: number | null = null;
  futuresPrice: number | null = null;

  activeMarketEvaluationId: string | null = null;

  spotTradeDataAtMs: number | null = null;
  futuresTradeDataAtMs: number | null = null;
  spotBookDataAtMs: number | null = null;
  futuresBookDataAtMs: number | null = null;
  candleDataAtMs: number | null = null;
  openInterestDataAtMs: number | null = null;
  fundingDataAtMs: number | null = null;
  markPriceDataAtMs: number | null = null;

  dataQualityScore = 100;
  dataQualityState: DataQualityState = 'excellent';
  dataQualityReasons: string[] = [];

  constructor(options: RollingMarketStateOptions = {}) {
    this.snapshotIdFactory = options.snapshotIdFactory ?? (() => randomUUID());
  }

  applyClosedFlowBuckets(buckets: ClosedFlowBucket[]): void {
    for (const bucket of buckets) {
      const summary: FlowWindowSummary = {
        interval: bucket.interval,
        delta: bucket.delta,
        cumulativeDelta: bucket.cumulativeDelta,
        buyNotional: bucket.buyNotional,
        sellNotional: bucket.sellNotional,
        tradeFrequency: bucket.tradeFrequency,
        bucketTimeMs: bucket.bucketTimeMs,
      };
      if (bucket.marketType === 'spot') {
        this.spotFlowWindows.set(bucket.interval, summary);
        this.spotCvd = bucket.cumulativeDelta;
        this.spotTradeDataAtMs = Math.max(
          this.spotTradeDataAtMs ?? 0,
          bucket.bucketTimeMs + EngineThresholds.flowBucketIntervalsMs[bucket.interval],
        );
        if (bucket.closePrice > 0) this.spotPrice = bucket.closePrice;
      } else {
        this.futuresFlowWindows.set(bucket.interval, summary);
        this.futuresCvd = bucket.cumulativeDelta;
        this.futuresTradeDataAtMs = Math.max(
          this.futuresTradeDataAtMs ?? 0,
          bucket.bucketTimeMs + EngineThresholds.flowBucketIntervalsMs[bucket.interval],
        );
        if (bucket.closePrice > 0) this.futuresPrice = bucket.closePrice;
      }
    }
    this.recomputeBasis();
  }

  applyClosedLiquidationBuckets(buckets: ClosedLiquidationBucket[]): void {
    for (const bucket of buckets) {
      this.liquidationWindows.set(bucket.interval, {
        interval: bucket.interval,
        longLiquidationNotional: bucket.longLiquidationNotional,
        shortLiquidationNotional: bucket.shortLiquidationNotional,
        velocity: bucket.liquidationVelocity,
        exhaustionScore: bucket.exhaustionScore,
        bucketTimeMs: bucket.bucketTimeMs,
      });
    }
  }

  updateTradeTick(marketType: MarketType, price: number, atMs: number, cvd?: number): void {
    if (marketType === 'spot') {
      this.spotPrice = price;
      this.spotTradeDataAtMs = atMs;
      if (cvd !== undefined) this.spotCvd = cvd;
    } else {
      this.futuresPrice = price;
      this.futuresTradeDataAtMs = atMs;
      if (cvd !== undefined) this.futuresCvd = cvd;
    }
    this.recomputeBasis();
  }

  updateBook(marketType: MarketType, book: BookSummary): void {
    if (marketType === 'spot') {
      this.spotBook = book;
      this.spotBookDataAtMs = book.updatedAtMs;
    } else {
      this.futuresBook = book;
      this.futuresBookDataAtMs = book.updatedAtMs;
    }
  }

  updateOpenInterest(value: number, notional: number | null, atMs: number): void {
    this.openInterest = value;
    this.openInterestNotional = notional;
    this.openInterestDataAtMs = atMs;
  }

  updateFunding(rate: number, atMs: number): void {
    this.fundingRate = rate;
    this.fundingDataAtMs = atMs;
  }

  updateMarkPrice(mark: number, atMs: number, basisBps?: number | null): void {
    this.markPrice = mark;
    this.markPriceDataAtMs = atMs;
    if (basisBps !== undefined) this.basisBps = basisBps;
    else this.recomputeBasis();
  }

  updateCandleClose(atMs: number): void {
    this.candleDataAtMs = atMs;
  }

  setActiveMarketEvaluationId(id: string | null): void {
    this.activeMarketEvaluationId = id;
  }

  /**
   * Score freshness of each stream against EngineThresholds.maxDataAgeMs.
   * Missing streams contribute large penalties.
   */
  refreshDataQuality(nowMs: number = Date.now()): {
    score: number;
    state: DataQualityState;
    reasons: string[];
  } {
    const ages = EngineThresholds.maxDataAgeMs;
    const checks: Array<{ name: string; at: number | null; maxAge: number; weight: number }> = [
      { name: 'spot trades', at: this.spotTradeDataAtMs, maxAge: ages.trades, weight: 18 },
      { name: 'futures trades', at: this.futuresTradeDataAtMs, maxAge: ages.trades, weight: 18 },
      { name: 'spot order book', at: this.spotBookDataAtMs, maxAge: ages.orderBook, weight: 12 },
      {
        name: 'futures order book',
        at: this.futuresBookDataAtMs,
        maxAge: ages.orderBook,
        weight: 12,
      },
      { name: 'candles', at: this.candleDataAtMs, maxAge: ages.candles, weight: 10 },
      {
        name: 'open interest',
        at: this.openInterestDataAtMs,
        maxAge: ages.openInterest,
        weight: 12,
      },
      { name: 'funding', at: this.fundingDataAtMs, maxAge: ages.funding, weight: 8 },
      { name: 'mark price', at: this.markPriceDataAtMs, maxAge: ages.markPrice, weight: 10 },
    ];

    let score = 100;
    const reasons: string[] = [];
    for (const check of checks) {
      if (check.at === null) {
        score -= check.weight;
        reasons.push(`missing ${check.name}`);
        continue;
      }
      const age = nowMs - check.at;
      if (age > check.maxAge) {
        const over = age / check.maxAge;
        const penalty = clamp(check.weight * Math.min(over, 2), 0, check.weight);
        score -= penalty;
        reasons.push(`stale ${check.name}`);
      }
    }

    score = Math.round(clamp(score, 0, 100));
    this.dataQualityScore = score;
    this.dataQualityState = dataQualityStateFromScore(score);
    this.dataQualityReasons = reasons;
    return { score, state: this.dataQualityState, reasons };
  }

  toSnapshotReference(evaluatedAtMs: number = Date.now()): MarketSnapshotReference {
    this.refreshDataQuality(evaluatedAtMs);
    return {
      id: this.snapshotIdFactory(),
      evaluatedAt: new Date(evaluatedAtMs).toISOString(),
      spotTradeDataAt: this.toIso(this.spotTradeDataAtMs),
      futuresTradeDataAt: this.toIso(this.futuresTradeDataAtMs),
      spotBookDataAt: this.toIso(this.spotBookDataAtMs),
      futuresBookDataAt: this.toIso(this.futuresBookDataAtMs),
      candleDataAt: this.toIso(this.candleDataAtMs),
      openInterestDataAt: this.toIso(this.openInterestDataAtMs),
      fundingDataAt: this.toIso(this.fundingDataAtMs),
      markPriceDataAt: this.toIso(this.markPriceDataAtMs),
      dataQualityScore: this.dataQualityScore,
      dataQualityState: this.dataQualityState,
      engineVersion: ENGINE_VERSION,
      featureVersion: FEATURE_VERSION,
    };
  }

  private recomputeBasis(): void {
    if (this.spotPrice && this.spotPrice > 0 && this.futuresPrice) {
      this.basisBps = ((this.futuresPrice - this.spotPrice) / this.spotPrice) * 10_000;
    } else if (this.spotPrice && this.spotPrice > 0 && this.markPrice) {
      this.basisBps = ((this.markPrice - this.spotPrice) / this.spotPrice) * 10_000;
    }
  }

  private toIso(ms: number | null): string | null {
    return ms === null ? null : new Date(ms).toISOString();
  }
}
