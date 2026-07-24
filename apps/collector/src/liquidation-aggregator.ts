import { EngineThresholds } from '@bme/config';

export type LiquidationTick = {
  eventTimeMs: number;
  side: 'BUY' | 'SELL'; // Binance: SELL = long liquidation, BUY = short liquidation
  price: number;
  quantity: number;
  notional: number;
};

export type LiquidationInterval = keyof typeof EngineThresholds.liquidationBucketIntervalsMs;

export type LiquidationContext = {
  /** Reference mark/last price for distance_from_price. */
  referencePrice?: number | null;
  /** Price after the liquidation window for recovery measurement. */
  recoveryPrice?: number | null;
  /** Open-interest change over the bucket (negative = reduction). */
  oiChange?: number | null;
};

export type ClosedLiquidationBucket = {
  interval: LiquidationInterval;
  bucketTimeMs: number;
  longLiquidationNotional: number;
  shortLiquidationNotional: number;
  liquidationCount: number;
  liquidationVelocity: number;
  liquidationAcceleration: number | null;
  rollingPercentile: number | null;
  longShortImbalance: number;
  cascadeIntensity: number;
  distanceFromPrice: number | null;
  priceRecovery: number | null;
  oiReduction: number | null;
  exhaustionScore: number;
};

export type LiquidationAggregatorOptions = {
  rollingNotionalWindow?: number;
};

type OpenLiquidationBucket = {
  interval: LiquidationInterval;
  intervalMs: number;
  bucketTimeMs: number;
  longLiquidationNotional: number;
  shortLiquidationNotional: number;
  liquidationCount: number;
  notionalSum: number;
  /** Volume-weighted price of liquidations. */
  weightedPriceSum: number;
  firstPrice: number | null;
  context: LiquidationContext;
};

const LIQ_INTERVALS = Object.keys(
  EngineThresholds.liquidationBucketIntervalsMs,
) as LiquidationInterval[];

function bucketStart(timeMs: number, intervalMs: number): number {
  return Math.floor(timeMs / intervalMs) * intervalMs;
}

function percentileRank(values: number[], value: number): number | null {
  if (!values.length) return null;
  return (values.filter((item) => item <= value).length / values.length) * 100;
}

/** Notional per second over the bucket duration. */
export function liquidationVelocity(totalNotional: number, durationMs: number): number {
  if (durationMs <= 0) return 0;
  return totalNotional / (durationMs / 1000);
}

/**
 * Cascade intensity: high when large notional arrives quickly with many events.
 * Bounded roughly to [0, ∞); callers may clamp for scoring.
 */
export function cascadeIntensity(input: {
  totalNotional: number;
  velocity: number;
  count: number;
  durationMs: number;
}): number {
  if (input.durationMs <= 0 || input.count === 0) return 0;
  const density = input.count / (input.durationMs / 1000);
  return Math.sqrt(Math.max(0, input.velocity) * density) * Math.log1p(input.totalNotional);
}

/**
 * Exhaustion score in [0, 100]: elevated when velocity/percentile are high,
 * OI drops, and price begins recovering against the liquidation direction.
 */
export function liquidationExhaustionScore(input: {
  velocity: number;
  acceleration: number | null;
  rollingPercentile: number | null;
  oiReduction: number | null;
  priceRecovery: number | null;
  cascadeIntensity: number;
}): number {
  let score = 0;
  if (input.rollingPercentile !== null) {
    score += Math.min(40, Math.max(0, input.rollingPercentile - 50) * 0.8);
  }
  score += Math.min(20, Math.log1p(Math.max(0, input.velocity)) * 2);
  if (input.acceleration !== null && input.acceleration < 0) {
    // Decelerating cascade after a spike → exhaustion signal
    score += Math.min(15, Math.abs(input.acceleration) * 0.01);
  }
  if (input.oiReduction !== null && input.oiReduction > 0) {
    score += Math.min(15, input.oiReduction * 100);
  }
  if (input.priceRecovery !== null && input.priceRecovery > 0) {
    score += Math.min(10, input.priceRecovery * 500);
  }
  score += Math.min(10, Math.log1p(Math.max(0, input.cascadeIntensity)));
  return Math.min(100, Math.max(0, score));
}

/**
 * Aggregates forced liquidation ticks into fixed-interval buckets.
 */
export class LiquidationBucketAggregator {
  private readonly rollingNotionalWindow: number;
  private readonly open = new Map<LiquidationInterval, OpenLiquidationBucket>();
  private readonly previousVelocity = new Map<LiquidationInterval, number>();
  private readonly recentBucketNotionals: number[] = [];
  private readonly closed: ClosedLiquidationBucket[] = [];

  constructor(options: LiquidationAggregatorOptions = {}) {
    this.rollingNotionalWindow = options.rollingNotionalWindow ?? 200;
  }

