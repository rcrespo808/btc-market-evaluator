import { desc } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { collectorHealth, marketSnapshots } from '@bme/database';
import type { AppContext } from '../lib/context.js';
import { envelope, serialize } from '../lib/http.js';

const DEMO_COLLECTORS = [
  { connector: 'binance', stream: 'spot-trades', status: 'healthy', lastEventAt: new Date().toISOString() },
  { connector: 'binance', stream: 'futures-trades', status: 'healthy', lastEventAt: new Date().toISOString() },
  { connector: 'binance', stream: 'liquidations', status: 'healthy', lastEventAt: new Date().toISOString() },
];

const STALE_THRESHOLD_MS = 60_000;

function scoreToState(score: number): 'excellent' | 'good' | 'degraded' | 'poor' | 'unusable' {
  if (score >= 85) return 'excellent';
  if (score >= 70) return 'good';
  if (score >= 50) return 'degraded';
  if (score >= 30) return 'poor';
  return 'unusable';
}

async function computeDataQuality(ctx: AppContext) {
  const [latestSnapshot] = await ctx.db
    .select()
    .from(marketSnapshots)
    .orderBy(desc(marketSnapshots.evaluatedAt))
    .limit(1);

  if (latestSnapshot?.dataQualityScore != null) {
    return {
      score: latestSnapshot.dataQualityScore,
      state: latestSnapshot.dataQualityState ?? scoreToState(latestSnapshot.dataQualityScore),
      missingStreams: [] as string[],
      staleStreams: [] as string[],
      updatedAt: latestSnapshot.evaluatedAt.toISOString(),
    };
  }

  const collectors = await ctx.db.select().from(collectorHealth);
  if (collectors.length === 0) {
    return {
      score: 0,
      state: 'unusable' as const,
      missingStreams: ['no collector health data available'],
      staleStreams: [] as string[],
      updatedAt: new Date().toISOString(),
    };
  }

  const now = Date.now();
  const staleStreams: string[] = [];
  const missingStreams: string[] = [];
  for (const row of collectors) {
    const label = `${row.connector}/${row.stream}`;
    if (row.status !== 'healthy') {
      missingStreams.push(label);
      continue;
    }
    const lastEvent = row.lastEventAt?.getTime() ?? null;
    if (lastEvent === null || now - lastEvent > STALE_THRESHOLD_MS) {
      staleStreams.push(label);
    }
  }
  const degraded = staleStreams.length + missingStreams.length;
  const score = Math.round(Math.max(0, (1 - degraded / collectors.length) * 100));
  return {
    score,
    state: scoreToState(score),
    missingStreams,
    staleStreams,
    updatedAt: new Date().toISOString(),
  };
}

export function healthRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.get('/health', async () => {
      const collectors = ctx.config.DEMO_MODE
        ? DEMO_COLLECTORS
        : serialize(await ctx.db.select().from(collectorHealth));
      const anyUnhealthy = collectors.some((c) => c.status !== 'healthy');
      const status = ctx.config.DEMO_MODE
        ? 'healthy'
        : !ctx.health.databaseAvailable
          ? 'unhealthy'
          : anyUnhealthy
            ? 'degraded'
            : 'healthy';
      return envelope(ctx.config, {
        status,
        database: ctx.health.databaseAvailable ? 'connected' : 'unavailable',
        collectors,
      });
    });

    app.get('/health/collectors', async () => {
      if (ctx.config.DEMO_MODE) return envelope(ctx.config, DEMO_COLLECTORS);
      const rows = await ctx.db.select().from(collectorHealth);
      return envelope(ctx.config, serialize(rows));
    });

    app.get('/health/data-quality', async () => {
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, { score: 96, state: 'excellent', missingStreams: [], staleStreams: [] });
      }
      return envelope(ctx.config, await computeDataQuality(ctx));
    });
  };
}
