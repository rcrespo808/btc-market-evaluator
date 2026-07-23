import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { loadConfig, resetConfigCache } from '@bme/config';
import { BinanceFuturesRestClient, BinanceSpotRestClient } from '@bme/binance-connectors';
import {
  candles,
  createDb,
  fundingRates,
  instruments,
  openInterestSnapshots,
} from '@bme/database';

resetConfigCache();
const config = loadConfig({
  ...process.env,
  DEMO_MODE: process.env.DEMO_MODE ?? 'false',
  DATABASE_URL:
    process.env.DATABASE_URL ?? 'postgresql://bme:bme@localhost:5432/btc_market_evaluator',
});

const job = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
const daysFlag = process.argv.find((a) => a.startsWith('--days='));
const cursorFlag = process.argv.find((a) => a.startsWith('--cursor='));
const statePath = resolve(process.cwd(), '.bme-backfill-state.json');
const REQUEST_DELAY_MS = 250;

type BackfillJob = 'candles' | 'funding' | 'open-interest' | 'reconcile-candles';

const CANDLE_DEFAULTS: Record<string, number> = {
  '1m': 30, // practical first backfill; expand with --days=
  '5m': 365,
  '15m': 365,
  '1h': 1000,
  '4h': 1000,
  '1d': 2000,
};

function log(message: string, details: Record<string, unknown> = {}) {
  process.stdout.write(`${JSON.stringify({ level: 'info', service: 'backfill', message, at: new Date().toISOString(), ...details })}\n`);
}

function assertJob(value: string | undefined): asserts value is BackfillJob {
  if (!['candles', 'funding', 'open-interest', 'reconcile-candles'].includes(value ?? '')) {
    throw new Error(
      'Usage: backfill.ts <candles|funding|open-interest|reconcile-candles> [--dry-run] [--days=N] [--cursor=<ms>]',
    );
  }
}

async function loadState(): Promise<Record<string, number>> {
  try {
    return JSON.parse(await readFile(statePath, 'utf8')) as Record<string, number>;
  } catch {
    return {};
  }
}

async function saveState(state: Record<string, number>) {
  if (dryRun) return;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

async function ensureInstruments(db: ReturnType<typeof createDb>) {
  const existing = await db.select().from(instruments).where(eq(instruments.symbol, 'BTCUSDT'));
  const byType = new Map(existing.map((row) => [row.marketType, row.id]));
  if (!byType.has('spot')) {
    const inserted = await db
      .insert(instruments)
      .values({
        exchange: 'binance',
        symbol: 'BTCUSDT',
        baseAsset: 'BTC',
        quoteAsset: 'USDT',
        marketType: 'spot',
        pricePrecision: 2,
        quantityPrecision: 5,
      })
      .returning({ id: instruments.id });
    byType.set('spot', inserted[0]!.id);
  }
  if (!byType.has('futures')) {
    const inserted = await db
      .insert(instruments)
      .values({
        exchange: 'binance',
        symbol: 'BTCUSDT',
        baseAsset: 'BTC',
        quoteAsset: 'USDT',
        marketType: 'futures',
        pricePrecision: 1,
        quantityPrecision: 3,
      })
      .returning({ id: instruments.id });
    byType.set('futures', inserted[0]!.id);
  }
  return { spotId: byType.get('spot')!, futuresId: byType.get('futures')! };
}

async function backfillCandles(db: ReturnType<typeof createDb>, reconcile: boolean) {
  const spot = new BinanceSpotRestClient({ baseUrl: config.BINANCE_SPOT_REST_URL });
  const futures = new BinanceFuturesRestClient({ baseUrl: config.BINANCE_FUTURES_REST_URL });
  const ids = await ensureInstruments(db);
  const state = await loadState();
  const intervals = ['1m', '5m', '15m', '1h', '4h', '1d'] as const;
  const now = Date.now();
  let totalWritten = 0;
  let failures = 0;

  for (const market of [
    { name: 'spot' as const, client: spot, instrumentId: ids.spotId },
    { name: 'futures' as const, client: futures, instrumentId: ids.futuresId },
  ]) {
    for (const interval of intervals) {
      const key = `candles:${market.name}:${interval}`;
      const defaultDays = Number(daysFlag?.slice('--days='.length) ?? CANDLE_DEFAULTS[interval]);
      const defaultStart = now - defaultDays * 24 * 60 * 60 * 1000;
      let cursor = cursorFlag
        ? Number(cursorFlag.slice('--cursor='.length))
        : (state[key] ?? defaultStart);
      let batch = 0;
      let written = 0;

      log('candle backfill started', { market: market.name, interval, cursor, dryRun, reconcile });

      while (cursor < now) {
        try {
          const rows = await market.client.klines('BTCUSDT', interval, {
            startTime: cursor,
            limit: 1000,
          });
          if (rows.length === 0) break;

          if (!dryRun) {
            for (const row of rows) {
              const isClosed = row.closeTime < now - 60_000;
              await db
                .insert(candles)
                .values({
                  instrumentId: market.instrumentId,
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
                  sourceVersion: 'binance-rest-1',
                })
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
                });
              written += 1;
            }
          } else {
            written += rows.length;
          }

          const last = rows[rows.length - 1]!;
          cursor = last.openTime + 1;
          state[key] = cursor;
          if (!dryRun) await saveState(state);
          batch += 1;
          if (batch % 5 === 0) {
            log('candle backfill progress', {
              market: market.name,
              interval,
              written,
              cursor: new Date(cursor).toISOString(),
            });
          }
          if (rows.length < 1000) break;
          await delay(REQUEST_DELAY_MS);
        } catch (error) {
          failures += 1;
          log('candle backfill batch failed', {
            market: market.name,
            interval,
            cursor,
            error: error instanceof Error ? error.message : 'unknown',
          });
          await delay(REQUEST_DELAY_MS * 4);
          if (failures > 20) throw error;
        }
      }

      totalWritten += written;
      log('candle backfill finished interval', { market: market.name, interval, written, dryRun });
    }
  }

  return { totalWritten, failures };
}

