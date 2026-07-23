import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import { and, count, desc, eq } from 'drizzle-orm';
import Fastify, { type FastifyReply } from 'fastify';
import { z } from 'zod';
import { loadConfig, resetConfigCache } from '@bme/config';
import {
  candles,
  createDb,
  derivativesSnapshots,
  evaluationEvidence,
  evaluationOutcomes,
  fundingRates,
  instruments,
  marketStateEvaluations,
  openInterestSnapshots,
  positionProposals,
} from '@bme/database';
import {
  demoCandles,
  demoEvidence,
  demoInstrument,
  demoMarketStates,
  demoOutcome,
  demoProposals,
} from './demo/fixtures.js';

resetConfigCache();
const config = loadConfig();
const db = createDb(config.DATABASE_URL);
let databaseAvailable = false;
let databaseHasData = false;

const paginationSchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
const candleQuerySchema = paginationSchema.extend({
  interval: z.enum(['1m', '5m', '15m', '1h', '4h', '1d']).default('1m'),
  limit: z.coerce.number().int().min(1).max(5000).default(500),
  marketType: z.enum(['spot', 'futures']).default('spot'),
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
  return { data, demo: config.DEMO_MODE, ...extra };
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

function serialize<T>(value: T): T {
  if (value instanceof Date) return value.toISOString() as T;
  if (Array.isArray(value)) return value.map(serialize) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)])) as T;
  }
  return value;
}

function syntheticNoTrade(ticker: Awaited<ReturnType<typeof liveTicker>>) {
  return {
    id: 'live-insufficient-data',
    evaluatedAt: new Date().toISOString(),
    engineVersion: 'pending',
    structuralRegime: 'insufficient_data',
    tacticalCondition: 'indeterminate',
    positioningState: 'balanced',
    flowState: 'balanced',
    volatilityState: 'quiet',
    liquidityState: 'unknown',
    tradeability: 'insufficient_data',
    structureScore: 0,
    flowScore: 0,
    pressureScore: 0,
    temperatureScore: 0,
    confidenceScore: 0,
    confidenceBand: 'very_low',
    dataQualityScore: 0,
    summary: 'Live prices are available, but no persisted market evaluation exists yet.',
    dimensions: {},
    scenarios: {},
    expiresAt: null,
    symbol: ticker.symbol,
  };
}

async function probeDatabase(): Promise<void> {
  try {
    const rows = await db.select({ id: instruments.id }).from(instruments).limit(1);
    databaseAvailable = true;
    databaseHasData = rows.length > 0;
  } catch {
    databaseAvailable = false;
    databaseHasData = false;
  }
}

async function instrumentId(marketType: 'spot' | 'futures'): Promise<number | null> {
  const rows = await db
    .select({ id: instruments.id })
    .from(instruments)
    .where(and(eq(instruments.symbol, 'BTCUSDT'), eq(instruments.marketType, marketType)))
    .limit(1);
  return rows[0]?.id ?? null;
}

async function latestClose(
  marketType: 'spot' | 'futures',
): Promise<{ price: number; openTime: string } | null> {
  const id = await instrumentId(marketType);
  if (id == null) return null;
  const rows = await db
    .select({ close: candles.close, openTime: candles.openTime })
    .from(candles)
    .where(and(eq(candles.instrumentId, id), eq(candles.interval, '1m')))
    .orderBy(desc(candles.openTime))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { price: Number(row.close), openTime: row.openTime.toISOString() };
}