  onLiquidation(
    tick: LiquidationTick,
    context: LiquidationContext = {},
  ): ClosedLiquidationBucket[] {
    const closed: ClosedLiquidationBucket[] = [];

    for (const interval of LIQ_INTERVALS) {
      const intervalMs = EngineThresholds.liquidationBucketIntervalsMs[interval];
      const start = bucketStart(tick.eventTimeMs, intervalMs);
      let open = this.open.get(interval);

      if (open && tick.eventTimeMs < open.bucketTimeMs) continue;

      if (!open || start > open.bucketTimeMs) {
        if (open) closed.push(this.closeBucket(open));
        open = {
          interval,
          intervalMs,
          bucketTimeMs: start,
          longLiquidationNotional: 0,
          shortLiquidationNotional: 0,
          liquidationCount: 0,
          notionalSum: 0,
          weightedPriceSum: 0,
          firstPrice: tick.price,
          context: { ...context },
        };
        this.open.set(interval, open);
      }

      open.context = { ...open.context, ...context };
      open.liquidationCount += 1;
      open.notionalSum += tick.notional;
      open.weightedPriceSum += tick.price * tick.notional;
      if (open.firstPrice === null) open.firstPrice = tick.price;

      // Binance forceOrder: SELL = long liquidation, BUY = short liquidation
      if (tick.side === 'SELL') open.longLiquidationNotional += tick.notional;
      else open.shortLiquidationNotional += tick.notional;
    }

    return closed;
  }

  flush(nowMs: number): ClosedLiquidationBucket[] {
    const closed: ClosedLiquidationBucket[] = [];
    for (const interval of LIQ_INTERVALS) {
      const open = this.open.get(interval);
      if (!open) continue;
      if (nowMs >= open.bucketTimeMs + open.intervalMs) {
        closed.push(this.closeBucket(open));
      }
    }
    return closed;
  }

  getClosedBuckets(): readonly ClosedLiquidationBucket[] {
    return this.closed;
  }

  private closeBucket(open: OpenLiquidationBucket): ClosedLiquidationBucket {
    const totalNotional = open.longLiquidationNotional + open.shortLiquidationNotional;
    const velocity = liquidationVelocity(totalNotional, open.intervalMs);
    const previous = this.previousVelocity.get(open.interval);
    const acceleration = previous === undefined ? null : velocity - previous;
    this.previousVelocity.set(open.interval, velocity);

    this.recentBucketNotionals.push(totalNotional);
    if (this.recentBucketNotionals.length > this.rollingNotionalWindow) {
      this.recentBucketNotionals.shift();
    }
    const rolling = percentileRank(this.recentBucketNotionals, totalNotional);

    const longShortImbalance =
      totalNotional > 0
        ? (open.longLiquidationNotional - open.shortLiquidationNotional) / totalNotional
        : 0;

    const intensity = cascadeIntensity({
      totalNotional,
      velocity,
      count: open.liquidationCount,
      durationMs: open.intervalMs,
    });

    const avgLiqPrice =
      totalNotional > 0 ? open.weightedPriceSum / totalNotional : open.firstPrice;
    const ref = open.context.referencePrice ?? null;
    const distanceFromPrice =
      ref !== null && ref !== 0 && avgLiqPrice !== null
        ? (avgLiqPrice - ref) / ref
        : null;

    const recoveryPrice = open.context.recoveryPrice ?? null;
    let priceRecovery: number | null = null;
    if (
      recoveryPrice !== null &&
      open.firstPrice !== null &&
      open.firstPrice !== 0 &&
      totalNotional > 0
    ) {
      // Recovery against the dominant liquidation side:
      // long liqs (SELL) → recovery is bounce up; short liqs (BUY) → recovery is fade down.
      const dominantLong = open.longLiquidationNotional >= open.shortLiquidationNotional;
      const move = (recoveryPrice - open.firstPrice) / open.firstPrice;
      priceRecovery = dominantLong ? Math.max(0, move) : Math.max(0, -move);
    }

    const oiChange = open.context.oiChange ?? null;
    const oiReduction = oiChange !== null ? Math.max(0, -oiChange) : null;

    const exhaustionScore = liquidationExhaustionScore({
      velocity,
      acceleration,
      rollingPercentile: rolling,
      oiReduction,
      priceRecovery,
      cascadeIntensity: intensity,
    });

    const closed: ClosedLiquidationBucket = {
      interval: open.interval,
      bucketTimeMs: open.bucketTimeMs,
      longLiquidationNotional: open.longLiquidationNotional,
      shortLiquidationNotional: open.shortLiquidationNotional,
      liquidationCount: open.liquidationCount,
      liquidationVelocity: velocity,
      liquidationAcceleration: acceleration,
      rollingPercentile: rolling,
      longShortImbalance,
      cascadeIntensity: intensity,
      distanceFromPrice,
      priceRecovery,
      oiReduction,
      exhaustionScore,
    };

    this.closed.push(closed);
    if (this.closed.length > 2000) this.closed.splice(0, this.closed.length - 2000);
    this.open.delete(open.interval);
    return closed;
  }
}
