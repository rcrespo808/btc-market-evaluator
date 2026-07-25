import { setTimeout as delay } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { loadConfig, EngineThresholds } from '@bme/config';
import {
  BinanceFuturesRestClient,
  BinanceFuturesWebSocketClient,
  BinanceSpotRestClient,
  BinanceSpotWebSocketClient,
  LocalOrderBook,
  OrderBookFeatures,
  type BinanceKline,
  type BinanceNormalizedEvent,
  type BinanceOpenInterest,
  type BinancePremiumIndex,
  type DepthDiffEvent,
  type OrderBookFeatureSet,
} from '@bme/binance-connectors';
import {
  candles,
  collectorHealth,
  createDb,
  derivativesSnapshots,
  fundingRates,
  instruments,
  liquidationBuckets,
  liquidationEvents,
  openInterestSnapshots,
  orderBookFeatures,
  rawTrades,
  tradeFlowBuckets,
  type Database,
} from '@bme/database';
import { createPriceKinematicsState, updatePriceKinematics, type PriceKinematicsState } from '@bme/market-engine';
import { createEnvelope, EventBus, type MarketType } from '@bme/shared-types';
import { classifyAggressor, FlowBucketAggregator, type ClosedFlowBucket } from './flow-aggregator.js';
import { runMarketEvaluation } from './evaluation-runner.js';
import { LiquidationBucketAggregator, type ClosedLiquidationBucket } from './liquidation-aggregator.js';
import { log } from './log.js';
import { NotificationEngine } from './notification-engine.js';
import { notifyChannel } from './notify.js';
import { updateOpenOutcomes } from './outcome-tracker.js';
import { RollingMarketState } from './rolling-state.js';
import { TradeMonitor } from './trade-monitor.js';

const SYMBOL = 'BTCUSDT';
const EVENT_STALE_MS = 30_000;
const CANDLE_POLL_INTERVAL_MS = 15_000;
const BUCKET_FLUSH_INTERVAL_MS = 1_000;
const HEALTH_WRITE_INTERVAL_MS = 10_000;
const CASCADE_VELOCITY_USD_PER_SEC = 250_000;
const CASCADE_EXHAUSTION_SCORE = 40;
/** Reasons that must evaluate immediately regardless of the event-driven throttle. */
const IMMEDIATE_EVALUATION_REASONS = new Set(['startup', 'scheduled', 'liquidation_cascade']);

const STREAM_NAMES = [
  'spot_trades',
  'futures_trades',
  'liquidations',
  'spot_book',
  'futures_book',
  'mark',
  'oi',
] as const;
type StreamName = (typeof STREAM_NAMES)[number];

type StreamState = {
  connected: boolean;
  lastEventAt?: number;
  lastWriteAt?: number;
  error?: string;
  reconnectCount: number;
  gapCount: number;
};

type CollectorMetrics = {
  tradesReceived: number;
  liquidationsReceived: number;
  bookRebuilds: number;
  gaps: number;
  bucketsWritten: number;
  evaluationsRun: number;
  notificationsCreated: number;
  notificationsDeduped: number;
  lastEvaluationLatencyMs: number | null;
};

type AggTradePayload = {
  a?: number;
  t?: number;
  p: string;
  q: string;
  f?: number;
  l?: number;
  T: number;
  m: boolean;
};
type DepthUpdatePayload = {
  E?: number;
  s?: string;
  U: number;
  u: number;
  pu?: number;
  b: [string, string][];
  a: [string, string][];
};
type ForceOrderPayload = {
  e?: string;
  E?: number;
  o?: { s: string; S: 'BUY' | 'SELL'; q: string; p: string; ap: string; T: number };
  // `!forceOrder@arr` sometimes delivers the order object at the top level.
  s?: string;
  S?: 'BUY' | 'SELL';
  q?: string;
  p?: string;
  ap?: string;
  T?: number;
};
type MarkPricePayload = { E?: number; p: string; i?: string; r?: string; T?: number };
type BookTickerPayload = { E?: number; s?: string; b: string; a: string; B?: string; A?: string; T?: number };

/** Map stream-name fragments (e.g. markPrice@1s → markPrice) onto payload event types. */
function normalizeEventType(eventType: string): string {
  if (eventType === 'markPrice' || eventType.startsWith('markPrice@')) return 'markPriceUpdate';
  if (eventType === 'depth' || eventType.startsWith('depth@')) return 'depthUpdate';
  if (eventType === 'trade') return 'aggTrade';
  if (eventType === 'bookTicker') return 'bookTicker';
  return eventType;
}

function emptyStreamState(): StreamState {
  return { connected: false, reconnectCount: 0, gapCount: 0 };
}

/**
 * Real-time Binance collector: WebSocket ingestion → EventBus → aggregators/rolling state →
 * persistence → debounced market + trade evaluation → pg_notify. REST polling covers OI,
 * funding, higher-timeframe candles, and startup/reconnect reconciliation.
 */
export class BinanceCollector {
  // Resolved per-instance (not at module load) so demo-mode tests can set `DEMO_MODE`
  // right before constructing a collector without requiring a real Postgres connection.
  private readonly config = loadConfig();
  // In demo mode we never touch Postgres; leaving `db` undefined lets every downstream
  // `if (!this.db) return;` guard short-circuit instead of opening a real connection.
  private readonly db: Database | undefined = this.config.DEMO_MODE ? undefined : createDb(this.config.DATABASE_URL);

  private readonly eventBus = new EventBus();
  private readonly flowAggregator = new FlowBucketAggregator({
    largeTradeNotionalUsd: this.config.LARGE_TRADE_NOTIONAL_USD,
    largeTradePercentile: this.config.LARGE_TRADE_PERCENTILE,
  });
  private readonly liquidationAggregator = new LiquidationBucketAggregator();
  private readonly rollingState = new RollingMarketState();
  private readonly notificationEngine = new NotificationEngine(this.db);
  private readonly tradeMonitor = new TradeMonitor(this.db, this.notificationEngine);

