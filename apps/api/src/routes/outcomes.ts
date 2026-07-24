import { eq, sql } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { evaluationOutcomes, marketStateEvaluations, positionProposals } from '@bme/database';
import type { AppContext } from '../lib/context.js';
import { envelope } from '../lib/http.js';

const WIN_OUTCOMES = ['target1', 'target2', 'target3'] as const;

function winRate(wins: number, total: number): number {
  return total > 0 ? Number((wins / total).toFixed(4)) : 0;
}

export function outcomesRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.get('/outcomes/summary', async () => {
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, { total: 8, target1: 4, invalidated: 1, active: 1, winRate: 0.67 });
      }
      const rows = await ctx.db
        .select({ outcome: evaluationOutcomes.outcome, total: sql<number>`count(*)::int` })
        .from(evaluationOutcomes)
        .groupBy(evaluationOutcomes.outcome);
      const byOutcome = Object.fromEntries(rows.map((row) => [row.outcome, row.total]));
      const total = rows.reduce((sum, row) => sum + row.total, 0);
      const wins = WIN_OUTCOMES.reduce((sum, key) => sum + (byOutcome[key] ?? 0), 0);
      return envelope(ctx.config, {
        total,
        target1: byOutcome.target1 ?? 0,
        target2: byOutcome.target2 ?? 0,
        target3: byOutcome.target3 ?? 0,
        invalidated: byOutcome.invalidated ?? 0,
        active: byOutcome.active ?? 0,
        expired: byOutcome.expired ?? 0,
        notActivated: byOutcome.not_activated ?? 0,
        winRate: winRate(wins, total),
      });
    });

    app.get('/outcomes/by-setup', async () => {
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, [{ setupType: 'breakout_acceptance', total: 4, winRate: 0.75 }]);
      }
      const rows = await ctx.db
        .select({
          setupType: positionProposals.setupType,
          total: sql<number>`count(*)::int`,
          wins: sql<number>`count(*) filter (where ${evaluationOutcomes.outcome} in ('target1','target2','target3'))::int`,
        })
        .from(evaluationOutcomes)
        .innerJoin(positionProposals, eq(positionProposals.id, evaluationOutcomes.proposalId))
        .groupBy(positionProposals.setupType);
      return envelope(
        ctx.config,
        rows.map((row) => ({ setupType: row.setupType, total: row.total, winRate: winRate(row.wins, row.total) })),
      );
    });

    app.get('/outcomes/by-regime', async () => {
      if (ctx.config.DEMO_MODE) {
        return envelope(ctx.config, [{ regime: 'bull_trend', total: 3, winRate: 0.67 }]);
      }
      const rows = await ctx.db
        .select({
          regime: marketStateEvaluations.structuralRegime,
          total: sql<number>`count(*)::int`,
          wins: sql<number>`count(*) filter (where ${evaluationOutcomes.outcome} in ('target1','target2','target3'))::int`,
        })
        .from(evaluationOutcomes)
        .innerJoin(positionProposals, eq(positionProposals.id, evaluationOutcomes.proposalId))
        .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
        .groupBy(marketStateEvaluations.structuralRegime);
      return envelope(
        ctx.config,
        rows.map((row) => ({ regime: row.regime, total: row.total, winRate: winRate(row.wins, row.total) })),
      );
    });
  };
}
