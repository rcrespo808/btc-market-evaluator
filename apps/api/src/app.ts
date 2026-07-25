import type { AppConfig } from '@bme/config';
import cors, { type FastifyCorsOptions } from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { createAuthenticator } from './auth.js';
import { createContext, probeDatabase, type AppContext } from './lib/context.js';
import { healthRoutes } from './routes/health.js';
import { instrumentsRoutes } from './routes/instruments.js';
import { marketRoutes } from './routes/market.js';
import { marketStateRoutes } from './routes/market-state.js';
import { notificationsRoutes } from './routes/notifications.js';
import { outcomesRoutes } from './routes/outcomes.js';
import { proposalsRoutes } from './routes/proposals.js';
import { tradeEvaluationsRoutes } from './routes/trade-evaluations.js';
import { tradesRoutes } from './routes/trades.js';
import { wsRoutes } from './routes/ws.js';
import { RealtimeHub } from './realtime/hub.js';
import { demoRoutes } from './demo/playback.js';

/**
 * Production CORS policy: only the configured Vercel domain(s) (or CORS_ALLOWED_ORIGINS)
 * may call the API from a browser — no wildcard on authenticated routes. Non-production
 * environments (dev, test, demo) reflect any origin for local tooling convenience.
 */
function resolveCorsOrigin(config: AppConfig): NonNullable<FastifyCorsOptions['origin']> {
  if (config.NODE_ENV !== 'production') return true;

  const defaultOrigins = ['https://btc-market-evaluator-web.vercel.app'];
  const configured = (config.CORS_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const allowed = new Set([...defaultOrigins, ...configured]);

  return (origin, callback) => {
    // Non-browser / server-to-server requests (curl, health checks) send no Origin header.
    if (!origin || allowed.has(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error(`Origin ${origin} is not allowed by CORS policy.`), false);
  };
}

export interface BuiltApp {
  app: FastifyInstance;
  ctx: AppContext;
  hub: RealtimeHub;
}

export interface BuildAppOptions {
  env?: NodeJS.ProcessEnv;
  /** Skip opening a real Postgres LISTEN connection (used by unit tests that don't need realtime). */
  startRealtimeHub?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<BuiltApp> {
  const ctx = createContext(options.env);
  await probeDatabase(ctx);

  const app = Fastify({
    logger: { level: ctx.config.LOG_LEVEL },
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
  await app.register(cors, { origin: resolveCorsOrigin(ctx.config), credentials: false });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  await app.register(websocket);
  await app.register(swagger, {
    openapi: {
      info: { title: 'BTC Market Evaluator API', version: '0.2.0' },
      servers: [{ url: '/api/v1' }],
    },
  });
  await app.register(swaggerUi, { routePrefix: '/documentation' });

  app.get('/live', async () => ({ status: 'live' }));
  app.get('/ready', async (_request, reply) => {
    if (!ctx.config.DEMO_MODE && !ctx.health.databaseAvailable) {
      return reply.code(503).send({ status: 'not_ready', database: false });
    }
    return { status: 'ready', demo: ctx.config.DEMO_MODE, database: ctx.health.databaseAvailable };
  });

  const authenticator = createAuthenticator(ctx);
  const hub = new RealtimeHub(ctx.config.DATABASE_URL, app.log);
  const shouldStartHub = options.startRealtimeHub ?? !ctx.config.DEMO_MODE;
  if (shouldStartHub) {
    await hub.start();
  }

  await app.register(
    async (api) => {
      authenticator.attach(api);
      await api.register(healthRoutes(ctx));
      await api.register(instrumentsRoutes(ctx));
      await api.register(marketRoutes(ctx));
      await api.register(marketStateRoutes(ctx));
      await api.register(proposalsRoutes(ctx));
      await api.register(outcomesRoutes(ctx));
      await api.register(tradesRoutes(ctx, hub));
      await api.register(tradeEvaluationsRoutes(ctx));
      await api.register(notificationsRoutes(ctx));
      await api.register(wsRoutes(ctx, hub, authenticator));
      if (ctx.config.DEMO_MODE) {
        await api.register(demoRoutes(ctx, hub));
      }
    },
    { prefix: '/api/v1' },
  );

  app.addHook('onClose', async () => {
    await hub.stop();
  });

  return { app, ctx, hub };
}
