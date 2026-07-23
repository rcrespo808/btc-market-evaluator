import { setTimeout as delay } from 'node:timers/promises';
import { eq, sql } from 'drizzle-orm';
import { loadConfig } from '@bme/config';
import {
  candles,
  collectorHealth,
  createDb,
  derivativesSnapshots,
  fundingRates,
  instruments,
  liquidationEvents,
  openInterestSnapshots,
  orderBookFeatures,
  rawTrades,
  tradeFlowBuckets,
} from '@bme/database';
import { runMarketEvaluation } from './evaluation-runner.js';
import { updateOpenOutcomes } from './outcome-tracker.js';

const config = loadConfig();
const db = createDb(config.DATABASE_URL);
const EVENT_STALE_MS = 30_000;

type StreamName = 'spot' | 'futures' | 'book';
type StreamState = { connected: boolean; lastEventAt?: number; lastWriteAt?: number; error?: string };

function log(level: 'info' | 'warn' | 'error', message: string, details: Record<string, unknown> = {}) {
  process.stdout.write(`${JSON.stringify({ level, message, service: 'collector', at: new Date().toISOString(), ...details })}\n`);
}

export class BinanceCollector {
  private readonly streams: Record<StreamName, StreamState> = {
    spot: { connected: false },
    futures: { connected: false },
    book: { connected: false },
  };
  private timerHandles: NodeJS.Timeout[] = [];
  private stopping = false;
  private lastEvaluationAt = 0;
  private spotInstrumentId: number | undefined;
  private futuresInstrumentId: number | undefined;
  private initialPollsComplete = false;
  private dbHealthy = false;
  private clockDriftMs: number | undefined;

  async start() {
    if (config.DEMO_MODE) {
      for (const state of Object.values(this.streams)) {
        state.connected = true;
        state.lastEventAt = Date.now();
      }
      this.dbHealthy = true;
      log('info', 'demo collector started');
      return;
    }

    await this.ensureInstrument();
    await this.pollSpot();
    await this.pollFutures();
    this.initialPollsComplete = true;
    await this.requestReevaluation('startup');
    this.timerHandles = [
      setInterval(() => void this.pollSpot(), 1_000),
      setInterval(() => void this.pollFutures(), config.OPEN_INTEREST_POLL_INTERVAL_MS),
      setInterval(() => void this.captureBookFeatures(), config.ORDER_BOOK_SNAPSHOT_INTERVAL_MS),
      setInterval(() => void this.runScheduledEvaluation(), config.EVALUATION_INTERVAL_MS),
      setInterval(() => void this.cleanupRetention(), 24 * 60 * 60 * 1_000),
    ];
    log('info', 'binance collectors started', { symbol: 'BTCUSDT' });
  }

  async stop() {
    this.stopping = true;
    this.timerHandles.forEach(clearInterval);
    this.timerHandles = [];
    await this.writeHealth();
    log('info', 'collector stopped');
  }

  health() {
    const now = Date.now();
    const spotFresh =
      this.streams.spot.connected &&
      this.streams.spot.lastEventAt !== undefined &&
      now - this.streams.spot.lastEventAt < EVENT_STALE_MS;
    const futuresFresh =
      this.streams.futures.connected &&
      this.streams.futures.lastEventAt !== undefined &&
      now - this.streams.futures.lastEventAt < Math.max(EVENT_STALE_MS, config.OPEN_INTEREST_POLL_INTERVAL_MS * 2);
    const bookFresh =
      this.streams.book.connected &&
      this.streams.book.lastEventAt !== undefined &&
      now - this.streams.book.lastEventAt < Math.max(EVENT_STALE_MS, config.ORDER_BOOK_SNAPSHOT_INTERVAL_MS * 5);
    const clockHealthy = this.clockDriftMs === undefined || Math.abs(this.clockDriftMs) < 15_000;
    return {
      live: !this.stopping,
      ready: config.DEMO_MODE || (spotFresh && futuresFresh && bookFresh && this.dbHealthy && clockHealthy),
      demo: config.DEMO_MODE,
      database: this.dbHealthy,
      clockDriftMs: this.clockDriftMs,
      streams: this.streams,
      bookSynced: bookFresh,
    };
  }

  async requestReevaluation(reason: string) {
    const now = Date.now();
    if (now - this.lastEvaluationAt < 30_000) return;
    this.lastEvaluationAt = now;
    if (!db || !this.spotInstrumentId || !this.futuresInstrumentId) return;
    try {
      await this.refreshEvaluationCandles();
      const result = await runMarketEvaluation(db, {
        spotInstrumentId: this.spotInstrumentId,
        futuresInstrumentId: this.futuresInstrumentId,
        reason,
        now,
      });
      await updateOpenOutcomes(db, this.spotInstrumentId);
      if (!result) log('warn', 'market evaluation skipped', { reason });
    } catch (error) {
      log('error', 'market evaluation failed', {
        reason,
        error: error instanceof Error ? error.message : 'unknown evaluation error',
      });
    }
  }

