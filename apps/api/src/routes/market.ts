import { and, asc, desc, eq, gte, lte } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import {
  candles,
  derivativesSnapshots,
  liquidationBuckets,
  liquidationEvents,
  marketLevels,
  tradeFlowBuckets,
} from '@bme/database';
import { demoCandles, demoFlowBuckets, demoLiquidationFlow } from '../demo/fixtures.js';
import type { AppContext } from '../lib/context.js';
import {
  candleQuerySchema,
  envelope,
  flowQuerySchema,
  liquidationQuerySchema,
  marketQuerySchema,
  notFound,
  parse,
  serialize,
} from '../lib/http.js';
import { instrumentId, liveTicker } from '../lib/market-data.js';

export function marketRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.get('/market/ticker', async () => {
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, {
          symbol: 'BTCUSDT',
          spot: 118432.5,
          futures: 118469.2,
          mark: 118450.1,
          basisPercent: 0.031,
          basisBps: 3.1,
          updatedAt: new Date().toISOString(),
        });
      }
      return envelope(ctx.config, await liveTicker(ctx));
    });

    app.get('/market/candles', async (request, reply) => {
      const query = parse(candleQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, demoCandles(query.limit), { interval: query.interval });
      }
      const id = await instrumentId(ctx, query.marketType);
      if (id == null) return notFound(reply, 'Instrument not found.');

      const conditions = [eq(candles.instrumentId, id), eq(candles.interval, query.interval)];
      if (query.start) conditions.push(gte(candles.openTime, query.start));
      if (query.end) conditions.push(lte(candles.openTime, query.end));

      const rows = await ctx.db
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
        .where(and(...conditions))
        .orderBy(desc(candles.openTime))
        .limit(query.limit);
      return envelope(
        ctx.config,
        [...rows].reverse().map((row) => ({
          ...row,
          openTime: row.openTime.toISOString(),
          closeTime: row.closeTime.toISOString(),
        })),
        { interval: query.interval, marketType: query.marketType },
      );
    });

    app.get('/market/derivatives', async (request, reply) => {
      const query = parse(marketQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        return envelope(
          ctx.config,
          {
            items: [{ observedAt: '2025-01-01T07:59:00Z', fundingRate: 0.0001, openInterest: 120000, basisBps: 3.2 }],
            limit: query.limit,
            offset: query.offset,
            total: 1,
          },
        );
      }
      const id = await instrumentId(ctx, query.marketType ?? 'futures');
      if (id == null) {
        return envelope(ctx.config, { items: [], limit: query.limit, offset: query.offset, total: 0 });
      }
      const conditions = [eq(derivativesSnapshots.instrumentId, id)];
      if (query.start) conditions.push(gte(derivativesSnapshots.observedAt, query.start));
      if (query.end) conditions.push(lte(derivativesSnapshots.observedAt, query.end));
      const rows = await ctx.db
        .select()
        .from(derivativesSnapshots)
        .where(and(...conditions))
        .orderBy(desc(derivativesSnapshots.observedAt))
        .limit(query.limit)
        .offset(query.offset);
      return envelope(ctx.config, {
        items: serialize(rows),
        limit: query.limit,
        offset: query.offset,
        total: rows.length,
      });
    });

    app.get('/market/flow', async (request, reply) => {
      const query = parse(flowQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        const marketType = query.marketType ?? 'spot';
        const source = marketType === 'futures' ? demoFlowBuckets.futures : demoFlowBuckets.spot;
        const items = source.slice(query.offset, query.offset + query.limit);
        return envelope(ctx.config, {
          items,
          limit: query.limit,
          offset: query.offset,
          total: source.length,
          spotVsFutures: {
            spotLatestDelta: demoFlowBuckets.spot.at(-1)?.delta ?? null,
            futuresLatestDelta: demoFlowBuckets.futures.at(-1)?.delta ?? null,
            interpretation: 'spot_led',
          },
        });
      }
      const id = await instrumentId(ctx, query.marketType ?? 'spot');
      if (id == null) {
        return envelope(ctx.config, { items: [], limit: query.limit, offset: query.offset, total: 0 });
      }
      const conditions = [eq(tradeFlowBuckets.instrumentId, id), eq(tradeFlowBuckets.interval, query.interval)];
      if (query.start) conditions.push(gte(tradeFlowBuckets.bucketTime, query.start));
      if (query.end) conditions.push(lte(tradeFlowBuckets.bucketTime, query.end));
      const rows = await ctx.db
        .select()
        .from(tradeFlowBuckets)
        .where(and(...conditions))
        .orderBy(desc(tradeFlowBuckets.bucketTime))
        .limit(query.limit)
        .offset(query.offset);
      return envelope(ctx.config, {
        items: [...rows].reverse().map(serialize),
        limit: query.limit,
        offset: query.offset,
        total: rows.length,
      });
    });

    app.get('/market/liquidations', async (request, reply) => {
      const query = parse(liquidationQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        const items = demoLiquidationFlow.buckets.slice(query.offset, query.offset + query.limit);
        return envelope(ctx.config, {
          buckets: {
            items,
            limit: query.limit,
            offset: query.offset,
            total: demoLiquidationFlow.buckets.length,
          },
          recentEvents: demoLiquidationFlow.recentEvents,
        });
      }
      const id = await instrumentId(ctx, query.marketType ?? 'futures');
      if (id == null) {
        return envelope(ctx.config, {
          buckets: { items: [], limit: query.limit, offset: query.offset, total: 0 },
          recentEvents: [],
        });
      }
      const bucketConditions = [eq(liquidationBuckets.instrumentId, id), eq(liquidationBuckets.interval, query.interval)];
      if (query.start) bucketConditions.push(gte(liquidationBuckets.bucketTime, query.start));
      if (query.end) bucketConditions.push(lte(liquidationBuckets.bucketTime, query.end));
      const [bucketRows, eventRows] = await Promise.all([
        ctx.db
          .select()
          .from(liquidationBuckets)
          .where(and(...bucketConditions))
          .orderBy(desc(liquidationBuckets.bucketTime))
          .limit(query.limit)
          .offset(query.offset),
        ctx.db
          .select()
          .from(liquidationEvents)
          .where(eq(liquidationEvents.instrumentId, id))
          .orderBy(desc(liquidationEvents.eventTime))
          .limit(20),
      ]);
      return envelope(ctx.config, {
        buckets: {
          items: [...bucketRows].reverse().map(serialize),
          limit: query.limit,
          offset: query.offset,
          total: bucketRows.length,
        },
        recentEvents: serialize(eventRows),
      });
    });

    app.get('/market/levels', async (request, reply) => {
      const query = parse(marketQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, {
          items: [{ id: 'demo-level-1', timeframe: '1h', levelType: 'support', price: 94500, strength: 0.82 }],
          limit: query.limit,
          offset: query.offset,
          total: 1,
        });
      }
      const id = await instrumentId(ctx, query.marketType ?? 'spot');
      if (id == null) {
        return envelope(ctx.config, { items: [], limit: query.limit, offset: query.offset, total: 0 });
      }
      const rows = await ctx.db
        .select()
        .from(marketLevels)
        .where(eq(marketLevels.instrumentId, id))
        .orderBy(asc(marketLevels.price))
        .limit(query.limit)
        .offset(query.offset);
      return envelope(ctx.config, {
        items: serialize(rows),
        limit: query.limit,
        offset: query.offset,
        total: rows.length,
      });
    });
  };
}
