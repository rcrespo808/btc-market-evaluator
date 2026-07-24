import { ORDER_BOOK_STALE_THRESHOLD_MS } from './constants.js';
import type { BinanceDepthSnapshot, DepthDiffEvent, OrderBookFeatureSet, PriceLevel } from './types.js';

type SnapshotLoader = () => Promise<BinanceDepthSnapshot>;

export type OrderBookMarket = 'spot' | 'futures';

export class LocalOrderBook {
  private readonly bids = new Map<string, string>();
  private readonly asks = new Map<string, string>();
  private buffered: DepthDiffEvent[] = [];
  private lastUpdateId: number | null = null;
  private lastUpdatedAt: number | null = null;
  private syncing = false;
  private hasAppliedDiff = false;
  private resyncQueued = false;

  public constructor(
    private readonly snapshotLoader: SnapshotLoader,
    private readonly now: () => number = Date.now,
    /** Futures uses different first-event bridging rules than spot. */
    private readonly market: OrderBookMarket = 'spot',
  ) {}

  public get ready(): boolean { return this.lastUpdateId !== null && !this.syncing; }
  public get updateId(): number | null { return this.lastUpdateId; }

  public async synchronize(): Promise<void> {
    if (this.syncing) return;
    this.syncing = true;
    try {
      const snapshot = await this.snapshotLoader();
      this.bids.clear();
      this.asks.clear();
      this.applyLevels(this.bids, snapshot.bids);
      this.applyLevels(this.asks, snapshot.asks);
      this.lastUpdateId = snapshot.lastUpdateId;
      this.lastUpdatedAt = this.now();
      this.hasAppliedDiff = false;

      const buffered = this.buffered;
      this.buffered = [];
      const firstApplicable = buffered.findIndex((event) => this.isFirstApplicable(event, snapshot.lastUpdateId));
      if (firstApplicable === -1 && buffered.length > 0) {
        return;
      }
      for (const event of firstApplicable === -1 ? [] : buffered.slice(firstApplicable)) this.applySynchronized(event);
    } finally {
      this.syncing = false;
      this.resyncQueued = false;
    }
  }

  public async applyDiff(event: DepthDiffEvent): Promise<void> {
    if (this.lastUpdateId === null || this.syncing) {
      this.buffered.push(event);
      return;
    }
    this.applySynchronized(event);
  }

  private isFirstApplicable(event: DepthDiffEvent, snapshotLastUpdateId: number): boolean {
    if (this.market === 'futures') {
      // USD-M: first event must bridge the snapshot with U <= lastUpdateId AND u >= lastUpdateId
      return event.firstUpdateId <= snapshotLastUpdateId && event.finalUpdateId >= snapshotLastUpdateId;
    }
    // Spot: U <= lastUpdateId+1 AND u >= lastUpdateId+1
    return event.firstUpdateId <= snapshotLastUpdateId + 1 && event.finalUpdateId >= snapshotLastUpdateId + 1;
  }

  public snapshot(limit = 1_000): BinanceDepthSnapshot {
    return {
      lastUpdateId: this.lastUpdateId ?? 0,
      bids: this.sorted(this.bids, 'desc').slice(0, limit),
      asks: this.sorted(this.asks, 'asc').slice(0, limit),
    };
  }

  public isStale(staleAfterMs = ORDER_BOOK_STALE_THRESHOLD_MS): boolean {
    return this.lastUpdatedAt === null || this.now() - this.lastUpdatedAt > staleAfterMs;
  }

  private applySynchronized(event: DepthDiffEvent): void {
    if (this.lastUpdateId === null) return;
    if (event.finalUpdateId < this.lastUpdateId) return;
    if (event.finalUpdateId === this.lastUpdateId) return;

    let valid = false;
    if (!this.hasAppliedDiff) {
      valid = this.isFirstApplicable(event, this.lastUpdateId);
    } else if (event.previousFinalUpdateId !== undefined) {
      // Futures (and newer spot) events carry `pu` — must equal prior `u`
      valid = event.previousFinalUpdateId === this.lastUpdateId;
    } else {
      valid = event.firstUpdateId === this.lastUpdateId + 1;
    }

    if (!valid) {
      void this.resync();
      return;
    }
    this.applyLevels(this.bids, event.bids);
    this.applyLevels(this.asks, event.asks);
    this.lastUpdateId = event.finalUpdateId;
    this.lastUpdatedAt = this.now();
    this.hasAppliedDiff = true;
  }

