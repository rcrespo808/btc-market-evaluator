import { randomUUID } from 'node:crypto';

/** Keep in sync with SCHEMA_VERSION in index.ts (avoid circular import). */
const DEFAULT_SCHEMA_VERSION = '2';

export type EventEnvelope<T = unknown> = {
  id: string;
  type: string;
  exchange: 'binance';
  symbol: 'BTCUSDT';
  marketType: 'spot' | 'futures';
  exchangeTimestamp: string;
  receivedTimestamp: string;
  processedTimestamp: string;
  connectionId: string;
  schemaVersion: string;
  payload: T;
};

type EventHandler<T = unknown> = (event: EventEnvelope<T>) => void | Promise<void>;

export type CreateEnvelopeInput<T> = {
  type: string;
  marketType: 'spot' | 'futures';
  exchangeTimestamp: string;
  receivedTimestamp: string;
  connectionId: string;
  payload: T;
  exchange?: 'binance';
  symbol?: 'BTCUSDT';
  id?: string;
  schemaVersion?: string;
  processedTimestamp?: string;
};

export function createEnvelope<T>(partial: CreateEnvelopeInput<T>): EventEnvelope<T> {
  return {
    id: partial.id ?? randomUUID(),
    type: partial.type,
    exchange: partial.exchange ?? 'binance',
    symbol: partial.symbol ?? 'BTCUSDT',
    marketType: partial.marketType,
    exchangeTimestamp: partial.exchangeTimestamp,
    receivedTimestamp: partial.receivedTimestamp,
    processedTimestamp: partial.processedTimestamp ?? new Date().toISOString(),
    connectionId: partial.connectionId,
    schemaVersion: partial.schemaVersion ?? DEFAULT_SCHEMA_VERSION,
    payload: partial.payload,
  };
}

/**
 * Typed in-process event bus for the collector.
 * Handlers for a given type run sequentially; per-handler errors are logged and do not abort emit.
 */
export class EventBus {
  private readonly handlers = new Map<string, Set<EventHandler>>();

  on<T = unknown>(type: string, handler: EventHandler<T>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set();
      this.handlers.set(type, set);
    }
    set.add(handler as EventHandler);
    return () => {
      set!.delete(handler as EventHandler);
      if (set!.size === 0) this.handlers.delete(type);
    };
  }

  once<T = unknown>(type: string, handler: EventHandler<T>): () => void {
    const unsubscribe = this.on<T>(type, async (event) => {
      unsubscribe();
      await handler(event);
    });
    return unsubscribe;
  }

  async emit<T = unknown>(event: EventEnvelope<T>): Promise<void> {
    const set = this.handlers.get(event.type);
    if (!set || set.size === 0) return;

    for (const handler of [...set]) {
      try {
        await handler(event);
      } catch (error) {
        console.error(`[EventBus] handler error for type="${event.type}" id="${event.id}":`, error);
      }
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}
