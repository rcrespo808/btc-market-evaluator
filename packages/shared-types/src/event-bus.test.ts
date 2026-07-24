import { describe, expect, it, vi } from 'vitest';
import { EventBus, createEnvelope } from './event-bus.js';
import { SCHEMA_VERSION } from './index.js';

describe('createEnvelope', () => {
  it('fills id, defaults, and payload fields', () => {
    const envelope = createEnvelope({
      type: 'SpotTradeReceived',
      marketType: 'spot',
      exchangeTimestamp: '2026-07-24T12:00:00.000Z',
      receivedTimestamp: '2026-07-24T12:00:00.050Z',
      connectionId: 'conn-1',
      payload: { price: '65000' },
    });

    expect(envelope.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(envelope.exchange).toBe('binance');
    expect(envelope.symbol).toBe('BTCUSDT');
    expect(envelope.schemaVersion).toBe(SCHEMA_VERSION);
    expect(envelope.processedTimestamp).toBeTruthy();
    expect(envelope.payload).toEqual({ price: '65000' });
  });

  it('respects explicit id and schemaVersion', () => {
    const envelope = createEnvelope({
      id: 'fixed-id',
      schemaVersion: '2',
      type: 'CandleClosed',
      marketType: 'futures',
      exchangeTimestamp: '2026-07-24T12:00:00.000Z',
      receivedTimestamp: '2026-07-24T12:00:00.050Z',
      processedTimestamp: '2026-07-24T12:00:00.100Z',
      connectionId: 'conn-2',
      payload: { interval: '1m' },
    });

    expect(envelope.id).toBe('fixed-id');
    expect(envelope.schemaVersion).toBe('2');
    expect(envelope.processedTimestamp).toBe('2026-07-24T12:00:00.100Z');
  });
});

describe('EventBus', () => {
  it('subscribes and emits to matching handlers', async () => {
    const bus = new EventBus();
    const seen: string[] = [];

    bus.on<{ n: number }>('SpotTradeReceived', (event) => {
      seen.push(`a:${event.payload.n}`);
    });
    bus.on<{ n: number }>('SpotTradeReceived', async (event) => {
      seen.push(`b:${event.payload.n}`);
    });
    bus.on('Other', () => {
      seen.push('other');
    });

    await bus.emit(
      createEnvelope({
        type: 'SpotTradeReceived',
        marketType: 'spot',
        exchangeTimestamp: '2026-07-24T12:00:00.000Z',
        receivedTimestamp: '2026-07-24T12:00:00.050Z',
        connectionId: 'conn-1',
        payload: { n: 7 },
      }),
    );

    expect(seen).toEqual(['a:7', 'b:7']);
  });

  it('unsubscribes with the returned disposer', async () => {
    const bus = new EventBus();
    const handler = vi.fn();
    const unsubscribe = bus.on('FundingUpdated', handler);

    unsubscribe();
    await bus.emit(
      createEnvelope({
        type: 'FundingUpdated',
        marketType: 'futures',
        exchangeTimestamp: '2026-07-24T12:00:00.000Z',
        receivedTimestamp: '2026-07-24T12:00:00.050Z',
        connectionId: 'conn-1',
        payload: { fundingRate: '0.0001' },
      }),
    );

    expect(handler).not.toHaveBeenCalled();
  });

  it('runs once handlers a single time', async () => {
    const bus = new EventBus();
    const handler = vi.fn();
    bus.once('MarkPriceUpdated', handler);

    const event = createEnvelope({
      type: 'MarkPriceUpdated',
      marketType: 'futures',
      exchangeTimestamp: '2026-07-24T12:00:00.000Z',
      receivedTimestamp: '2026-07-24T12:00:00.050Z',
      connectionId: 'conn-1',
      payload: { markPrice: '65000' },
    });

    await bus.emit(event);
    await bus.emit(event);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('continues emit when a handler throws', async () => {
    const bus = new EventBus();
    const second = vi.fn();
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    bus.on('DataQualityChanged', () => {
      throw new Error('boom');
    });
    bus.on('DataQualityChanged', second);

    await bus.emit(
      createEnvelope({
        type: 'DataQualityChanged',
        marketType: 'spot',
        exchangeTimestamp: '2026-07-24T12:00:00.000Z',
        receivedTimestamp: '2026-07-24T12:00:00.050Z',
        connectionId: 'conn-1',
        payload: { score: 10, state: 'poor', reasons: ['stale'] },
      }),
    );

    expect(second).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('clear removes all handlers', async () => {
    const bus = new EventBus();
    const handler = vi.fn();
    bus.on('OpenInterestUpdated', handler);
    bus.clear();

    await bus.emit(
      createEnvelope({
        type: 'OpenInterestUpdated',
        marketType: 'futures',
        exchangeTimestamp: '2026-07-24T12:00:00.000Z',
        receivedTimestamp: '2026-07-24T12:00:00.050Z',
        connectionId: 'conn-1',
        payload: { openInterest: '100' },
      }),
    );

    expect(handler).not.toHaveBeenCalled();
  });
});