  private readonly spotRest = new BinanceSpotRestClient({ baseUrl: this.config.BINANCE_SPOT_REST_URL });
  private readonly futuresRest = new BinanceFuturesRestClient({ baseUrl: this.config.BINANCE_FUTURES_REST_URL });
  private readonly spotBook = new LocalOrderBook(() => this.spotRest.depth(SYMBOL, 1000), Date.now, 'spot');
  private readonly futuresBook = new LocalOrderBook(() => this.futuresRest.depth(SYMBOL, 1000), Date.now, 'futures');
  private spotWs: BinanceSpotWebSocketClient | null = null;
  private futuresWs: BinanceFuturesWebSocketClient | null = null;
  private spotEverConnected = false;
  private futuresEverConnected = false;

  private readonly streams: Record<StreamName, StreamState> = Object.fromEntries(
    STREAM_NAMES.map((name) => [name, emptyStreamState()]),
  ) as Record<StreamName, StreamState>;
  private readonly metrics: CollectorMetrics = {
    tradesReceived: 0,
    liquidationsReceived: 0,
    bookRebuilds: 0,
    gaps: 0,
    bucketsWritten: 0,
    evaluationsRun: 0,
    notificationsCreated: 0,
    notificationsDeduped: 0,
    lastEvaluationLatencyMs: null,
  };

  private readonly spotPriceKinematics: PriceKinematicsState = createPriceKinematicsState();
  private readonly futuresPriceKinematics: PriceKinematicsState = createPriceKinematicsState();
  private readonly previousBookFeatures: Record<MarketType, OrderBookFeatureSet | null> = {
    spot: null,
    futures: null,
  };
  private readonly bidWallPersistence: Record<MarketType, number> = { spot: 0, futures: 0 };
  private readonly askWallPersistence: Record<MarketType, number> = { spot: 0, futures: 0 };

  private timerHandles: NodeJS.Timeout[] = [];
  private stopping = false;
  private lastEvaluationAt = 0;
  private lastEvalSpotPrice: number | null = null;
  private spotInstrumentId: number | undefined;
  private futuresInstrumentId: number | undefined;
  private dbHealthy = false;
  private clockDriftMs: number | undefined;
  private previousOiValue: number | null = null;
  private lastOiValue: number | null = null;

  async start() {
    if (this.config.DEMO_MODE) {
      for (const name of STREAM_NAMES) {
        this.streams[name] = { connected: true, lastEventAt: Date.now(), reconnectCount: 0, gapCount: 0 };
      }
      this.dbHealthy = true;
      log('info', 'demo collector started');
      return;
    }

    await this.ensureInstrument();

    this.spotWs = new BinanceSpotWebSocketClient();
    this.futuresWs = new BinanceFuturesWebSocketClient();
    this.wireWebSocketClient(this.spotWs, 'spot');
    this.wireWebSocketClient(this.futuresWs, 'futures');

    // Binance local-book sequence: open WS + buffer, THEN fetch REST snapshot.
    this.spotWs.aggTrade(SYMBOL);
    this.spotWs.depth(SYMBOL);
    // Prefer `@trade` on futures — `@aggTrade` is silent on some network paths.
    this.futuresWs.trade(SYMBOL);
    this.futuresWs.depth(SYMBOL);
    this.futuresWs.bookTicker(SYMBOL);
    this.futuresWs.markPrice(SYMBOL, '1s');
    this.futuresWs.forceOrder(SYMBOL);
    this.futuresWs.allForceOrders();
    this.spotWs.start();
    this.futuresWs.start();

    await this.initialRestSync();
    await this.requestReevaluation('startup');

    this.timerHandles = [
      setInterval(() => void this.pollOpenInterestAndFunding(), this.config.OPEN_INTEREST_POLL_INTERVAL_MS),
      setInterval(() => void this.pollCandles(), CANDLE_POLL_INTERVAL_MS),
      setInterval(() => void this.captureBookFeatures(), this.config.ORDER_BOOK_SNAPSHOT_INTERVAL_MS),
      setInterval(() => this.flushAggregators(), BUCKET_FLUSH_INTERVAL_MS),
      setInterval(() => void this.runScheduledEvaluation(), this.config.EVALUATION_INTERVAL_MS),
      setInterval(() => void this.writeHealth(), HEALTH_WRITE_INTERVAL_MS),
      setInterval(() => void this.cleanupRetention(), 24 * 60 * 60 * 1_000),
    ];
    log('info', 'binance realtime collectors started', { symbol: SYMBOL });
  }

  async stop() {
    this.stopping = true;
    this.timerHandles.forEach(clearInterval);
    this.timerHandles = [];
    await Promise.all([this.spotWs?.shutdown(), this.futuresWs?.shutdown()]);
    await this.writeHealth();
    log('info', 'collector stopped');
  }

  health() {
    const now = Date.now();
    const fresh = (name: StreamName, maxAgeMs = EVENT_STALE_MS) => {
      const state = this.streams[name];
      return state.connected && state.lastEventAt !== undefined && now - state.lastEventAt < maxAgeMs;
    };
    const spotTradesFresh = fresh('spot_trades');
    const futuresTradesFresh = fresh('futures_trades');
    const spotBookFresh = fresh('spot_book', Math.max(EVENT_STALE_MS, this.config.ORDER_BOOK_SNAPSHOT_INTERVAL_MS * 5));
    const futuresBookFresh = fresh(
      'futures_book',
      Math.max(EVENT_STALE_MS, this.config.ORDER_BOOK_SNAPSHOT_INTERVAL_MS * 5),
    );
    const markFresh = fresh('mark', Math.max(EVENT_STALE_MS, this.config.OPEN_INTEREST_POLL_INTERVAL_MS * 2));
    const oiFresh = fresh('oi', Math.max(EVENT_STALE_MS, this.config.OPEN_INTEREST_POLL_INTERVAL_MS * 2));
    const clockHealthy = this.clockDriftMs === undefined || Math.abs(this.clockDriftMs) < 15_000;
    const dataQuality = this.rollingState.refreshDataQuality(now);
    return {
      live: !this.stopping,
      ready:
        this.config.DEMO_MODE ||
        (spotTradesFresh &&
          futuresTradesFresh &&
          spotBookFresh &&
          futuresBookFresh &&
          markFresh &&
          oiFresh &&
          this.dbHealthy &&
          clockHealthy),
      demo: this.config.DEMO_MODE,
      database: this.dbHealthy,
      clockDriftMs: this.clockDriftMs,
      streams: this.streams,
      bookSynced: spotBookFresh && futuresBookFresh,
      dataQuality,
      metrics: this.metrics,
    };
  }

