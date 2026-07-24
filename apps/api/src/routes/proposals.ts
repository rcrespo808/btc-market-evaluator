import { count, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { evaluationEvidence, evaluationOutcomes, instruments, marketStateEvaluations, positionProposals } from '@bme/database';
import { demoEvidence, demoOutcome, demoProposals } from '../demo/fixtures.js';
import type { AppContext } from '../lib/context.js';
import { envelope, idSchema, marketQuerySchema, notFound, paged, parse, serialize } from '../lib/http.js';

export function proposalsRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.get('/proposals/current', async () => {
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, demoProposals[0] ?? { direction: 'none', status: 'no_trade', setupType: 'no_trade' });
      }
      const rows = await ctx.db
        .select({ proposal: positionProposals, evaluation: marketStateEvaluations })
        .from(positionProposals)
        .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
        .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
        .where(eq(instruments.symbol, 'BTCUSDT'))
        .orderBy(desc(positionProposals.createdAt))
        .limit(1);
      return envelope(
        ctx.config,
        rows[0]
          ? serialize({ ...rows[0].proposal, evaluation: rows[0].evaluation })
          : {
              direction: 'none',
              status: 'no_trade',
              setupType: 'no_trade',
              abstentionReason: 'No persisted proposal exists yet.',
            },
      );
    });

    app.get('/proposals/history', async (request, reply) => {
      const query = parse(marketQuerySchema, request.query, reply);
      if (!query) return;
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, paged([...demoProposals].reverse(), query.limit, query.offset));
      }
      const rows = await ctx.db
        .select({ proposal: positionProposals, evaluation: marketStateEvaluations })
        .from(positionProposals)
        .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
        .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
        .where(eq(instruments.symbol, query.symbol))
        .orderBy(desc(positionProposals.createdAt))
        .limit(query.limit)
        .offset(query.offset);
      const countRows = await ctx.db
        .select({ total: count() })
        .from(positionProposals)
        .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
        .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
        .where(eq(instruments.symbol, query.symbol));
      return envelope(ctx.config, {
        items: rows.map((row) => serialize({ ...row.proposal, evaluation: row.evaluation })),
        limit: query.limit,
        offset: query.offset,
        total: Number(countRows[0]?.total ?? 0),
      });
    });

    app.get('/proposals/:id', async (request, reply) => {
      const params = parse(idSchema, request.params, reply);
      if (!params) return;
      if (!ctx.config.DEMO_MODE) {
        const rows = await ctx.db
          .select({ proposal: positionProposals, evaluation: marketStateEvaluations })
          .from(positionProposals)
          .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
          .where(eq(positionProposals.id, params.id))
          .limit(1);
        return rows[0]
          ? envelope(ctx.config, serialize({ ...rows[0].proposal, evaluation: rows[0].evaluation }))
          : notFound(reply, 'Proposal not found.');
      }
      const value = demoProposals.find((item) => item.id === params.id);
      return value ? envelope(ctx.config, value) : notFound(reply, 'Proposal not found.');
    });

    app.get('/proposals/:id/evidence', async (request, reply) => {
      const params = parse(idSchema, request.params, reply);
      if (!params) return;
      if (!ctx.config.DEMO_MODE) {
        const proposal = await ctx.db
          .select({ id: positionProposals.id })
          .from(positionProposals)
          .where(eq(positionProposals.id, params.id))
          .limit(1);
        if (!proposal[0]) return notFound(reply, 'Proposal not found.');
        const rows = await ctx.db.select().from(evaluationEvidence).where(eq(evaluationEvidence.proposalId, params.id));
        return envelope(ctx.config, serialize(rows));
      }
      return demoProposals.some((item) => item.id === params.id)
        ? envelope(ctx.config, demoEvidence(params.id))
        : notFound(reply, 'Proposal not found.');
    });

    app.get('/proposals/:id/outcome', async (request, reply) => {
      const params = parse(idSchema, request.params, reply);
      if (!params) return;
      if (!ctx.config.DEMO_MODE) {
        const rows = await ctx.db
          .select()
          .from(evaluationOutcomes)
          .where(eq(evaluationOutcomes.proposalId, params.id))
          .orderBy(desc(evaluationOutcomes.updatedAt))
          .limit(1);
        return rows[0]
          ? envelope(ctx.config, serialize(rows[0]))
          : notFound(reply, 'Proposal outcome not found.');
      }
      return demoProposals.some((item) => item.id === params.id)
        ? envelope(ctx.config, demoOutcome(params.id))
        : notFound(reply, 'Proposal not found.');
    });
  };
}
