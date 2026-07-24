import { eq } from 'drizzle-orm';
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { tradeEvaluationEvidence, tradeEvaluations, tradeIntents } from '@bme/database';
import { requireAuth } from '../auth.js';
import type { AppContext } from '../lib/context.js';
import { envelope, notFound, parse, serialize } from '../lib/http.js';

const evaluationIdSchema = z.object({ evaluationId: z.string().uuid('evaluationId must be a UUID.') });

async function loadOwnedEvaluation(ctx: AppContext, evaluationId: string, userId: string) {
  const rows = await ctx.db
    .select({ evaluation: tradeEvaluations, ownerId: tradeIntents.userId })
    .from(tradeEvaluations)
    .innerJoin(tradeIntents, eq(tradeIntents.id, tradeEvaluations.tradeIntentId))
    .where(eq(tradeEvaluations.id, evaluationId))
    .limit(1);
  const row = rows[0];
  if (!row || row.ownerId !== userId) return null;
  return row.evaluation;
}

export function tradeEvaluationsRoutes(ctx: AppContext): FastifyPluginAsync {
  return async (app) => {
    app.addHook('preHandler', requireAuth);

    app.get('/trade-evaluations/:evaluationId', async (request, reply) => {
      const user = request.user!;
      const params = parse(evaluationIdSchema, request.params, reply);
      if (!params) return;
      const evaluation = await loadOwnedEvaluation(ctx, params.evaluationId, user.id);
      if (!evaluation) return notFound(reply, 'Trade evaluation not found.');
      return envelope(ctx.config, serialize(evaluation));
    });

    app.get('/trade-evaluations/:evaluationId/evidence', async (request, reply) => {
      const user = request.user!;
      const params = parse(evaluationIdSchema, request.params, reply);
      if (!params) return;
      const evaluation = await loadOwnedEvaluation(ctx, params.evaluationId, user.id);
      if (!evaluation) return notFound(reply, 'Trade evaluation not found.');
      const rows = await ctx.db
        .select()
        .from(tradeEvaluationEvidence)
        .where(eq(tradeEvaluationEvidence.tradeEvaluationId, params.evaluationId));
      return envelope(ctx.config, serialize(rows));
    });
  };
}