  async requestReevaluation(reason: string) {
    const now = Date.now();
    const throttleMs = IMMEDIATE_EVALUATION_REASONS.has(reason) ? 0 : EngineThresholds.eventEvalThrottleMs;
    if (now - this.lastEvaluationAt < throttleMs) return;
    this.lastEvaluationAt = now;
    if (!this.db || !this.spotInstrumentId || !this.futuresInstrumentId) return;

    const startedAt = Date.now();
    try {
      await this.refreshEvaluationCandles();

      const snapshotReference = this.rollingState.toSnapshotReference(now);
      const spotDelta = this.flowAggregator.getDelta(60_000, 'spot', now);
      const futuresDelta = this.flowAggregator.getDelta(60_000, 'futures', now);
      const spotCvd = this.flowAggregator.getCvd('spot');
      const futuresCvd = this.flowAggregator.getCvd('futures');
      const currentSpotPrice = this.rollingState.spotPrice;
      const priceChange =
        currentSpotPrice !== null && this.lastEvalSpotPrice !== null
          ? currentSpotPrice - this.lastEvalSpotPrice
          : 0;
      const divergence = this.flowAggregator.classifyDivergence(spotDelta, futuresDelta, priceChange);
      this.lastEvalSpotPrice = currentSpotPrice;

      const result = await runMarketEvaluation(this.db, {
        spotInstrumentId: this.spotInstrumentId,
        futuresInstrumentId: this.futuresInstrumentId,
        reason,
        now,
        snapshotReference,
        flow: { spotCvd, futuresCvd, spotDelta, futuresDelta, divergence },
      });
      await updateOpenOutcomes(this.db, this.spotInstrumentId);

      if (!result) {
        log('warn', 'market evaluation skipped', { reason });
        return;
      }
      this.metrics.evaluationsRun += 1;
      this.metrics.lastEvaluationLatencyMs = Date.now() - startedAt;

      const summary = await this.tradeMonitor.evaluateActiveTrades({
        marketState: result.state,
        features: result.features,
        marketSnapshotId: result.marketSnapshotId,
        evaluatedAt: now,
        reason,
        spotPrice: this.rollingState.spotPrice,
        futuresPrice: this.rollingState.futuresPrice,
        markPrice: this.rollingState.markPrice,
        spotDelta,
        futuresDelta,
        spotCvd,
        futuresCvd,
        divergence,
        fundingPercentile: result.features.fundingPercentile,
        oiChangePercent: result.features.oiChangePercent,
        basisBps: result.features.basisBps,
        liquidationState: this.classifyLiquidationState(),
        temperature: result.state.volatilityState,
        atrPercentile: null,
        realizedVol: result.features.realizedVolatility,
        priceVelocity: this.spotPriceKinematics.velocity,
        dataQualityScore: snapshotReference.dataQualityScore,
        dataQualityState: snapshotReference.dataQualityState,
      });

      const notificationMetrics = this.notificationEngine.getMetrics();
      this.metrics.notificationsCreated = notificationMetrics.created;
      this.metrics.notificationsDeduped = notificationMetrics.deduped;

      if (summary.evaluated) log('info', 'trade monitor evaluation summary', summary);
    } catch (error) {
      log('error', 'market evaluation failed', {
        reason,
        error: error instanceof Error ? error.message : 'unknown evaluation error',
      });
    }
  }

  private async ensureInstrument() {
    if (!this.db) return;
    const existing = await this.db
      .select({ id: instruments.id, marketType: instruments.marketType })
      .from(instruments)
      .where(eq(instruments.symbol, SYMBOL))
      .limit(2);
    this.spotInstrumentId = existing.find((item) => item.marketType === 'spot')?.id;
    this.futuresInstrumentId = existing.find((item) => item.marketType === 'futures')?.id;
    if (!this.spotInstrumentId) {
      const [inserted] = await this.db
        .insert(instruments)
        .values({ symbol: SYMBOL, baseAsset: 'BTC', quoteAsset: 'USDT', marketType: 'spot' })
        .returning({ id: instruments.id });
      this.spotInstrumentId = inserted?.id;
    }
    if (!this.futuresInstrumentId) {
      const [inserted] = await this.db
        .insert(instruments)
        .values({ symbol: SYMBOL, baseAsset: 'BTC', quoteAsset: 'USDT', marketType: 'futures' })
        .returning({ id: instruments.id });
      this.futuresInstrumentId = inserted?.id;
    }
    this.dbHealthy = this.spotInstrumentId !== undefined && this.futuresInstrumentId !== undefined;
  }

  private async initialRestSync() {
    await Promise.all([
      this.pollCandles(),
      this.pollOpenInterestAndFunding(),
      this.syncOrderBook('spot'),
      this.syncOrderBook('futures'),
      this.refreshEvaluationCandles(),
    ]);
  }

  private async syncOrderBook(marketType: MarketType) {
    const book = marketType === 'spot' ? this.spotBook : this.futuresBook;
    const stream = marketType === 'spot' ? 'spot_book' : 'futures_book';
    try {
      await book.synchronize();
      this.metrics.bookRebuilds += 1;
      this.markStream(stream);
    } catch (error) {
      this.markError(stream, error);
    }
  }

  // --- WebSocket wiring -----------------------------------------------------------------

