import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { loadConfig } from '@bme/config';
import { createDb } from '@bme/database';
import {
  demoCandles,
  demoEvidence,
  demoInstrument,
  demoMarketStates,
  demoOutcome,
  demoProposals,
} from './demo/fixtures.js';

const config = loadConfig({ ...process.env, DEMO_MODE: process.env.DEMO_MODE ?? 'true' });
const db = config.DEMO_MODE ? null : createDb(config.DATABASE_URL);
let databaseAvailable = false;
let databaseHasData = false;

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
const candleQuerySchema = paginationSchema.extend({
  interval: z.enum(['1m', '5m', '15m', '1h', '4h', '1d']).default('1m'),
  limit: z.coerce.number().int().min(1).max(5000).default(500),
  start: z.coerce.date().optional(),
  end: z.coerce.date().optional(),
});
const marketQuerySchema = paginationSchema.extend({
  symbol: z.literal('BTCUSDT').default('BTCUSDT'),
  marketType: z.enum(['spot', 'futures']).optional(),
  start: z.coerce.date().optional(),
  end: z.coerce.date().optional(),
});
const idSchema = z.object({ id: z.string().min(1).max(128) });

function envelope(data: unknown, extra: Record<string, unknown> = {}) {
  return { data, demo: config.DEMO_MODE || !databaseHasData, ...extra };
}

function parse<T extends z.ZodTypeAny>(
  schema: T,
  value: unknown,
  reply: FastifyReply,
): z.output<T> | undefined {
  const result = schema.safeParse(value);
  if (!result.success) {
    void reply.code(400).send({
      error: 'VALIDATION_ERROR',
      message: 'Invalid request parameters.',
      details: result.error.flatten(),
    });
    return undefined;
  }
  return result.data;
}

function paged<T>(items: T[], limit: number, offset: number) {
  return { items: items.slice(offset, offset + limit), limit, offset, total: items.length };
}

async function probeDatabase(): Promise<void> {
  if (!db || config.DEMO_MODE) {
    databaseAvailable = false;
    databaseHasData = false;
    return;
  }
  try {
    const result = await db.execute('select exists(select 1 from instruments) as exists' as never);
    const row = (result as unknown as Array<{ exists?: boolean }>)[0];
    databaseAvailable = true;
    databaseHasData = row?.exists === true;
  } catch {
    databaseAvailable = false;
    databaseHasData = false;
  }
}

