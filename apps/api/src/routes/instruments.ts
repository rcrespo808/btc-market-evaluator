import { asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { instruments } from '@bme/database';
import { demoInstrument } from '../demo/fixtures.js';
import type { AppContext } from '../lib/context.js';
import { envelope, notFound, paged, paginationSchema, parse, serialize } from '../lib/http.js';

export function instrumentsRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.get('/instruments', async (request, reply) => {
      const query = parse(paginationSchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, paged([demoInstrument], query.limit, query.offset));
      }
      const rows = await ctx.db
        .select()
        .from(instruments)
        .orderBy(asc(instruments.id))
        .limit(query.limit)
        .offset(query.offset);
      const total = await ctx.db.select({ id: instruments.id }).from(instruments);
      return envelope(ctx.config, { items: serialize(rows), limit: query.limit, offset: query.offset, total: total.length });
    });

    app.get('/instruments/BTCUSDT', async (_request, reply) => {
      if (ctx.config.DEMO_MODE) return envelope(ctx.config, demoInstrument);
      const rows = await ctx.db
        .select()
        .from(instruments)
        .where(eq(instruments.symbol, 'BTCUSDT'))
        .orderBy(asc(instruments.marketType))
        .limit(1);
      return rows[0]
        ? envelope(ctx.config, serialize(rows[0]))
        : notFound(reply, 'Instrument not found.');
    });
  };
}