  private wireWebSocketClient(
    client: BinanceSpotWebSocketClient | BinanceFuturesWebSocketClient,
    marketType: MarketType,
  ) {
    client.on('event', (event: BinanceNormalizedEvent) => {
      void this.handleWsEvent(marketType, event).catch((error) => {
        log('warn', 'websocket event handler failed', {
          marketType,
          eventType: event.eventType,
          error: error instanceof Error ? error.message : 'unknown error',
        });
      });
    });
    client.on('connected', () => {
      const everConnectedBefore = marketType === 'spot' ? this.spotEverConnected : this.futuresEverConnected;
      if (marketType === 'spot') this.spotEverConnected = true;
      else this.futuresEverConnected = true;
      if (everConnectedBefore) void this.handleReconnect(marketType);
      log('info', 'websocket connected', { marketType });
    });
    client.on('disconnected', () => {
      const affected: StreamName[] =
        marketType === 'spot' ? ['spot_trades', 'spot_book'] : ['futures_trades', 'futures_book', 'mark', 'liquidations'];
      for (const name of affected) {
        this.streams[name] = {
          ...this.streams[name],
          connected: false,
          reconnectCount: this.streams[name].reconnectCount + 1,
        };
      }
      log('warn', 'websocket disconnected; reconnect scheduled', { marketType });
    });
    client.on('websocketError', (error: Error) => {
      log('warn', 'websocket error', { marketType, error: error.message });
    });
    client.on('parseError', (error: unknown) => {
      log('warn', 'websocket parse error', {
        marketType,
        error: error instanceof Error ? error.message : 'unknown parse error',
      });
    });
  }

  /** Never fabricate missing data: rebuild the book and reconcile candles from REST after a drop. */
  private async handleReconnect(marketType: MarketType) {
    log('warn', 'reconnected after drop; resynchronizing book and candles', { marketType });
    const book = marketType === 'spot' ? this.spotBook : this.futuresBook;
    const bookStream = marketType === 'spot' ? 'spot_book' : 'futures_book';
    try {
      await book.synchronize();
      this.metrics.bookRebuilds += 1;
    } catch (error) {
      this.markError(bookStream, error);
    }
    try {
      await this.reconcileCandles(marketType);
    } catch (error) {
      log('warn', 'candle reconciliation after reconnect failed', {
        marketType,
        error: error instanceof Error ? error.message : 'unknown error',
      });
    }
    await this.writeHealth({ degradedWindow: true, marketType });
  }

  private async handleWsEvent(marketType: MarketType, event: BinanceNormalizedEvent) {
    const eventType = normalizeEventType(event.eventType);
    switch (eventType) {
      case 'aggTrade':
        await this.handleAggTrade(marketType, event);
        break;
      case 'depthUpdate':
        await this.handleDepthDiff(marketType, event);
        break;
      case 'forceOrder':
        if (marketType === 'futures') await this.handleForceOrder(event);
        break;
      case 'markPriceUpdate':
        if (marketType === 'futures') await this.handleMarkPrice(event);
        break;
      case 'bookTicker':
        if (marketType === 'futures') await this.handleBookTicker(event);
        break;
      default:
        break;
    }
  }

  // --- Trade flow -------------------------------------------------------------------------

  private async handleAggTrade(marketType: MarketType, event: BinanceNormalizedEvent) {
    const payload = event.payload as AggTradePayload;
    const price = Number(payload.p);
    const quantity = Number(payload.q);
    if (!Number.isFinite(price) || !Number.isFinite(quantity) || (payload.a == null && payload.t == null)) {
      throw new Error(`invalid aggTrade payload for ${marketType}`);
    }
    const notional = price * quantity;
    const buyerMaker = Boolean(payload.m);
    const aggressorSide = classifyAggressor(buyerMaker);
    const tradeTimeMs = Number(payload.T ?? event.exchangeTimestamp);
    const tradeId = payload.a ?? payload.t!;
    const instrumentId = marketType === 'spot' ? this.spotInstrumentId : this.futuresInstrumentId;

    // Mark stream freshness before persistence so a DB hiccup doesn't leave health dark.
    this.markStream(marketType === 'spot' ? 'spot_trades' : 'futures_trades');
    this.metrics.tradesReceived += 1;

    if (this.config.ENABLE_RAW_TRADE_STORAGE && this.db && instrumentId) {
      await this.db
        .insert(rawTrades)
        .values({
          instrumentId,
          aggregateTradeId: BigInt(tradeId),
          tradeTime: new Date(tradeTimeMs),
          price: String(price),
          quantity: String(quantity),
          notional: String(notional),
          buyerMaker,
          aggressorSide,
          connectionId: event.connectionId,
        })
        .onConflictDoNothing();
    }

    await this.eventBus.emit(
      createEnvelope({
        type: marketType === 'spot' ? 'SpotTradeReceived' : 'FuturesTradeReceived',
        marketType,
        exchangeTimestamp: new Date(event.exchangeTimestamp).toISOString(),
        receivedTimestamp: new Date(event.receivedTimestamp).toISOString(),
        connectionId: event.connectionId,
        payload: {
          aggregateTradeId: tradeId,
          price: String(price),
          quantity: String(quantity),
          notional: String(notional),
          buyerMaker,
          aggressorSide,
        },
      }),
    );

    const closedBuckets = this.flowAggregator.onTrade({
      marketType,
      aggregateTradeId: tradeId,
      tradeTimeMs,
      price,
      quantity,
      notional,
      buyerMaker,
      aggressorSide,
    });
    if (closedBuckets.length) await this.persistFlowBuckets(closedBuckets);

    const kinematics = marketType === 'spot' ? this.spotPriceKinematics : this.futuresPriceKinematics;
    updatePriceKinematics(kinematics, price, tradeTimeMs);
    this.rollingState.updateTradeTick(marketType, price, tradeTimeMs, this.flowAggregator.getCvd(marketType));

    const oneSecondDelta = this.flowAggregator.getDelta(EngineThresholds.flowBucketIntervalsMs['1s'], marketType, tradeTimeMs);
    if (Math.abs(oneSecondDelta) * price >= this.config.LARGE_TRADE_NOTIONAL_USD) {
      await this.requestReevaluation(marketType === 'spot' ? 'spot_flow_shift' : 'futures_flow_shift');
    }
  }