  private async ensureInstrument() {
    if (!db) return;
    const existing = await db
      .select({ id: instruments.id, marketType: instruments.marketType })
      .from(instruments)
      .where(eq(instruments.symbol, 'BTCUSDT'))
      .limit(2);
    this.spotInstrumentId = existing.find((item) => item.marketType === 'spot')?.id;
    this.futuresInstrumentId = existing.find((item) => item.marketType === 'futures')?.id;
    if (!this.spotInstrumentId) {
      const [inserted] = await db
        .insert(instruments)
        .values({ symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT', marketType: 'spot' })
        .returning({ id: instruments.id });
      this.spotInstrumentId = inserted?.id;
    }
    if (!this.futuresInstrumentId) {
      const [inserted] = await db
        .insert(instruments)
        .values({ symbol: 'BTCUSDT', baseAsset: 'BTC', quoteAsset: 'USDT', marketType: 'futures' })
        .returning({ id: instruments.id });
      this.futuresInstrumentId = inserted?.id;
    }
    this.dbHealthy = this.spotInstrumentId !== undefined && this.futuresInstrumentId !== undefined;
  }

  private async pollSpot() {
    try {
      const response = await fetch(`${config.BINANCE_SPOT_REST_URL}/api/v3/klines?symbol=BTCUSDT&interval=1m&limit=2`);
      if (!response.ok) throw new Error(`spot HTTP ${response.status}`);
      const rows = (await response.json()) as unknown[][];
      await this.persistCandles(rows, this.spotInstrumentId);
      this.markStream('spot');
      if (this.initialPollsComplete) await this.requestReevaluation('spot_candle_close');
    } catch (error) {
      this.markError('spot', error);
    }
  }

  private async pollFutures() {
    try {
      const [oiResponse, fundingResponse, timeResponse, candlesResponse] = await Promise.all([
        fetch(`${config.BINANCE_FUTURES_REST_URL}/fapi/v1/openInterest?symbol=BTCUSDT`),
        fetch(`${config.BINANCE_FUTURES_REST_URL}/fapi/v1/premiumIndex?symbol=BTCUSDT`),
        fetch(`${config.BINANCE_FUTURES_REST_URL}/fapi/v1/time`),
        fetch(`${config.BINANCE_FUTURES_REST_URL}/fapi/v1/klines?symbol=BTCUSDT&interval=1m&limit=2`),
      ]);
      if (!oiResponse.ok || !fundingResponse.ok || !timeResponse.ok || !candlesResponse.ok) throw new Error('futures poll failed');
      const oi = (await oiResponse.json()) as { openInterest: string; time: number };
      const funding = (await fundingResponse.json()) as { lastFundingRate: string; markPrice: string; nextFundingTime: number; time: number };
      const serverTime = (await timeResponse.json()) as { serverTime: number };
      const futuresCandles = (await candlesResponse.json()) as unknown[][];
      this.clockDriftMs = Date.now() - serverTime.serverTime;
      await this.persistDerivatives(oi, funding);
      await this.persistCandles(futuresCandles, this.futuresInstrumentId);
      this.markStream('futures');
    } catch (error) {
      this.markError('futures', error);
    }
  }

  private async captureBookFeatures() {
    if (!db || !config.ENABLE_ORDER_BOOK_COLLECTION || !this.spotInstrumentId) return;
    try {
      const response = await fetch(`${config.BINANCE_SPOT_REST_URL}/api/v3/depth?symbol=BTCUSDT&limit=100`);
      if (!response.ok) throw new Error(`book HTTP ${response.status}`);
      const book = (await response.json()) as { bids: [string, string][]; asks: [string, string][] };
      const bid = Number(book.bids[0]?.[0]);
      const ask = Number(book.asks[0]?.[0]);
      await db.insert(orderBookFeatures).values({
        instrumentId: this.spotInstrumentId,
        observedAt: new Date(),
        bestBid: String(bid),
        bestAsk: String(ask),
        spread: String(ask - bid),
        spreadBps: String(((ask - bid) / ask) * 10_000),
        snapshotQuality: '1',
      });
      this.markStream('book');
    } catch (error) {
      this.markError('book', error);
    }
  }

  private async persistCandles(rows: unknown[][], instrumentId = this.spotInstrumentId, interval = '1m') {
    if (!db || !instrumentId) return;
    for (const row of rows) {
      const closeTime = Number(row[6]);
      const isClosed = closeTime < Date.now();
      await db
        .insert(candles)
        .values({
          instrumentId,
          interval,
          openTime: new Date(Number(row[0])),
          closeTime: new Date(closeTime),
          open: String(row[1]),
          high: String(row[2]),
          low: String(row[3]),
          close: String(row[4]),
          baseVolume: String(row[5]),
          quoteVolume: String(row[7]),
          tradeCount: Number(row[8]),
          takerBuyBaseVolume: String(row[9]),
          takerBuyQuoteVolume: String(row[10]),
          isClosed,
        })
        .onConflictDoUpdate({
          target: [candles.instrumentId, candles.interval, candles.openTime],
          set: { high: String(row[2]), low: String(row[3]), close: String(row[4]), baseVolume: String(row[5]), isClosed },
          where: sql`${candles.isClosed} = false`,
        });
    }
  }

  private async persistDerivatives(
    oi: { openInterest: string; time: number },
    funding: { lastFundingRate: string; markPrice: string; nextFundingTime: number; time: number },
  ) {
    if (!db || !this.futuresInstrumentId) return;
    const observedAt = new Date(oi.time);
    await db.insert(openInterestSnapshots).values({ instrumentId: this.futuresInstrumentId, observedAt, openInterest: oi.openInterest }).onConflictDoNothing();
    await db.insert(fundingRates).values({ instrumentId: this.futuresInstrumentId, fundingTime: new Date(funding.time), fundingRate: funding.lastFundingRate, markPrice: funding.markPrice, nextFundingTime: new Date(funding.nextFundingTime) }).onConflictDoNothing();
    await db.insert(derivativesSnapshots).values({ instrumentId: this.futuresInstrumentId, observedAt, markPrice: funding.markPrice, openInterest: oi.openInterest, fundingRate: funding.lastFundingRate, nextFundingAt: new Date(funding.nextFundingTime) }).onConflictDoNothing();
  }

  // Websocket adapters call these idempotent writers for trade, liquidation, and flow events.
  async persistTrade(input: { aggregateTradeId: bigint; time: Date; price: string; quantity: string; buyerMaker: boolean; connectionId: string }) {
    if (!db || !this.spotInstrumentId || !config.ENABLE_RAW_TRADE_STORAGE) return;
    const side = input.buyerMaker ? 'sell' : 'buy';
    await db.insert(rawTrades).values({ instrumentId: this.spotInstrumentId, aggregateTradeId: input.aggregateTradeId, tradeTime: input.time, price: input.price, quantity: input.quantity, notional: String(Number(input.price) * Number(input.quantity)), buyerMaker: input.buyerMaker, aggressorSide: side, connectionId: input.connectionId }).onConflictDoNothing();
  }

  private markStream(stream: StreamName) {
    this.streams[stream] = { connected: true, lastEventAt: Date.now(), lastWriteAt: Date.now() };
    this.dbHealthy = true;
    void this.writeHealth();
  }

  private markError(stream: StreamName, error: unknown) {
    this.streams[stream] = { ...this.streams[stream], connected: false, error: error instanceof Error ? error.message : 'unknown collector error' };
    log('warn', 'collector poll failed', { stream, error: this.streams[stream].error });
    void this.writeHealth();
  }

  private async writeHealth() {
    if (!db) return;
    for (const [stream, state] of Object.entries(this.streams)) {
      await db.insert(collectorHealth).values({ connector: 'binance', stream, status: state.connected ? 'healthy' : 'unhealthy', lastEventAt: state.lastEventAt ? new Date(state.lastEventAt) : null, lastSuccessfulWriteAt: state.lastWriteAt ? new Date(state.lastWriteAt) : null, clockDriftMs: this.clockDriftMs, errorMessage: state.error }).onConflictDoUpdate({
        target: [collectorHealth.connector, collectorHealth.stream],
        set: { status: state.connected ? 'healthy' : 'unhealthy', lastEventAt: state.lastEventAt ? new Date(state.lastEventAt) : null, lastSuccessfulWriteAt: state.lastWriteAt ? new Date(state.lastWriteAt) : null, clockDriftMs: this.clockDriftMs, errorMessage: state.error, updatedAt: new Date() },
      });
    }
  }

  private async runScheduledEvaluation() {
    await this.requestReevaluation('scheduled');
    if (db && this.spotInstrumentId) {
      try {
        await updateOpenOutcomes(db, this.spotInstrumentId);
      } catch (error) {
        log('error', 'scheduled outcome tracking failed', {
          error: error instanceof Error ? error.message : 'unknown outcome tracking error',
        });
      }
    }
  }

  private async refreshEvaluationCandles() {
    if (!this.spotInstrumentId) return;
    const [fifteenMinute, oneHour] = await Promise.all([
      fetch(`${config.BINANCE_SPOT_REST_URL}/api/v3/klines?symbol=BTCUSDT&interval=15m&limit=240`),
      fetch(`${config.BINANCE_SPOT_REST_URL}/api/v3/klines?symbol=BTCUSDT&interval=1h&limit=240`),
    ]);
    if (!fifteenMinute.ok || !oneHour.ok) throw new Error('evaluation candle refresh failed');
    await this.persistCandles((await fifteenMinute.json()) as unknown[][], this.spotInstrumentId, '15m');
    await this.persistCandles((await oneHour.json()) as unknown[][], this.spotInstrumentId, '1h');
  }

  private async cleanupRetention() {
    if (!db) return;
    await db.execute(sql`delete from raw_trades where trade_time < now() - (${config.RAW_TRADE_RETENTION_DAYS} * interval '1 day')`);
    await db.execute(sql`delete from order_book_features where observed_at < now() - (${config.ORDER_BOOK_RETENTION_DAYS} * interval '1 day')`);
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
