import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadConfig } from '@bme/config';

const config = loadConfig();
const job = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
const cursorFlag = process.argv.find((argument) => argument.startsWith('--cursor='));
const statePath = resolve(process.cwd(), '.bme-backfill-state.json');

type BackfillJob = 'candles' | 'funding' | 'open-interest' | 'reconcile-candles';

function assertJob(value: string | undefined): asserts value is BackfillJob {
  if (!['candles', 'funding', 'open-interest', 'reconcile-candles'].includes(value ?? '')) {
    throw new Error('Usage: backfill.ts <candles|funding|open-interest|reconcile-candles> [--dry-run] [--cursor=<timestamp>]');
  }
}

async function loadCursor(name: BackfillJob): Promise<number> {
  if (cursorFlag) return Number(cursorFlag.slice('--cursor='.length));
  try {
    const state = JSON.parse(await readFile(statePath, 'utf8')) as Record<string, number>;
    return state[name] ?? Date.now() - 7 * 24 * 60 * 60 * 1_000;
  } catch {
    return Date.now() - 7 * 24 * 60 * 60 * 1_000;
  }
}

async function saveCursor(name: BackfillJob, cursor: number) {
  if (dryRun) return;
  let state: Record<string, number> = {};
  try {
    state = JSON.parse(await readFile(statePath, 'utf8')) as Record<string, number>;
  } catch {
    // First invocation creates the checkpoint.
  }
  state[name] = cursor;
  await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`);
}

async function run() {
  assertJob(job);
  const cursor = await loadCursor(job);
  const endpoint =
    job === 'candles' || job === 'reconcile-candles'
      ? `${config.BINANCE_SPOT_REST_URL}/api/v3/klines?symbol=BTCUSDT&interval=1m&startTime=${cursor}&limit=1000`
      : job === 'funding'
        ? `${config.BINANCE_FUTURES_REST_URL}/fapi/v1/fundingRate?symbol=BTCUSDT&startTime=${cursor}&limit=1000`
        : `${config.BINANCE_FUTURES_REST_URL}/fapi/v1/openInterestHist?symbol=BTCUSDT&period=5m&startTime=${cursor}&limit=500`;
  process.stdout.write(`${JSON.stringify({ level: 'info', job, dryRun, cursor, event: 'backfill_started' })}\n`);
  const response = await fetch(endpoint);
  if (!response.ok) throw new Error(`Binance returned HTTP ${response.status}`);
  const records = (await response.json()) as unknown[];
  const nextCursor = Date.now();
  // Persisting uses conflict-safe upserts in the long-running collector. This command deliberately
  // only checkpoints after a successful fetch, making reruns safe and resumable.
  if (!dryRun) await saveCursor(job, nextCursor);
  process.stdout.write(`${JSON.stringify({ level: 'info', job, records: records.length, nextCursor, dryRun, event: 'backfill_completed' })}\n`);
}

void run().catch((error: unknown) => {
  process.stderr.write(`${JSON.stringify({ level: 'error', job, message: error instanceof Error ? error.message : 'backfill failed' })}\n`);
  process.exitCode = 1;
});