  private async persistFlowBuckets(buckets: ClosedFlowBucket[]) {
    if (!this.db) return;
    for (const bucket of buckets) {
      const instrumentId = bucket.marketType === 'spot' ? this.spotInstrumentId : this.futuresInstrumentId;
      if (!instrumentId) continue;
      const values = {
        instrumentId,
        interval: bucket.interval,
        bucketTime: new Date(bucket.bucketTimeMs),
        openPrice: String(bucket.openPrice),
        closePrice: String(bucket.closePrice),
        buyVolume: String(bucket.buyVolume),
        sellVolume: String(bucket.sellVolume),
        delta: String(bucket.delta),
        cumulativeDelta: String(bucket.cumulativeDelta),
        buyTradeCount: bucket.buyTradeCount,
        sellTradeCount: bucket.sellTradeCount,
        meanTradeNotional: String(bucket.meanTradeNotional),
        maxTradeNotional: String(bucket.maxTradeNotional),
        largeBuyNotional: String(bucket.largeBuyNotional),
        largeSellNotional: String(bucket.largeSellNotional),
        buyNotional: String(bucket.buyNotional),
        sellNotional: String(bucket.sellNotional),
        tradeFrequency: String(bucket.tradeFrequency),
        tradeFrequencyAcceleration:
          bucket.tradeFrequencyAcceleration == null ? null : String(bucket.tradeFrequencyAcceleration),
        priceChange: String(bucket.priceChange),
        priceImpactRatio: bucket.priceImpactRatio == null ? null : String(bucket.priceImpactRatio),
      };
      await this.db
        .insert(tradeFlowBuckets)
        .values(values)
        .onConflictDoUpdate({
          target: [tradeFlowBuckets.instrumentId, tradeFlowBuckets.interval, tradeFlowBuckets.bucketTime],
          set: { ...values, updatedAt: new Date() },
        });
      this.metrics.bucketsWritten += 1;
    }
    this.rollingState.applyClosedFlowBuckets(buckets);
  }

  private flushAggregators() {
    const now = Date.now();
    const closedFlow = this.flowAggregator.flush(now);
    if (closedFlow.length) void this.persistFlowBuckets(closedFlow);
    const closedLiquidations = this.liquidationAggregator.flush(now);
    if (closedLiquidations.length) void this.persistLiquidationBuckets(closedLiquidations);
  }

  // --- Liquidations -----------------------------------------------------------------------

  private async handleForceOrder(event: BinanceNormalizedEvent) {
    const payload = event.payload as ForceOrderPayload;
    const order = payload.o ?? payload;
    const side = order.S;
    if (side !== 'BUY' && side !== 'SELL') return;
    const price = Number(('ap' in order && order.ap) || order.p);
    const quantity = Number(order.q);
    if (!Number.isFinite(price) || !Number.isFinite(quantity)) return;
    const notional = price * quantity;
    const eventTimeMs = Number(order.T ?? event.exchangeTimestamp);

    this.metrics.liquidationsReceived += 1;

    if (this.db && this.futuresInstrumentId) {
      await this.db.insert(liquidationEvents).values({
        instrumentId: this.futuresInstrumentId,
        eventTime: new Date(eventTimeMs),
        side,
        price: String(price),
        quantity: String(quantity),
        notional: String(notional),
        connectionId: event.connectionId,
      });
    }

    await this.eventBus.emit(
      createEnvelope({
        type: 'LiquidationReceived',
        marketType: 'futures',
        exchangeTimestamp: new Date(event.exchangeTimestamp).toISOString(),
        receivedTimestamp: new Date(event.receivedTimestamp).toISOString(),
        connectionId: event.connectionId,
        payload: {
          side: side === 'SELL' ? 'sell' : 'buy',
          price: String(price),
          quantity: String(quantity),
          notional: String(notional),
        },
      }),
    );

    const referencePrice = this.rollingState.markPrice ?? this.rollingState.futuresPrice;
    const closedBuckets = this.liquidationAggregator.onLiquidation(
      { eventTimeMs, side, price, quantity, notional },
      { referencePrice, recoveryPrice: this.rollingState.futuresPrice, oiChange: this.computeRecentOiChange() },
    );
    if (closedBuckets.length) await this.persistLiquidationBuckets(closedBuckets);
    this.markStream('liquidations');

    const latest = closedBuckets.at(-1);
    const cascade = latest !== undefined && (latest.exhaustionScore > CASCADE_EXHAUSTION_SCORE || latest.liquidationVelocity > CASCADE_VELOCITY_USD_PER_SEC);
    await this.requestReevaluation(cascade ? 'liquidation_cascade' : 'liquidation_received');
  }

  private async persistLiquidationBuckets(buckets: ClosedLiquidationBucket[]) {
    if (!this.db || !this.futuresInstrumentId) return;
    for (const bucket of buckets) {
      const values = {
        instrumentId: this.futuresInstrumentId,
        interval: bucket.interval,
        bucketTime: new Date(bucket.bucketTimeMs),
        longLiquidationNotional: String(bucket.longLiquidationNotional),
        shortLiquidationNotional: String(bucket.shortLiquidationNotional),
        liquidationCount: bucket.liquidationCount,
        liquidationVelocity: String(bucket.liquidationVelocity),
        liquidationAcceleration:
          bucket.liquidationAcceleration == null ? null : String(bucket.liquidationAcceleration),
        rollingPercentile: bucket.rollingPercentile == null ? null : String(bucket.rollingPercentile),
        longShortImbalance: String(bucket.longShortImbalance),
        cascadeIntensity: String(bucket.cascadeIntensity),
        distanceFromPrice: bucket.distanceFromPrice == null ? null : String(bucket.distanceFromPrice),
        priceRecovery: bucket.priceRecovery == null ? null : String(bucket.priceRecovery),
        oiReduction: bucket.oiReduction == null ? null : String(bucket.oiReduction),
        exhaustionScore: String(bucket.exhaustionScore),
      };
      await this.db
        .insert(liquidationBuckets)
        .values(values)
        .onConflictDoUpdate({
          target: [liquidationBuckets.instrumentId, liquidationBuckets.interval, liquidationBuckets.bucketTime],
          set: { ...values, updatedAt: new Date() },
        });
      this.metrics.bucketsWritten += 1;
    }
    this.rollingState.applyClosedLiquidationBuckets(buckets);
  }

  private computeRecentOiChange(): number | null {
    if (this.previousOiValue === null || this.lastOiValue === null || this.previousOiValue === 0) return null;
    return (this.lastOiValue - this.previousOiValue) / this.previousOiValue;
  }

