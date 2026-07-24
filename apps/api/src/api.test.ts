import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { demoInstrument, demoMarketStates, demoProposals } from './demo/fixtures.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  process.env.TEST_DATABASE_URL ??
  'postgresql://bme:bme@localhost:5432/btc_market_evaluator';
const TEST_JWT_SECRET = 'unit-test-only-supabase-jwt-secret-value';

function liveEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return {
    ...process.env,
    DEMO_MODE: 'false',
    DATABASE_URL: TEST_DATABASE_URL,
    SUPABASE_JWT_SECRET: TEST_JWT_SECRET,
    ...overrides,
  };
}

function demoEnv(overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { ...process.env, DEMO_MODE: 'true', DATABASE_URL: TEST_DATABASE_URL, ...overrides };
}

async function signToken(userId: string, email?: string): Promise<string> {
  const secret = new TextEncoder().encode(TEST_JWT_SECRET);
  return new SignJWT({ email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(secret);
}

const validTradePayload = {
  instrument: 'BTCUSDT',
  marketType: 'spot',
  direction: 'long',
  status: 'idea',
  entryType: 'limit',
  entryPrice: '100000',
  stopPrice: '95000',
  targets: ['105000', '110000'],
  timeframe: 'swing',
};

describe('demo fixtures', () => {
  it('includes eight market scenarios', () => {
    expect(demoMarketStates).toHaveLength(8);
  });

  it('labels BTCUSDT instrument', () => {
    expect(demoInstrument.symbol).toBe('BTCUSDT');
  });

  it('includes no_trade proposals', () => {
    expect(demoProposals.some((p) => p.status === 'no_trade')).toBe(true);
  });
});

describe('live mode (empty database)', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await buildApp({ env: liveEnv(), startRealtimeHub: false }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('marks every success envelope as live, non-demo, with a timestamp', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/market/ticker' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.demo).toBe(false);
    expect(body.live).toBe(true);
    expect(typeof body.dataTimestamp).toBe('string');
    expect(Number.isNaN(Date.parse(body.dataTimestamp))).toBe(false);
  });

  it('returns an empty flow bucket list instead of demo fixtures', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/market/flow' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.demo).toBe(false);
    expect(body.data.items).toEqual([]);
    expect(body.data.total).toBe(0);
  });

  it('returns empty liquidation buckets and events instead of demo fixtures', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/market/liquidations' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.demo).toBe(false);
    expect(body.data.buckets.items).toEqual([]);
    expect(body.data.recentEvents).toEqual([]);
  });

  it('returns an empty market levels list instead of demo fixtures', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/market/levels' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.data.items).toEqual([]);
  });

  it('returns zeroed outcome aggregates instead of demo fixtures', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/outcomes/summary' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.demo).toBe(false);
    expect(body.data.total).toBe(0);
    expect(body.data.winRate).toBe(0);
    expect(body.data).not.toMatchObject({ total: 8 }); // would indicate the demo fixture leaked through
  });

  it('returns 404, not a demo fixture, for an unknown instrument-scoped lookup', async () => {
    const res = await app.inject({ method: 'GET', url: `/api/v1/proposals/${randomUUID()}` });
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toBe('NOT_FOUND');
  });

  it('rejects malformed query parameters with a structured validation error', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/market/candles?limit=999999' });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(body.details).toBeDefined();
  });

  it('rejects unauthenticated access to trade endpoints', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/trades' });
    expect(res.statusCode).toBe(401);
    expect(res.json().error).toBe('UNAUTHORIZED');
  });

  it('rejects a trade intent that fails semantic validation with structured errors', async () => {
    const token = await signToken(randomUUID());
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/trades',
      headers: { authorization: `Bearer ${token}` },
      payload: { ...validTradePayload, stopPrice: '101000' }, // stop above entry on a long: invalid
    });
    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.error).toBe('VALIDATION_ERROR');
    expect(Array.isArray(body.details.formErrors)).toBe(true);
    expect(body.details.formErrors.length).toBeGreaterThan(0);
  });

  it('creates, fetches, and enforces per-user ownership on trades', async () => {
    const ownerId = randomUUID();
    const strangerId = randomUUID();
    const ownerToken = await signToken(ownerId);
    const strangerToken = await signToken(strangerId);

    const created = await app.inject({
      method: 'POST',
      url: '/api/v1/trades',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: validTradePayload,
    });
    expect(created.statusCode).toBe(201);
    const trade = created.json().data;
    expect(trade.userId).toBe(ownerId);
    expect(trade.lifecycleState).toBe('draft');

    const ownerGet = await app.inject({
      method: 'GET',
      url: `/api/v1/trades/${trade.id}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(ownerGet.statusCode).toBe(200);
    expect(ownerGet.json().data.id).toBe(trade.id);

    const strangerGet = await app.inject({
      method: 'GET',
      url: `/api/v1/trades/${trade.id}`,
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    expect(strangerGet.statusCode).toBe(404);
    expect(strangerGet.json().error).toBe('NOT_FOUND');

    const strangerDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/trades/${trade.id}`,
      headers: { authorization: `Bearer ${strangerToken}` },
    });
    expect(strangerDelete.statusCode).toBe(404);

    const ownerDelete = await app.inject({
      method: 'DELETE',
      url: `/api/v1/trades/${trade.id}`,
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(ownerDelete.statusCode).toBe(204);
  });

  it('rejects an invalid or expired bearer token as unauthenticated (not a 500)', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/trades',
      headers: { authorization: 'Bearer not-a-real-jwt' },
    });
    expect(res.statusCode).toBe(401);
  });
});

describe('demo mode', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ app } = await buildApp({ env: demoEnv(), startRealtimeHub: false }));
  });

  afterAll(async () => {
    await app.close();
  });

  it('marks envelopes as demo and non-live', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/v1/market/flow' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.demo).toBe(true);
    expect(body.live).toBe(false);
    expect(body.data.items.length).toBeGreaterThan(0);
    expect(body.data.spotVsFutures).toBeDefined();
  });

  it('lists deterministic demo scenarios and starts playback without writing to the DB', async () => {
    const list = await app.inject({ method: 'GET', url: '/api/v1/demo/scenarios' });
    expect(list.statusCode).toBe(200);
    const listed = list.json();
    expect(listed.demo).toBe(true);
    expect(listed.data.scenarios.length).toBeGreaterThanOrEqual(11);

    const play = await app.inject({
      method: 'POST',
      url: '/api/v1/demo/scenarios/spot-led-bullish-reclaim/play',
      payload: { speed: 8 },
    });
    expect(play.statusCode).toBe(200);
    expect(play.json().data.playing).toBe(true);
    expect(play.json().data.scenarioId).toBe('spot-led-bullish-reclaim');

    const stop = await app.inject({ method: 'POST', url: '/api/v1/demo/playback/stop' });
    expect(stop.statusCode).toBe(200);
    expect(stop.json().data.playing).toBe(false);
  });

  it('serves spot/futures flow and liquidation cascade fixtures', async () => {
    const liq = await app.inject({ method: 'GET', url: '/api/v1/market/liquidations' });
    expect(liq.statusCode).toBe(200);
    expect(liq.json().data.buckets.items.length).toBeGreaterThan(1);
    expect(liq.json().data.recentEvents.length).toBeGreaterThan(0);
  });

  it('allows the x-demo-user-id escape hatch for authenticated trade routes', async () => {
    const demoUserId = randomUUID();
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/trades',
      headers: { 'x-demo-user-id': demoUserId },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.items).toEqual([]);
  });
});
