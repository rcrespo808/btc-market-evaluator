import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  BinanceSpotRestClient, DuplicateDetector, LocalOrderBook, OrderBookFeatures, normalizeBinanceEvent,
} from './index.js';

const fixture = <T>(name: string): T => JSON.parse(readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), 'utf8')) as T;
const aggTradeFixture = fixture<Record<string, unknown>>('spot-agg-trade.json');
const snapshotFixture = fixture<{ lastUpdateId: number; bids: [string, string][]; asks: [string, string][] }>('spot-depth-snapshot.json');
const normalizedSnapshot = {
  lastUpdateId: snapshotFixture.lastUpdateId,
  bids: snapshotFixture.bids.map(([price, quantity]) => ({ price, quantity })),
  asks: snapshotFixture.asks.map(([price, quantity]) => ({ price, quantity })),
};

describe('Binance connectors', () => {
  it('normalizes recorded agg trades with the documented aggressor side', () => {
    const event = normalizeBinanceEvent(aggTradeFixture, {
      marketType: 'spot', connectionId: 'fixture-connection', receivedTimestamp: 1_720_000_000_200,
    });
    expect(event.symbol).toBe('BTCUSDT');
    expect(event.payload).toMatchObject({ aggressorSide: 'sell' });
    expect(event.schemaVersion).toBe('2');
  });

  it('synchronizes a local book and calculates features from fixtures', async () => {
    const book = new LocalOrderBook(async () => normalizedSnapshot);
    await book.synchronize();
    await book.applyDiff({
      eventTime: 1, symbol: 'BTCUSDT', firstUpdateId: 101, finalUpdateId: 101,
      bids: [{ price: '100.00', quantity: '4.0' }], asks: [{ price: '100.10', quantity: '0' }],
    });
    const features = OrderBookFeatures.calculate(book);
    expect(features.bestBid).toEqual({ price: '100.00', quantity: '4.0' });
    expect(features.bestAsk).toEqual({ price: '100.20', quantity: '8.0' });
    expect(features.bookPressure).toBe('sell');
  });

  it('uses fixture responses without a live REST request', async () => {
    const client = new BinanceSpotRestClient({
      baseUrl: 'https://fixture.binance.test',
      fetch: async () => new Response(JSON.stringify(snapshotFixture), { status: 200 }),
    });
    await expect(client.depth('BTCUSDT')).resolves.toEqual(normalizedSnapshot);
  });

  it('identifies duplicate event ids', () => {
    const detector = new DuplicateDetector();
    expect(detector.isDuplicate('98123')).toBe(false);
    expect(detector.isDuplicate('98123')).toBe(true);
  });
});