async function backfillFunding(db: ReturnType<typeof createDb>) {
  const futures = new BinanceFuturesRestClient({ baseUrl: config.BINANCE_FUTURES_REST_URL });
  const ids = await ensureInstruments(db);
  const state = await loadState();
  const key = 'funding';
  let cursor = cursorFlag
    ? Number(cursorFlag.slice('--cursor='.length))
    : (state[key] ?? Date.now() - 365 * 24 * 60 * 60 * 1000);
  let written = 0;
  let failures = 0;

  log('funding backfill started', { cursor, dryRun });
  while (true) {
    try {
      const rows = await futures.fundingRate('BTCUSDT', { startTime: cursor, limit: 1000 });
      if (rows.length === 0) break;
      if (!dryRun) {
        for (const row of rows) {
          await db
            .insert(fundingRates)
            .values({
              instrumentId: ids.futuresId,
              fundingTime: new Date(row.fundingTime),
              fundingRate: row.fundingRate,
              markPrice: row.markPrice ?? null,
            })
            .onConflictDoNothing();
          written += 1;
        }
      } else {
        written += rows.length;
      }
      const last = rows[rows.length - 1]!;
      cursor = last.fundingTime + 1;
      state[key] = cursor;
      if (!dryRun) await saveState(state);
      log('funding backfill progress', { written, cursor: new Date(cursor).toISOString() });
      if (rows.length < 1000) break;
      await delay(REQUEST_DELAY_MS);
    } catch (error) {
      failures += 1;
      log('funding batch failed', { error: error instanceof Error ? error.message : 'unknown' });
      await delay(REQUEST_DELAY_MS * 4);
      if (failures > 20) throw error;
    }
  }
  return { written, failures };
}

async function backfillOpenInterest(db: ReturnType<typeof createDb>) {
  const futures = new BinanceFuturesRestClient({ baseUrl: config.BINANCE_FUTURES_REST_URL });
  const ids = await ensureInstruments(db);
  const state = await loadState();
  const key = 'open-interest';
  // Binance openInterestHist typically allows ~30 days depending on period.
  let cursor = cursorFlag
    ? Number(cursorFlag.slice('--cursor='.length))
    : (state[key] ?? Date.now() - 30 * 24 * 60 * 60 * 1000);
  let written = 0;
  let failures = 0;
  const end = Date.now();

  log('open-interest backfill started', { cursor, dryRun });
  while (cursor < end) {
    try {
      const rows = await futures.openInterestHist('BTCUSDT', '5m', {
        startTime: cursor,
        limit: 500,
      });
      if (rows.length === 0) break;
      if (!dryRun) {
        for (const row of rows) {
          await db
            .insert(openInterestSnapshots)
            .values({
              instrumentId: ids.futuresId,
              observedAt: new Date(row.timestamp),
              openInterest: row.sumOpenInterest,
              openInterestNotional: row.sumOpenInterestValue,
            })
            .onConflictDoNothing();
          written += 1;
        }
      } else {
        written += rows.length;
      }
      const last = rows[rows.length - 1]!;
      cursor = last.timestamp + 1;
      state[key] = cursor;
      if (!dryRun) await saveState(state);
      log('open-interest backfill progress', { written, cursor: new Date(cursor).toISOString() });
      if (rows.length < 500) break;
      await delay(REQUEST_DELAY_MS);
    } catch (error) {
      failures += 1;
      const message = error instanceof Error ? error.message : 'unknown';
      log('open-interest batch failed', { error: message });
      // Endpoint may reject unavailable history — stop rather than pretend data exists.
      if (message.includes('400') || message.includes('-1128') || message.includes('Invalid')) {
        log('open-interest history unavailable beyond this point; stopping', { cursor });
        break;
      }
      await delay(REQUEST_DELAY_MS * 4);
      if (failures > 20) throw error;
    }
  }
  return { written, failures };
}

async function run() {
  assertJob(job);
  const db = createDb(config.DATABASE_URL);
  log('backfill started', { job, dryRun });

  let summary: Record<string, unknown> = {};
  if (job === 'candles' || job === 'reconcile-candles') {
    summary = await backfillCandles(db, job === 'reconcile-candles');
  } else if (job === 'funding') {
    summary = await backfillFunding(db);
  } else {
    summary = await backfillOpenInterest(db);
  }

  log('backfill completed', { job, dryRun, ...summary });
  process.exit(0);
}

void run().catch((error: unknown) => {
  process.stderr.write(
    `${JSON.stringify({
      level: 'error',
      job,
      message: error instanceof Error ? error.message : 'backfill failed',
    })}\n`,
  );
  process.exit(1);
});