  private classifyLiquidationState(): string {
    const window = this.rollingState.liquidationWindows.get('1m');
    if (!window) return 'quiet';
    if (window.exhaustionScore >= CASCADE_EXHAUSTION_SCORE + 30) return 'accelerating';
    if (window.velocity > CASCADE_VELOCITY_USD_PER_SEC) return 'cascade';
    if (window.longLiquidationNotional + window.shortLiquidationNotional > 0 && window.exhaustionScore >= CASCADE_EXHAUSTION_SCORE) {
      return 'deleveraging';
    }
    return window.velocity > 0 ? 'normal' : 'quiet';
  }

  // --- Order books ------------------------------------------------------------------------

  private async handleDepthDiff(marketType: MarketType, event: BinanceNormalizedEvent) {
    const payload = event.payload as DepthUpdatePayload;
    const book = marketType === 'spot' ? this.spotBook : this.futuresBook;
    const stream = marketType === 'spot' ? 'spot_book' : 'futures_book';
    const diff: DepthDiffEvent = {
      eventTime: Number(payload.E ?? event.exchangeTimestamp),
      symbol: payload.s ?? SYMBOL,
      firstUpdateId: payload.U,
      finalUpdateId: payload.u,
      previousFinalUpdateId: payload.pu,
      bids: (payload.b ?? []).map(([price, quantity]) => ({ price, quantity })),
      asks: (payload.a ?? []).map(([price, quantity]) => ({ price, quantity })),
    };

    const wasReady = book.ready;
    await book.applyDiff(diff);
    if (!wasReady && book.ready) this.metrics.bookRebuilds += 1;
    if (wasReady && !book.ready) {
      this.metrics.gaps += 1;
      this.streams[stream] = { ...this.streams[stream], gapCount: this.streams[stream].gapCount + 1 };
      log('warn', 'order book sequence gap detected; resynchronizing', { marketType });
    }
    this.markStream(stream);
  }

  private async captureBookFeatures() {
    if (!this.config.ENABLE_ORDER_BOOK_COLLECTION) return;
    await this.captureBookFeaturesFor('spot');
    await this.captureBookFeaturesFor('futures');
  }

  private async captureBookFeaturesFor(marketType: MarketType) {
    const book = marketType === 'spot' ? this.spotBook : this.futuresBook;
    const instrumentId = marketType === 'spot' ? this.spotInstrumentId : this.futuresInstrumentId;
    if (!book.ready) return;

    const features = OrderBookFeatures.calculate(book);
    const previous = this.previousBookFeatures[marketType];

    const bestBidNum = features.bestBid ? Number(features.bestBid.price) : null;
    const bestAskNum = features.bestAsk ? Number(features.bestAsk.price) : null;
    const depth5 = { bid: Number(features.bidDepth['5']), ask: Number(features.askDepth['5']) };
    const depth10 = { bid: Number(features.bidDepth['10']), ask: Number(features.askDepth['10']) };
    const depth25 = { bid: Number(features.bidDepth['25']), ask: Number(features.askDepth['25']) };
    const imbalanceAt = (depth: { bid: number; ask: number }) =>
      depth.bid + depth.ask === 0 ? null : (depth.bid - depth.ask) / (depth.bid + depth.ask);
    const imbalance5 = imbalanceAt(depth5);
    const imbalance25 = imbalanceAt(depth25);

    const liquidityAdded = previous
      ? Math.max(0, depth10.bid + depth10.ask - (Number(previous.bidDepth['10']) + Number(previous.askDepth['10'])))
      : null;
    const liquidityRemoved = previous
      ? Math.max(0, Number(previous.bidDepth['10']) + Number(previous.askDepth['10']) - (depth10.bid + depth10.ask))
      : null;

    const bidWallSame =
      previous?.nearestBidWall && features.nearestBidWall && previous.nearestBidWall.price === features.nearestBidWall.price;
    this.bidWallPersistence[marketType] = bidWallSame
      ? this.bidWallPersistence[marketType] + 1
      : features.nearestBidWall
        ? 1
        : 0;
    const askWallSame =
      previous?.nearestAskWall && features.nearestAskWall && previous.nearestAskWall.price === features.nearestAskWall.price;
    this.askWallPersistence[marketType] = askWallSame
      ? this.askWallPersistence[marketType] + 1
      : features.nearestAskWall
        ? 1
        : 0;
    const rapidWallCancellation =
      (previous?.nearestBidWall && !features.nearestBidWall) || (previous?.nearestAskWall && !features.nearestAskWall)
        ? 1
        : 0;

    const bookSlope =
      depth10.bid + depth10.ask > 0
        ? (depth25.bid + depth25.ask - (depth10.bid + depth10.ask)) / Math.max(1, depth10.bid + depth10.ask)
        : null;
    const bookDegradation = features.snapshotQuality === 'degraded' || features.snapshotQuality === 'stale' ? 1 : 0;
    const qualityScore =
      features.snapshotQuality === 'excellent'
        ? 1
        : features.snapshotQuality === 'degraded'
          ? 0.6
          : features.snapshotQuality === 'stale'
            ? 0.3
            : 0;
    const pressureScore = features.bookPressure === 'buy' ? 1 : features.bookPressure === 'sell' ? -1 : 0;

    if (this.db && instrumentId) {
      await this.db.insert(orderBookFeatures).values({
        instrumentId,
        observedAt: new Date(),
        bestBid: bestBidNum == null ? null : String(bestBidNum),
        bestAsk: bestAskNum == null ? null : String(bestAskNum),
        spread: features.spread,
        spreadBps: features.spreadBps == null ? null : String(features.spreadBps),
        bidDepth5Bps: features.bidDepth['5'],
        askDepth5Bps: features.askDepth['5'],
        bidDepth10Bps: features.bidDepth['10'],
        askDepth10Bps: features.askDepth['10'],
        bidDepth25Bps: features.bidDepth['25'],
        askDepth25Bps: features.askDepth['25'],
        imbalance5Bps: imbalance5 == null ? null : String(imbalance5),
        imbalance10Bps: features.imbalance == null ? null : String(features.imbalance),
        imbalance25Bps: imbalance25 == null ? null : String(imbalance25),
        nearestLargeBid: features.nearestBidWall ? features.nearestBidWall.price : null,
        nearestLargeAsk: features.nearestAskWall ? features.nearestAskWall.price : null,
        bidWallPersistence: String(this.bidWallPersistence[marketType]),
        askWallPersistence: String(this.askWallPersistence[marketType]),
        bookPressure: String(pressureScore),
        snapshotQuality: String(qualityScore),
        bookSlope: bookSlope == null ? null : String(bookSlope),
        liquidityAdded: liquidityAdded == null ? null : String(liquidityAdded),
        liquidityRemoved: liquidityRemoved == null ? null : String(liquidityRemoved),
        rapidWallCancellation: String(rapidWallCancellation),
        bookDegradation: String(bookDegradation),
      });
    }

    this.rollingState.updateBook(marketType, {
      bestBid: bestBidNum,
      bestAsk: bestAskNum,
      spreadBps: features.spreadBps,
      imbalance: features.imbalance,
      quality: features.snapshotQuality,
      updatedAtMs: Date.now(),
    });

    await this.eventBus.emit(
      createEnvelope({
        type: marketType === 'spot' ? 'SpotOrderBookUpdated' : 'FuturesOrderBookUpdated',
        marketType,
        exchangeTimestamp: new Date().toISOString(),
        receivedTimestamp: new Date().toISOString(),
        connectionId: marketType === 'spot' ? 'spot-book-features' : 'futures-book-features',
        payload: {
          bestBid: features.bestBid,
          bestAsk: features.bestAsk,
          spreadBps: features.spreadBps,
          imbalance: features.imbalance,
          quality: features.snapshotQuality,
        },
      }),
    );

    this.previousBookFeatures[marketType] = features;
  }

