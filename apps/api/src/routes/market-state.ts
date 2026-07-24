import { count, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { instruments, marketStateEvaluations } from '@bme/database';
import { demoMarketStates } from '../demo/fixtures.js';
import type { AppContext } from '../lib/context.js';
import { envelope, idSchema, marketQuerySchema, notFound, paged, parse, serialize } from '../lib/http.js';
import { liveTicker, syntheticNoTrade } from '../lib/market-data.js';

export function marketStateRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.get('/market-state/current', async () => {
      if (ctx.config.DEMO_MODE) return envelope(ctx.config, demoMarketStates.at(-1));
      const rows = await ctx.db
        .select({ evaluation: marketStateEvaluations, symbol: instruments.symbol })
        .from(marketStateEvaluations)
        .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
        .where(eq(instruments.symbol, 'BTCUSDT'))
        .orderBy(desc(marketStateEvaluations.evaluatedAt))
        .limit(1);
      return envelope(
        ctx.config,
        rows[0]
          ? serialize({ ...rows[0].evaluation, symbol: rows[0].symbol })
          : syntheticNoTrade(await liveTicker(ctx)),
      );
    });

    app.get('/market-state/history', async (request, reply) => {
      const query = parse(marketQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, paged([...demoMarketStates].reverse(), query.limit, query.offset));
      }
      const rows = await ctx.db
        .select({ evaluation: marketStateEvaluations, symbol: instruments.symbol })
        .from(marketStateEvaluations)
        .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
        .where(eq(instruments.symbol, query.symbol))
        .orderBy(desc(marketStateEvaluations.evaluatedAt))
        .limit(query.limit)
        .offset(query.offset);
      const countRows = await ctx.db
        .select({ total: count() })
        .from(marketStateEvaluations)
        .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
        .where(eq(instruments.symbol, query.symbol));
      return envelope(ctx.config, {
        items: rows.map((row) => serialize({ ...row.evaluation, symbol: row.symbol })),
        limit: query.limit,
        offset: query.offset,
        total: Number(countRows[0]?.total ?? 0),
      });
    });

    app.get('/market-state/:id', async (request, reply) => {
      const params = parse(idSchema, request.params, reply);
      if (!params) return;
      if (!ctx.config.DEMO_MODE) {
        const rows = await ctx.db
          .select({ evaluation: marketStateEvaluations, symbol: instruments.symbol })
          .from(marketStateEvaluations)
          .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
          .where(eq(marketStateEvaluations.id, params.id))
          .limit(1);
        return rows[0]
          ? envelope(ctx.config, serialize({ ...rows[0].evaluation, symbol: rows[0].symbol }))
          : notFound(reply, 'Market state not found.');
      }
      const value = demoMarketStates.find((item) => item.id === params.id);
      return value ? envelope(ctx.config, value) : notFound(reply, 'Market state not found.');
    });
  };
}
