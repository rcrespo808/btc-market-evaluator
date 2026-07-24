import { SCHEMA_VERSION, type MarketType, type NormalizedEventEnvelope } from '@bme/shared-types';
import type { BinanceEventPayload, EventContext } from './types.js';

const stringValue = (value: unknown): string | null => (typeof value === 'string' || typeof value === 'number' ? String(value) : null);
const numberValue = (value: unknown): number | null => (typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : null);

export function normalizeBinanceEvent(
  input: BinanceEventPayload,
  context: EventContext,
): NormalizedEventEnvelope {
  const payload = ('data' in input && input.data && typeof input.data === 'object'
    ? input.data
    : input) as BinanceEventPayload;
  const symbol = stringValue(payload.s) ?? '';
  const eventTypeRaw = stringValue(payload.e) ?? stringValue(input.stream)?.split('@').slice(1).join('@') ?? 'unknown';
  const eventType =
    eventTypeRaw === 'markPrice' || eventTypeRaw.startsWith('markPrice@')
      ? 'markPriceUpdate'
      : eventTypeRaw === 'depth' || eventTypeRaw.startsWith('depth@')
        ? 'depthUpdate'
        : eventTypeRaw;
  const exchangeTimestamp = numberValue(payload.E) ?? numberValue(payload.T) ?? context.receivedTimestamp ?? Date.now();
  const receivedTimestamp = context.receivedTimestamp ?? Date.now();
  const sequenceId = stringValue(payload.u) ?? stringValue(payload.a) ?? stringValue(payload.t) ?? null;
  return {
    exchange: 'binance',
    symbol,
    marketType: context.marketType,
    eventType,
    exchangeTimestamp,
    receivedTimestamp,
    processedTimestamp: Date.now(),
    sequenceId,
    connectionId: context.connectionId,
    schemaVersion: SCHEMA_VERSION,
    payload: normalizePayload(payload),
  };
}

function normalizePayload(payload: BinanceEventPayload): BinanceEventPayload {
  if (payload.e !== 'aggTrade') return payload;
  const buyerMaker = Boolean(payload.m);
  return { ...payload, aggressorSide: buyerMaker ? 'sell' : 'buy' };
}

export function streamName(symbol: string, stream: string): string {
  return `${symbol.toLowerCase()}@${stream}`;
}

export function combinedStreamPath(streams: readonly string[]): string {
  return `/stream?streams=${streams.join('/')}`;
}