async function liveTicker() {
  const [spot, futures, funding, oi, derivative] = await Promise.all([
    latestClose('spot'),
    latestClose('futures'),
    db.select().from(fundingRates).orderBy(desc(fundingRates.fundingTime)).limit(1),
    db
      .select()
      .from(openInterestSnapshots)
      .orderBy(desc(openInterestSnapshots.observedAt))
      .limit(1),
    db
      .select()
      .from(derivativesSnapshots)
      .orderBy(desc(derivativesSnapshots.observedAt))
      .limit(1),
  ]);
  const spotPrice = spot?.price ?? null;
  const futuresPrice = futures?.price ?? null;
  const markPrice = funding[0]?.markPrice != null ? Number(funding[0].markPrice) : futuresPrice;
  const basis =
    spotPrice != null && futuresPrice != null && spotPrice !== 0
      ? ((futuresPrice - spotPrice) / spotPrice) * 100
      : null;
  return {
    symbol: 'BTCUSDT',
    spot: spotPrice,
    futures: futuresPrice,
    mark: markPrice,
    basisPercent: basis,
    basisBps: basis != null ? basis * 100 : null,
    fundingRate: funding[0]?.fundingRate != null ? Number(funding[0].fundingRate) : null,
    openInterest: oi[0]?.openInterest != null ? Number(oi[0].openInterest) : null,
    spotOpenTime: spot?.openTime ?? null,
    futuresOpenTime: futures?.openTime ?? null,
    derivativeObservedAt: derivative[0]?.observedAt?.toISOString() ?? null,
    updatedAt: new Date().toISOString(),
  };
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

      api.get('/market-state/current', async () => {
        if (config.DEMO_MODE) return envelope(demoMarketStates.at(-1));
        const rows = await db
          .select({ evaluation: marketStateEvaluations, symbol: instruments.symbol })
          .from(marketStateEvaluations)
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
          .where(eq(instruments.symbol, 'BTCUSDT'))
          .orderBy(desc(marketStateEvaluations.evaluatedAt))
          .limit(1);
        return envelope(rows[0] ? serialize({ ...rows[0].evaluation, symbol: rows[0].symbol }) : syntheticNoTrade(await liveTicker()));
      });
      api.get('/market-state/history', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        if (!query) return;
        if (config.DEMO_MODE) return envelope(paged([...demoMarketStates].reverse(), query.limit, query.offset));
        const rows = await db
          .select({ evaluation: marketStateEvaluations, symbol: instruments.symbol })
          .from(marketStateEvaluations)
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
          .where(eq(instruments.symbol, query.symbol))
          .orderBy(desc(marketStateEvaluations.evaluatedAt))
          .limit(query.limit)
          .offset(query.offset);
        const countRows = await db.select({ total: count() }).from(marketStateEvaluations)
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
          .where(eq(instruments.symbol, query.symbol));
        return envelope({ items: rows.map((row) => serialize({ ...row.evaluation, symbol: row.symbol })), limit: query.limit, offset: query.offset, total: Number(countRows[0]?.total ?? 0) });
      });
      api.get('/market-state/:id', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        if (!config.DEMO_MODE) {
          const rows = await db.select({ evaluation: marketStateEvaluations, symbol: instruments.symbol })
            .from(marketStateEvaluations).innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
            .where(eq(marketStateEvaluations.id, params.id)).limit(1);
          return rows[0]
            ? envelope(serialize({ ...rows[0].evaluation, symbol: rows[0].symbol }))
            : reply.code(404).send({ error: 'NOT_FOUND', message: 'Market state not found.' });
        }
        const value = demoMarketStates.find((item) => item.id === params.id);
        return value ? envelope(value) : reply.code(404).send({ error: 'NOT_FOUND', message: 'Market state not found.' });
      });

      api.get('/proposals/current', async () => {
        if (config.DEMO_MODE) return envelope(demoProposals[0] ?? { direction: 'none', status: 'no_trade', setupType: 'no_trade' });
        const rows = await db.select({ proposal: positionProposals, evaluation: marketStateEvaluations })
          .from(positionProposals).innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
          .where(eq(instruments.symbol, 'BTCUSDT')).orderBy(desc(positionProposals.createdAt)).limit(1);
        return envelope(rows[0] ? serialize({ ...rows[0].proposal, evaluation: rows[0].evaluation }) : {
          direction: 'none', status: 'no_trade', setupType: 'no_trade', abstentionReason: 'No persisted proposal exists yet.',
        });
      });
      api.get('/proposals/history', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        if (!query) return;
        if (config.DEMO_MODE) return envelope(paged([...demoProposals].reverse(), query.limit, query.offset));
        const rows = await db.select({ proposal: positionProposals, evaluation: marketStateEvaluations })
          .from(positionProposals).innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
          .where(eq(instruments.symbol, query.symbol)).orderBy(desc(positionProposals.createdAt)).limit(query.limit).offset(query.offset);
        const countRows = await db.select({ total: count() }).from(positionProposals)
          .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId)).where(eq(instruments.symbol, query.symbol));
        return envelope({ items: rows.map((row) => serialize({ ...row.proposal, evaluation: row.evaluation })), limit: query.limit, offset: query.offset, total: Number(countRows[0]?.total ?? 0) });
      });
      api.get('/proposals/:id', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        if (!config.DEMO_MODE) {
          const rows = await db.select({ proposal: positionProposals, evaluation: marketStateEvaluations })
            .from(positionProposals).innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
            .where(eq(positionProposals.id, params.id)).limit(1);
          return rows[0]
            ? envelope(serialize({ ...rows[0].proposal, evaluation: rows[0].evaluation }))
            : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
        }
        const value = demoProposals.find((item) => item.id === params.id);
        return value ? envelope(value) : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
      });
      api.get('/proposals/:id/evidence', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        if (!config.DEMO_MODE) {
          const rows = await db.select().from(evaluationEvidence).where(eq(evaluationEvidence.proposalId, params.id));
          const proposal = await db.select({ id: positionProposals.id }).from(positionProposals)
            .where(eq(positionProposals.id, params.id)).limit(1);
          return proposal[0]
            ? envelope(serialize(rows))
            : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
        }
        return demoProposals.some((item) => item.id === params.id)
          ? envelope(demoEvidence(params.id))
          : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal not found.' });
      });
      api.get('/proposals/:id/outcome', async (request, reply) => {
        const params = parse(idSchema, request.params, reply);
        if (!params) return;
        if (!config.DEMO_MODE) {
          const rows = await db.select().from(evaluationOutcomes).where(eq(evaluationOutcomes.proposalId, params.id))
            .orderBy(desc(evaluationOutcomes.updatedAt)).limit(1);
          return rows[0]
            ? envelope(serialize(rows[0]))
            : reply.code(404).send({ error: 'NOT_FOUND', message: 'Proposal outcome not found.' });
        }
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

      api.get('/market/ticker', async () => {
        if (config.DEMO_MODE) {
          return envelope({
            symbol: 'BTCUSDT',
            spot: 118432.5,
            futures: 118469.2,
            mark: 118450.1,
            basisPercent: 0.031,
            basisBps: 3.1,
            updatedAt: new Date().toISOString(),
          });
        }
        return envelope(await liveTicker());
      });
      api.get('/market/candles', async (request, reply) => {
        const query = parse(candleQuerySchema, request.query, reply);
        if (!query) return;
        if (config.DEMO_MODE) {
          return envelope(demoCandles(query.limit), { interval: query.interval });
        }
        const id = await instrumentId(query.marketType);
        if (id == null) {
          return reply.code(404).send({ error: 'NOT_FOUND', message: 'Instrument not found.' });
        }
        const rows = await db
          .select({
            instrumentId: candles.instrumentId,
            interval: candles.interval,
            openTime: candles.openTime,
            closeTime: candles.closeTime,
            open: candles.open,
            high: candles.high,
            low: candles.low,
            close: candles.close,
            baseVolume: candles.baseVolume,
            quoteVolume: candles.quoteVolume,
            tradeCount: candles.tradeCount,
            isClosed: candles.isClosed,
          })
          .from(candles)
          .where(and(eq(candles.instrumentId, id), eq(candles.interval, query.interval)))
          .orderBy(desc(candles.openTime))
          .limit(query.limit);
        return envelope(
          [...rows].reverse().map((row) => ({
            ...row,
            openTime: row.openTime.toISOString(),
            closeTime: row.closeTime.toISOString(),
          })),
          { interval: query.interval, marketType: query.marketType },
        );
      });
      api.get('/market/levels', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return (
          query &&
          envelope(
            paged(
              [{ id: 'demo-level-1', timeframe: '1h', levelType: 'support', price: 94500, strength: 0.82 }],
              query.limit,
              query.offset,
            ),
          )
        );
      });
      api.get('/market/liquidations', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return (
          query &&
          envelope(
            paged(
              [
                {
                  eventTime: '2025-01-01T07:59:00Z',
                  side: 'sell',
                  price: 95200,
                  quantity: 1.2,
                  notional: 114240,
                },
              ],
              query.limit,
              query.offset,
            ),
          )
        );
      });
      api.get('/market/flow', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        return (
          query &&
          envelope(
            paged(
              [{ bucketTime: '2025-01-01T07:59:00Z', interval: '1m', buyVolume: 20, sellVolume: 15, delta: 5 }],
              query.limit,
              query.offset,
            ),
          )
        );
      });
      api.get('/market/derivatives', async (request, reply) => {
        const query = parse(marketQuerySchema, request.query, reply);
        if (!query) return;
        if (config.DEMO_MODE) {
          return envelope(
            paged(
              [{ observedAt: '2025-01-01T07:59:00Z', fundingRate: 0.0001, openInterest: 120000, basisBps: 3.2 }],
              query.limit,
              query.offset,
            ),
          );
        }
        const id = await instrumentId('futures');
        if (id == null) return envelope(paged([], query.limit, query.offset));
        const rows = await db
          .select()
          .from(derivativesSnapshots)
          .where(eq(derivativesSnapshots.instrumentId, id))
          .orderBy(desc(derivativesSnapshots.observedAt))
          .limit(query.limit);
        return envelope(
          paged(
            rows.map((row) => ({
              ...row,
              observedAt: row.observedAt.toISOString(),
              nextFundingAt: row.nextFundingAt?.toISOString() ?? null,
            })),
            query.limit,
            0,
          ),
        );
      });

      api.get('/ws', { websocket: true }, async (socket) => {
        const ticker = config.DEMO_MODE
          ? { spot: 95200 }
          : await liveTicker();
        const payload = envelope({
          type: 'snapshot',
          price: 'spot' in ticker ? ticker.spot : 95200,
          ticker,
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