async function main() {
  await probeDatabase();
  const app = Fastify({
    logger: { level: config.LOG_LEVEL },
    trustProxy: true,
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, 'request failed');
    const requestError = error as { statusCode?: number; message?: string };
    const statusCode =
      requestError.statusCode && requestError.statusCode < 500 ? requestError.statusCode : 500;
    void reply.code(statusCode).send({
      error: statusCode === 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
      message: statusCode === 500 ? 'An unexpected error occurred.' : requestError.message,
    });
  });

  await app.register(helmet);
  await app.register(cors, { origin: true, credentials: false });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  await app.register(websocket);
  await app.register(swagger, {
    openapi: {
      info: { title: 'BTC Market Evaluator API', version: '0.1.0' },
      servers: [{ url: '/api/v1' }],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/documentation' });

  app.get('/live', async () => ({ status: 'live' }));
  app.get('/ready', async (_request, reply) => {
    if (!config.DEMO_MODE && !databaseAvailable) {
      return reply.code(503).send({ status: 'not_ready', database: false });
    }
    return { status: 'ready', demo: config.DEMO_MODE, database: databaseAvailable };
  });

  await app.register(
    async (api) => {
      api.get('/health', async () =>
        envelope({
          status: 'healthy',
          database: databaseAvailable ? 'connected' : 'unavailable',
          collectors: config.DEMO_MODE ? 'demo' : 'unknown',
        }),
      );
      api.get('/health/collectors', async () =>
        envelope([{ connector: 'binance', stream: 'demo', status: 'healthy', lastEventAt: new Date().toISOString() }]),
      );
      api.get('/health/data-quality', async () =>
        envelope({ score: 96, state: 'excellent', missingStreams: [], staleStreams: [] }),
      );

      api.get('/instruments', async (request, reply) => {
        const query = parse(paginationSchema, request.query, reply);
        return query && envelope(paged([demoInstrument], query.limit, query.offset));
      });
      api.get('/instruments/BTCUSDT', async () => envelope(demoInstrument));

      api.get('/market-state/current', async () => envelope(demoMarketStates.at(-1)));
      api.get('/market-state/history', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return query && envelope(paged([...demoMarketStates].reverse(), query.limit, query.offset));
      });
      api.get('/market-state/:id', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        const value = demoMarketStates.find((item) => item.id === params.id);
        return value ? envelope(value) : reply.code(404).send({ error: 'NOT_FOUND', message: 'Market state not found.' });
      });

      api.get('/proposals/current', async () =>
        envelope(demoProposals[0] ?? { direction: 'none', status: 'no_trade', setupType: 'no_trade' }),
      );
      api.get('/proposals/history', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return query && envelope(paged([...demoProposals].reverse(), query.limit, query.offset));
      });
      api.get('/proposals/:id', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        const value = demoProposals.find((item) => item.id === params.id);
        return value ? envelope(value) : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
      });
      api.get('/proposals/:id/evidence', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        return demoProposals.some((item) => item.id === params.id)
          ? envelope(demoEvidence(params.id))
          : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
      });
      api.get('/proposals/:id/outcome', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        return demoProposals.some((item) => item.id === params.id)
          ? envelope(demoOutcome(params.id))
          : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
      });
      api.get('/outcomes/summary', async () =>
        envelope({ total: demoProposals.length, target1: 4, invalidated: 1, active: 1, winRate: 0.67 }),
      );
      api.get('/outcomes/by-setup', async () =>
        envelope([{ setupType: 'breakout_acceptance', total: 4, winRate: 0.75 }]),
      );
      api.get('/outcomes/by-regime', async () =>
        envelope([{ regime: 'bull_trend', total: 3, winRate: 0.67 }]),
      );

      api.get('/market/candles', async (request, reply) => {
        const query = parse(candleQuerySchema, request.query, reply);
        return query && envelope(demoCandles(query.limit), { interval: query.interval });
      });
      api.get('/market/levels', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return query && envelope(paged([{ id: 'demo-level-1', timeframe: '1h', levelType: 'support', price: 94500, strength: 0.82 }], query.limit, query.offset));
      });
      api.get('/market/liquidations', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return query && envelope(paged([{ eventTime: '2025-01-01T07:59:00Z', side: 'sell', price: 95200, quantity: 1.2, notional: 114240 }], query.limit, query.offset));
      });
      api.get('/market/flow', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return query && envelope(paged([{ bucketTime: '2025-01-01T07:59:00Z', interval: '1m', buyVolume: 20, sellVolume: 15, delta: 5 }], query.limit, query.offset));
      });
      api.get('/market/derivatives', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return query && envelope(paged([{ observedAt: '2025-01-01T07:59:00Z', fundingRate: 0.0001, openInterest: 120000, basisBps: 3.2 }], query.limit, query.offset));
      });

      api.get('/ws', { websocket: true }, (socket) => {
        const payload = envelope({
          type: 'snapshot',
          price: 95200,
          marketState: demoMarketStates.at(-1),
          proposal: demoProposals[0],
          health: { status: 'healthy' },
          liquidations: [],
          dimensionScores: demoMarketStates.at(-1)?.dimensions,
        });
        socket.send(JSON.stringify(payload));
      });
    },
    { prefix: '/api/v1' },
  );

  await app.listen({ host: '0.0.0.0', port: config.API_PORT });
}

void main();