  // --- REST polling: candles, OI, funding --------------------------------------------------

  private async pollCandles() {
    try {
      const [spotRows, futuresRows] = await Promise.all([
        this.spotRest.klines(SYMBOL, '1m', { limit: 2 }),
        this.futuresRest.klines(SYMBOL, '1m', { limit: 2 }),
      ]);
      await this.persistCandles(spotRows, this.spotInstrumentId);
      await this.persistCandles(futuresRows, this.futuresInstrumentId);
    } catch (error) {
      log('warn', 'candle poll failed', { error: error instanceof Error ? error.message : 'unknown error' });
    }
  }

  private async reconcileCandles(marketType: MarketType) {
    const client = marketType === 'spot' ? this.spotRest : this.futuresRest;
    const instrumentId = marketType === 'spot' ? this.spotInstrumentId : this.futuresInstrumentId;
    if (!instrumentId) return;
    const rows = await client.klines(SYMBOL, '1m', { limit: 5 });
    await this.persistCandles(rows, instrumentId);
  }

  private async refreshEvaluationCandles() {
    if (!this.spotInstrumentId) return;
    const [fifteenMinute, oneHour] = await Promise.all([
      this.spotRest.klines(SYMBOL, '15m', { limit: 240 }),
      this.spotRest.klines(SYMBOL, '1h', { limit: 240 }),
    ]);
    await this.persistCandles(fifteenMinute, this.spotInstrumentId, '15m');
    await this.persistCandles(oneHour, this.spotInstrumentId, '1h');
  }

  private async pollOpenInterestAndFunding() {
    if (!this.futuresInstrumentId) {
      this.markStream('oi');
      return;
    }
    try {
      const [oi, premium, serverTime] = await Promise.all([
        this.futuresRest.openInterest(SYMBOL),
        this.futuresRest.premiumIndex(SYMBOL),
        this.futuresRest.serverTime(),
      ]);
      const funding = Array.isArray(premium) ? premium[0] : premium;
      if (!funding) throw new Error('premiumIndex returned no data');
      this.clockDriftMs = Date.now() - serverTime.serverTime;

      const oiValue = Number(oi.openInterest);
      const markPriceValue = Number(funding.markPrice);
      const oiNotional = Number.isFinite(oiValue) && Number.isFinite(markPriceValue) ? oiValue * markPriceValue : null;

      await this.persistDerivatives(oi, funding, oiNotional);
      this.previousOiValue = this.lastOiValue;
      this.lastOiValue = oiValue;
      this.rollingState.updateOpenInterest(oiValue, oiNotional, oi.time);
      this.rollingState.updateFunding(Number(funding.lastFundingRate), funding.time);
      this.markStream('oi');
    } catch (error) {
      this.markError('oi', error);
    }
  }

  private async persistCandles(rows: BinanceKline[], instrumentId: number | undefined, interval = '1m') {
    if (!this.db || !instrumentId) return;
    const now = Date.now();
    for (const row of rows) {
      const isClosed = row.closeTime < now;
      const values = {
        instrumentId,
        interval,
        openTime: new Date(row.openTime),
        closeTime: new Date(row.closeTime),
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        baseVolume: row.volume,
        quoteVolume: row.quoteVolume,
        tradeCount: row.tradeCount,
        takerBuyBaseVolume: row.takerBuyBaseVolume,
        takerBuyQuoteVolume: row.takerBuyQuoteVolume,
        isClosed,
      };
      await this.db
        .insert(candles)
        .values(values)
        .onConflictDoUpdate({
          target: [candles.instrumentId, candles.interval, candles.openTime],
          set: {
            high: row.high,
            low: row.low,
            close: row.close,
            baseVolume: row.volume,
            quoteVolume: row.quoteVolume,
            tradeCount: row.tradeCount,
            takerBuyBaseVolume: row.takerBuyBaseVolume,
            takerBuyQuoteVolume: row.takerBuyQuoteVolume,
            isClosed,
            updatedAt: new Date(),
          },
          where: sql`${candles.isClosed} = false`,
        });
    }
    this.rollingState.updateCandleClose(now);
  }