  private async resync(): Promise<void> {
    if (this.resyncQueued || this.syncing) {
      this.resyncQueued = true;
      return;
    }
    this.resyncQueued = true;
    this.lastUpdateId = null;
    this.hasAppliedDiff = false;
    await this.synchronize();
  }

  private applyLevels(target: Map<string, string>, levels: readonly PriceLevel[]): void {
    for (const { price, quantity } of levels) {
      if (Number(quantity) === 0) target.delete(price);
      else target.set(price, quantity);
    }
  }

  private sorted(levels: Map<string, string>, direction: 'asc' | 'desc'): PriceLevel[] {
    return [...levels].map(([price, quantity]) => ({ price, quantity }))
      .sort((a, b) => direction === 'asc' ? Number(a.price) - Number(b.price) : Number(b.price) - Number(a.price));
  }
}

export class OrderBookFeatures {
  public static calculate(book: LocalOrderBook): OrderBookFeatureSet {
    const snapshot = book.snapshot();
    const bestBid = snapshot.bids[0] ?? null;
    const bestAsk = snapshot.asks[0] ?? null;
    if (!bestBid || !bestAsk) return this.empty(book);
    const bid = Number(bestBid.price);
    const ask = Number(bestAsk.price);
    const mid = (bid + ask) / 2;
    const spread = ask - bid;
    const bidDepth = this.depthWithin(snapshot.bids, mid, 'bid');
    const askDepth = this.depthWithin(snapshot.asks, mid, 'ask');
    const bid10 = Number(bidDepth['10']);
    const ask10 = Number(askDepth['10']);
    const total = bid10 + ask10;
    const imbalance = total === 0 ? null : (bid10 - ask10) / total;
    const bidWall = this.wall(snapshot.bids);
    const askWall = this.wall(snapshot.asks);
    return {
      bestBid, bestAsk, spread: String(spread), spreadBps: (spread / mid) * 10_000,
      bidDepth, askDepth, imbalance, nearestBidWall: bidWall, nearestAskWall: askWall,
      bookPressure: imbalance === null || Math.abs(imbalance) < 0.1 ? 'neutral' : imbalance > 0 ? 'buy' : 'sell',
      snapshotQuality: book.isStale() ? 'stale' : snapshot.bids.length < 5 || snapshot.asks.length < 5 ? 'degraded' : 'excellent',
    };
  }

  private static depthWithin(levels: readonly PriceLevel[], mid: number, side: 'bid' | 'ask'): Record<'5' | '10' | '25', string> {
    const thresholds = [5, 10, 25] as const;
    return Object.fromEntries(thresholds.map((bps) => {
      const included = levels.filter(({ price }) => {
        const distance = Math.abs(Number(price) - mid) / mid * 10_000;
        return distance <= bps && (side === 'bid' ? Number(price) <= mid : Number(price) >= mid);
      });
      return [String(bps), String(included.reduce((total, level) => total + Number(level.quantity), 0))];
    })) as Record<'5' | '10' | '25', string>;
  }

  private static wall(levels: readonly PriceLevel[]): PriceLevel | null {
    return levels.reduce<PriceLevel | null>((largest, level) =>
      largest === null || Number(level.quantity) > Number(largest.quantity) ? level : largest, null);
  }

  private static empty(book: LocalOrderBook): OrderBookFeatureSet {
    return {
      bestBid: null, bestAsk: null, spread: null, spreadBps: null,
      bidDepth: { '5': '0', '10': '0', '25': '0' }, askDepth: { '5': '0', '10': '0', '25': '0' },
      imbalance: null, nearestBidWall: null, nearestAskWall: null, bookPressure: 'neutral',
      snapshotQuality: book.isStale() ? 'stale' : 'empty',
    };
  }
}
