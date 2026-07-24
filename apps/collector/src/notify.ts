import { sql } from 'drizzle-orm';
import type { Database } from '@bme/database';
import { log } from './log.js';

/**
 * Realtime pg_notify channels published by the collector.
 * Consumers (API / web) subscribe with `LISTEN <channel>` for push-style updates.
 */
export const NOTIFY_CHANNELS = {
  marketState: 'market_state',
  tradeEvaluation: 'trade_evaluation',
  tradeAlert: 'trade_alert',
  collectorHealth: 'collector_health',
  dataQuality: 'data_quality',
} as const;

export type NotifyChannel = (typeof NOTIFY_CHANNELS)[keyof typeof NOTIFY_CHANNELS];

/** Fire-and-forget `SELECT pg_notify($1, $2)`; never throws — logs and swallows failures. */
export async function notifyChannel(
  db: Database | undefined,
  channel: NotifyChannel,
  payload: unknown,
): Promise<void> {
  if (!db) return;
  try {
    const body = JSON.stringify(payload ?? {});
    // Postgres NOTIFY payloads are capped at 8000 bytes; truncate defensively rather than fail.
    const safeBody = body.length > 7800 ? JSON.stringify({ truncated: true, channel }) : body;
    await db.execute(sql`SELECT pg_notify(${channel}, ${safeBody})`);
  } catch (error) {
    log('warn', 'pg_notify failed', {
      channel,
      error: error instanceof Error ? error.message : 'unknown notify error',
    });
  }
}