  private async persistDerivatives(oi: BinanceOpenInterest, funding: BinancePremiumIndex, oiNotional: number | null) {
    if (!this.db || !this.futuresInstrumentId) return;
    const observedAt = new Date(oi.time);
    await this.db
      .insert(openInterestSnapshots)
      .values({
        instrumentId: this.futuresInstrumentId,
        observedAt,
        openInterest: oi.openInterest,
        openInterestNotional: oiNotional == null ? null : String(oiNotional),
      })
      .onConflictDoNothing();
    await this.db
      .insert(fundingRates)
      .values({
        instrumentId: this.futuresInstrumentId,
        fundingTime: new Date(funding.time),
        fundingRate: funding.lastFundingRate,
        markPrice: funding.markPrice,
        nextFundingTime: new Date(funding.nextFundingTime),
      })
      .onConflictDoNothing();

    const spotPrice = this.rollingState.spotPrice;
    const basisBps = spotPrice ? ((Number(funding.markPrice) - spotPrice) / spotPrice) * 10_000 : null;
    await this.db
      .insert(derivativesSnapshots)
      .values({
        instrumentId: this.futuresInstrumentId,
        observedAt,
        markPrice: funding.markPrice,
        indexPrice: funding.indexPrice,
        spotPrice: spotPrice == null ? null : String(spotPrice),
        basisBps: basisBps == null ? null : String(basisBps),
        openInterest: oi.openInterest,
        openInterestNotional: oiNotional == null ? null : String(oiNotional),
        fundingRate: funding.lastFundingRate,
        nextFundingAt: new Date(funding.nextFundingTime),
      })
      .onConflictDoNothing();

    // Mark-price WS is unavailable on some network paths — REST premiumIndex keeps `mark` fresh.
    this.rollingState.updateMarkPrice(Number(funding.markPrice), funding.time, basisBps);
    this.markStream('mark');
  }

  private async handleBookTicker(event: BinanceNormalizedEvent) {
    const payload = event.payload as BookTickerPayload;
    const bid = Number(payload.b);
    const ask = Number(payload.a);
    if (!Number.isFinite(bid) || !Number.isFinite(ask) || bid <= 0 || ask <= 0) return;
    const mid = (bid + ask) / 2;
    const atMs = Number(payload.E ?? payload.T ?? event.exchangeTimestamp);
    const spotPrice = this.rollingState.spotPrice;
    const basisBps = spotPrice ? ((mid - spotPrice) / spotPrice) * 10_000 : null;
    // Use mid as a mark-price proxy when the dedicated mark stream is silent.
    if (!this.streams.mark.lastEventAt || Date.now() - this.streams.mark.lastEventAt > 2_000) {
      this.rollingState.updateMarkPrice(mid, atMs, basisBps);
      this.markStream('mark');
    }
    this.rollingState.updateTradeTick('futures', mid, atMs, this.flowAggregator.getCvd('futures'));
  }

  private async handleMarkPrice(event: BinanceNormalizedEvent) {
    const payload = event.payload as MarkPricePayload;
    const markPrice = Number(payload.p);
    const indexPrice = payload.i !== undefined ? Number(payload.i) : null;
    const fundingRate = payload.r !== undefined ? Number(payload.r) : null;
    const atMs = Number(payload.E ?? event.exchangeTimestamp);

    const spotPrice = this.rollingState.spotPrice;
    const basisBps = spotPrice ? ((markPrice - spotPrice) / spotPrice) * 10_000 : null;
    this.rollingState.updateMarkPrice(markPrice, atMs, basisBps);
    if (fundingRate !== null) this.rollingState.updateFunding(fundingRate, atMs);

    await this.eventBus.emit(
      createEnvelope({
        type: 'MarkPriceUpdated',
        marketType: 'futures',
        exchangeTimestamp: new Date(event.exchangeTimestamp).toISOString(),
        receivedTimestamp: new Date(event.receivedTimestamp).toISOString(),
        connectionId: event.connectionId,
        payload: {
          markPrice: String(markPrice),
          indexPrice: indexPrice == null ? undefined : String(indexPrice),
          basisBps,
        },
      }),
    );

    this.markStream('mark');
  }

  // --- Health / lifecycle -------------------------------------------------------------------

  private markStream(stream: StreamName) {
    this.streams[stream] = { ...this.streams[stream], connected: true, lastEventAt: Date.now(), lastWriteAt: Date.now(), error: undefined };
    this.dbHealthy = true;
  }

  private markError(stream: StreamName, error: unknown) {
    this.streams[stream] = {
      ...this.streams[stream],
      connected: false,
      error: error instanceof Error ? error.message : 'unknown collector error',
    };
    log('warn', 'collector stream error', { stream, error: this.streams[stream].error });
    void this.writeHealth();
  }

  private async writeHealth(context: { degradedWindow?: boolean; marketType?: MarketType } = {}) {
    if (!this.db) return;
    for (const [stream, state] of Object.entries(this.streams) as [StreamName, StreamState][]) {
      const metadata: Record<string, unknown> = {};
      if (context.degradedWindow && (!context.marketType || stream.startsWith(context.marketType))) {
        metadata.degradedWindow = true;
        metadata.degradedAt = new Date().toISOString();
      }
      const values = {
        connector: 'binance',
        stream,
        status: state.connected ? 'healthy' : 'unhealthy',
        lastEventAt: state.lastEventAt ? new Date(state.lastEventAt) : null,
        lastSuccessfulWriteAt: state.lastWriteAt ? new Date(state.lastWriteAt) : null,
        reconnectCount: state.reconnectCount,
        gapCount: state.gapCount,
        clockDriftMs: this.clockDriftMs,
        errorMessage: state.error,
        metadata,
      };
      await this.db
        .insert(collectorHealth)
        .values(values)
        .onConflictDoUpdate({
          target: [collectorHealth.connector, collectorHealth.stream],
          set: { ...values, updatedAt: new Date() },
        });
    }
    await notifyChannel(this.db, 'collector_health', {
      streams: this.streams,
      clockDriftMs: this.clockDriftMs,
      at: new Date().toISOString(),
    });
    const dataQuality = this.rollingState.refreshDataQuality();
    await notifyChannel(this.db, 'data_quality', { ...dataQuality, at: new Date().toISOString() });
  }

  private async runScheduledEvaluation() {
    await this.requestReevaluation('scheduled');
  }

  private async cleanupRetention() {
    if (!this.db) return;
    await this.db.execute(sql`delete from raw_trades where trade_time < now() - (${this.config.RAW_TRADE_RETENTION_DAYS} * interval '1 day')`);
    await this.db.execute(sql`delete from order_book_features where observed_at < now() - (${this.config.ORDER_BOOK_RETENTION_DAYS} * interval '1 day')`);
    log('info', 'retention cleanup completed');
  }
}

export async function waitForShutdown(collector: BinanceCollector) {
  await delay(0);
  const shutdown = async () => {
    await collector.stop();
    process.exit(0);
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
