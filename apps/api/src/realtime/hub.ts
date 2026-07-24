import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import postgres from 'postgres';
import type { Database } from '@bme/database';
import type { RealtimeMessage } from '@bme/shared-types';

/**
 * Postgres NOTIFY channels the API listens on. Any process (this API, a future
 * evaluation engine, or the collector) can fan a message out to all connected
 * WebSocket clients by running:
 *
 *   select pg_notify('<channel>', '{"userId": "<uuid-or-null>", "payload": { ... }}');
 *
 * `userId` scopes delivery to a single authenticated client for the "private"
 * channels (trade_evaluation, trade_alert); it is ignored for public channels.
 */
export const REALTIME_CHANNELS = [
  'market_state',
  'trade_evaluation',
  'trade_alert',
  'collector_health',
  'data_quality',
  'ticker',
] as const;

export type RealtimeChannel = (typeof REALTIME_CHANNELS)[number];

const CHANNEL_MESSAGE_TYPE: Record<RealtimeChannel, RealtimeMessage['type']> = {
  market_state: 'market_state.updated',
  trade_evaluation: 'trade_evaluation.updated',
  trade_alert: 'trade_alert.created',
  collector_health: 'collector_health.updated',
  data_quality: 'data_quality.updated',
  ticker: 'ticker.updated',
};

const PRIVATE_CHANNELS = new Set<RealtimeChannel>(['trade_evaluation', 'trade_alert']);

export interface RealtimeEvent {
  message: RealtimeMessage;
  /** null = broadcast to every connected client; otherwise only the matching authenticated user. */
  userId: string | null;
}

export type RealtimeSubscriber = (event: RealtimeEvent) => void;

export interface HubLogger {
  error(obj: unknown, msg?: string): void;
}

/**
 * Manages a dedicated LISTEN connection to Postgres and fans NOTIFY payloads
 * out to in-process subscribers (one per connected WebSocket client).
 */
export class RealtimeHub {
  private sql: ReturnType<typeof postgres> | null = null;
  private readonly subscribers = new Set<RealtimeSubscriber>();
  private readonly unlistenFns: Array<() => Promise<void>> = [];
  private started = false;

  constructor(
    private readonly connectionString: string,
    private readonly logger: HubLogger = console,
  ) {}

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.sql = postgres(this.connectionString, { max: 1, connection: { application_name: 'bme-api-realtime' } });
    await Promise.all(
      REALTIME_CHANNELS.map(async (channel) => {
        try {
          const { unlisten } = await this.sql!.listen(channel, (raw) =>
            this.handleNotification(channel, raw),
          );
          this.unlistenFns.push(unlisten);
        } catch (error) {
          this.logger.error({ err: error, channel }, 'realtime hub failed to LISTEN on channel');
        }
      }),
    );
  }

  async stop(): Promise<void> {
    await Promise.all(this.unlistenFns.map((fn) => fn().catch(() => undefined)));
    this.unlistenFns.length = 0;
    if (this.sql) {
      await this.sql.end({ timeout: 1 }).catch(() => undefined);
      this.sql = null;
    }
    this.subscribers.clear();
    this.started = false;
  }

  subscribe(subscriber: RealtimeSubscriber): () => void {
    this.subscribers.add(subscriber);
    return () => {
      this.subscribers.delete(subscriber);
    };
  }

  /** Builds and fans out a message without going through Postgres (used for in-process tests/tools). */
  publish(channel: RealtimeChannel, payload: unknown, userId: string | null = null): RealtimeMessage {
    const message = {
      type: CHANNEL_MESSAGE_TYPE[channel],
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      payload,
    } as RealtimeMessage;
    return this.emit(message, PRIVATE_CHANNELS.has(channel) ? userId : null);
  }

  /**
   * Fans an already-built RealtimeMessage to subscribers (demo playback, tests).
   * Does not touch Postgres. Private payloads should pass `userId` so only that client receives them.
   */
  emit(message: RealtimeMessage, userId: string | null = null): RealtimeMessage {
    const event: RealtimeEvent = { message, userId };
    for (const subscriber of this.subscribers) subscriber(event);
    return message;
  }

  private handleNotification(channel: RealtimeChannel, raw: string): void {
    let parsed: { userId?: string | null; payload?: unknown };
    try {
      parsed = JSON.parse(raw) as { userId?: string | null; payload?: unknown };
    } catch {
      this.logger.error({ channel, raw }, 'realtime hub received non-JSON NOTIFY payload');
      return;
    }
    const payload = 'payload' in parsed ? parsed.payload : parsed;
    this.publish(channel, payload, PRIVATE_CHANNELS.has(channel) ? (parsed.userId ?? null) : null);
  }
}

/** Sends a NOTIFY so any process's RealtimeHub (including this one) fans the message out. */
export async function notifyChannel(
  db: Database,
  channel: RealtimeChannel,
  payload: unknown,
  userId: string | null = null,
): Promise<void> {
  const body = JSON.stringify({ userId, payload });
  await db.execute(sql`select pg_notify(${channel}, ${body})`);
}
