import { randomUUID } from 'node:crypto';
import { and, count, desc, eq } from 'drizzle-orm';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import {
  candles,
  dCmp,
  instruments,
  marketSnapshots,
  tradeEvaluationEvidence,
  tradeEvaluations,
  tradeEvaluationTransitions,
  tradeIntents,
  tradeNotifications,
} from '@bme/database';
import {
  computeFeatures,
  computeMarketState,
  ENGINE_VERSION,
  evaluateTrade,
  FEATURE_VERSION,
  nextLifecycleState,
  validateTradeIntent,
  type LifecycleContext,
  type TradeIntentCreate,
} from '@bme/market-engine';
import type {
  NotificationSeverity,
  NotificationType,
  TradeDirection,
  TradeEntryType,
  TradeIntentStatus,
  TradeLifecycleState,
  TradeMarketType,
  TradeTimeframe,
} from '@bme/shared-types';
import { requireAuth } from '../auth.js';
import type { AppContext } from '../lib/context.js';
import { envelope, notFound, paginationSchema, parse, serialize, uuidIdSchema, validationError } from '../lib/http.js';
import { notifyChannel, type RealtimeHub } from '../realtime/hub.js';

type TradeIntentRow = typeof tradeIntents.$inferSelect;

function toTradeIntentCreate(row: TradeIntentRow): TradeIntentCreate {
  return {
    instrument: row.instrument,
    marketType: row.marketType as TradeMarketType,
    direction: row.direction as TradeDirection,
    status: row.status as TradeIntentStatus,
    entryType: (row.entryType ?? 'limit') as TradeEntryType,
    entryPrice: row.entryPrice ?? undefined,
    entryMin: row.entryMin ?? undefined,
    entryMax: row.entryMax ?? undefined,
    stopPrice: row.stopPrice ?? '',
    targets: row.targets ?? [],
    timeframe: (row.timeframe ?? 'swing') as TradeTimeframe,
    leverage: row.leverage != null ? Number(row.leverage) : undefined,
    positionNotional: row.positionNotional ?? undefined,
    collateral: row.collateral ?? undefined,
    liquidationPrice: row.liquidationPrice ?? undefined,
    marginMode: (row.marginMode ?? undefined) as 'isolated' | 'cross' | undefined,
    actualEntryPrice: row.actualEntryPrice ?? undefined,
    openedAt: row.openedAt ? row.openedAt.toISOString() : undefined,
    thesis: row.thesis ?? undefined,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : undefined,
    lifecycleState: row.lifecycleState,
  };
}

function draftToRowValues(draft: TradeIntentCreate) {
  return {
    instrument: draft.instrument,
    marketType: draft.marketType,
    direction: draft.direction,
    status: draft.status,
    entryType: draft.entryType,
    entryPrice: draft.entryPrice ?? null,
    entryMin: draft.entryMin ?? null,
    entryMax: draft.entryMax ?? null,
    stopPrice: draft.stopPrice,
    targets: draft.targets,
    timeframe: draft.timeframe,
    leverage: draft.leverage != null ? String(draft.leverage) : null,
    positionNotional: draft.positionNotional ?? null,
    collateral: draft.collateral ?? null,
    liquidationPrice: draft.liquidationPrice ?? null,
    marginMode: draft.marginMode ?? null,
    actualEntryPrice: draft.actualEntryPrice ?? null,
    openedAt: draft.openedAt ? new Date(draft.openedAt) : null,
    thesis: draft.thesis ?? null,
    expiresAt: draft.expiresAt ? new Date(draft.expiresAt) : null,
  };
}

export async function loadOwnedTrade(
  ctx: AppContext,
  id: string,
  userId: string,
): Promise<TradeIntentRow | null> {
  const rows = await ctx.db
    .select()
    .from(tradeIntents)
    .where(and(eq(tradeIntents.id, id), eq(tradeIntents.userId, userId)))
    .limit(1);
  return rows[0] ?? null;
}

const LIFECYCLE_NOTIFICATION: Partial<
  Record<TradeLifecycleState, { type: NotificationType; severity: NotificationSeverity; title: string }>
> = {
  activation_met: { type: 'trade_activation_confirmed', severity: 'info', title: 'Entry zone reached' },
  strengthening: { type: 'trade_strengthened', severity: 'info', title: 'Trade thesis strengthened' },
  weakening: { type: 'trade_weakened', severity: 'warning', title: 'Trade thesis weakened' },
  at_risk: { type: 'trade_at_risk', severity: 'warning', title: 'Trade at risk' },
  invalidated: { type: 'trade_invalidated', severity: 'critical', title: 'Trade invalidated' },
  partially_realized: { type: 'target_reached', severity: 'info', title: 'Target reached' },
  expired: { type: 'trade_expired', severity: 'info', title: 'Trade expired' },
};

/** Builds the market/feature inputs an evaluation needs from the latest persisted candles. */
async function loadMarketInputs(ctx: AppContext, marketType: TradeMarketType) {
  const instrumentMarketType = marketType === 'perpetual' ? 'futures' : 'spot';
  const [instrumentRow] = await ctx.db
    .select({ id: instruments.id })
    .from(instruments)
    .where(and(eq(instruments.symbol, 'BTCUSDT'), eq(instruments.marketType, instrumentMarketType)))
    .limit(1);
  if (!instrumentRow) return null;

  const rows = await ctx.db
    .select()
    .from(candles)
    .where(and(eq(candles.instrumentId, instrumentRow.id), eq(candles.interval, '1m')))
    .orderBy(desc(candles.openTime))
    .limit(300);
  if (rows.length === 0) return null;

  const ascending = [...rows].reverse();
  const engineCandles = ascending.map((row) => ({
    openTime: row.openTime.getTime(),
    closeTime: row.closeTime.getTime(),
    open: row.open,
    high: row.high,
    low: row.low,
    close: row.close,
    volume: row.baseVolume,
  }));
  const latest = ascending.at(-1)!;
  return {
    candles: engineCandles,
    currentPrice: latest.close,
    candleDataAt: latest.closeTime,
  };
}

function isTargetTouched(direction: TradeDirection, currentPrice: string, target: string): boolean {
  const cmp = dCmp(currentPrice, target);
  return direction === 'long' ? cmp >= 0 : cmp <= 0;
}

export function tradesRoutes(ctx: AppContext, hub: RealtimeHub): FastifyPluginAsync {
  return async (app) => {
    app.addHook('preHandler', requireAuth);

    app.post('/trades', async (request: FastifyRequest, reply: FastifyReply) => {
      const user = request.user!;
      const validated = validateTradeIntent(request.body);
      if (!validated.ok) {
        return validationError(reply, 'Invalid trade intent.', { formErrors: validated.errors });
      }
      const [created] = await ctx.db
        .insert(tradeIntents)
        .values({ userId: user.id, lifecycleState: 'draft', ...draftToRowValues(validated.value) })
        .returning();
      return reply.code(201).send(envelope(ctx.config, serialize(created)));
    });

    app.get('/trades', async (request, reply) => {
      const user = request.user!;
      const query = parse(paginationSchema, request.query, reply);
      if (!query) return;
      const rows = await ctx.db
        .select()
        .from(tradeIntents)
        .where(eq(tradeIntents.userId, user.id))
        .orderBy(desc(tradeIntents.createdAt))
        .limit(query.limit)
        .offset(query.offset);
      const [totalRow] = await ctx.db
        .select({ total: count() })
        .from(tradeIntents)
        .where(eq(tradeIntents.userId, user.id));
      return envelope(ctx.config, {
        items: serialize(rows),
        limit: query.limit,
        offset: query.offset,
        total: Number(totalRow?.total ?? 0),
      });
    });

    app.get('/trades/:id', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const row = await loadOwnedTrade(ctx, params.id, user.id);
      if (!row) return notFound(reply, 'Trade not found.');
      return envelope(ctx.config, serialize(row));
    });

    app.patch('/trades/:id', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const existing = await loadOwnedTrade(ctx, params.id, user.id);
      if (!existing) return notFound(reply, 'Trade not found.');

      const body = request.body;
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        return validationError(reply, 'Request body must be an object.', {});
      }
      const merged = { ...toTradeIntentCreate(existing), ...(body as Record<string, unknown>) };
      const validated = validateTradeIntent(merged);
      if (!validated.ok) {
        return validationError(reply, 'Invalid trade intent.', { formErrors: validated.errors });
      }
      const [updated] = await ctx.db
        .update(tradeIntents)
        .set({ ...draftToRowValues(validated.value), updatedAt: new Date() })
        .where(and(eq(tradeIntents.id, params.id), eq(tradeIntents.userId, user.id)))
        .returning();
      return envelope(ctx.config, serialize(updated));
    });

    app.delete('/trades/:id', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const deleted = await ctx.db
        .delete(tradeIntents)
        .where(and(eq(tradeIntents.id, params.id), eq(tradeIntents.userId, user.id)))
        .returning({ id: tradeIntents.id });
      if (deleted.length === 0) return notFound(reply, 'Trade not found.');
      return reply.code(204).send();
    });

    app.post('/trades/:id/close', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const existing = await loadOwnedTrade(ctx, params.id, user.id);
      if (!existing) return notFound(reply, 'Trade not found.');
      const transition = nextLifecycleState(existing.lifecycleState as TradeLifecycleState, { closed: true });
      const [updated] = await ctx.db
        .update(tradeIntents)
        .set({ closedAt: new Date(), lifecycleState: transition.state, updatedAt: new Date() })
        .where(and(eq(tradeIntents.id, params.id), eq(tradeIntents.userId, user.id)))
        .returning();
      return envelope(ctx.config, serialize(updated));
    });

    app.post('/trades/:id/evaluate', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const existing = await loadOwnedTrade(ctx, params.id, user.id);
      if (!existing) return notFound(reply, 'Trade not found.');

      const marketInputs = await loadMarketInputs(ctx, existing.marketType as TradeMarketType);
      if (!marketInputs) {
        return validationError(reply, 'Insufficient market data to evaluate this trade yet.', {
          formErrors: ['No persisted candles are available for this instrument.'],
        });
      }

      const features = computeFeatures({ candles: marketInputs.candles, spotPrice: marketInputs.currentPrice, now: Date.now() });
      const marketState = computeMarketState(features);

      const evaluatedAt = new Date();
      const [snapshot] = await ctx.db
        .insert(marketSnapshots)
        .values({
          evaluatedAt,
          candleDataAt: new Date(marketInputs.candleDataAt),
          dataQualityScore: features.dataQuality.score,
          dataQualityState: features.dataQuality.state,
          engineVersion: ENGINE_VERSION,
          featureVersion: FEATURE_VERSION,
        })
        .returning();

      const intent = toTradeIntentCreate(existing);
      const result = evaluateTrade({
        intent,
        marketState,
        features,
        currentPrice: marketInputs.currentPrice,
        marketSnapshotId: snapshot!.id,
        tradeIntentId: existing.id,
        evaluatedAt: evaluatedAt.toISOString(),
        id: randomUUID(),
      });

      if (!result.ok) {
        return validationError(reply, 'Trade could not be evaluated.', { formErrors: result.errors });
      }

      const [previousEvaluation] = await ctx.db
        .select()
        .from(tradeEvaluations)
        .where(eq(tradeEvaluations.tradeIntentId, existing.id))
        .orderBy(desc(tradeEvaluations.evaluatedAt))
        .limit(1);

      const entryRef = intent.entryPrice ?? intent.entryMin ?? intent.entryMax ?? null;
      const inZone =
        intent.entryMin && intent.entryMax
          ? dCmp(marketInputs.currentPrice, intent.entryMin) >= 0 && dCmp(marketInputs.currentPrice, intent.entryMax) <= 0
          : entryRef
            ? dCmp(marketInputs.currentPrice, entryRef) === 0
            : false;
      const stopHit =
        intent.direction === 'long'
          ? dCmp(marketInputs.currentPrice, intent.stopPrice) <= 0
          : dCmp(marketInputs.currentPrice, intent.stopPrice) >= 0;
      const touched = intent.targets.map((target) => isTargetTouched(intent.direction, marketInputs.currentPrice, target));
      const targetHit = touched.length > 0 && touched.every(Boolean);
      const partialTargetHit = touched.some(Boolean) && !targetHit;
      const dataUnusable = features.dataQuality.state === 'unusable' || features.dataQuality.state === 'poor';
      const expired = existing.expiresAt != null && evaluatedAt > existing.expiresAt;

      const context: LifecycleContext = {
        priceInEntryZone: inZone,
        activationMet: inZone,
        entered: existing.status === 'entered',
        overallScore: result.evaluation.overallScore,
        previousOverallScore: previousEvaluation?.overallScore ?? undefined,
        stopHit,
        stopApproaching:
          result.evaluation.invalidationDistanceAtr != null && result.evaluation.invalidationDistanceAtr < 0.5,
        targetHit,
        partialTargetHit,
        expired,
        closed: existing.closedAt != null,
        dataUnusable,
        leverageDominates: Boolean(
          (result.dimensionDetails as { leverageDominatesThesis?: boolean }).leverageDominatesThesis,
        ),
      };
      const transition = nextLifecycleState(existing.lifecycleState as TradeLifecycleState, context);

      const [evaluationRow] = await ctx.db
        .insert(tradeEvaluations)
        .values({
          id: result.evaluation.id,
          tradeIntentId: existing.id,
          marketSnapshotId: snapshot!.id,
          evaluatedAt,
          engineVersion: result.evaluation.engineVersion,
          verdict: result.evaluation.verdict,
          overallScore: result.evaluation.overallScore,
          structuralScore: result.evaluation.structuralScore,
          entryScore: result.evaluation.entryScore,
          stopScore: result.evaluation.stopScore,
          targetScore: result.evaluation.targetScore,
          flowScore: result.evaluation.flowScore,
          positioningScore: result.evaluation.positioningScore,
          timingScore: result.evaluation.timingScore,
          riskScore: result.evaluation.riskScore,
          activationState: result.evaluation.activationState,
          expectedRewardRisk:
            result.evaluation.expectedRewardRisk != null ? String(result.evaluation.expectedRewardRisk) : null,
          invalidationDistanceAtr:
            result.evaluation.invalidationDistanceAtr != null ? String(result.evaluation.invalidationDistanceAtr) : null,
          liquidationDistanceAtr:
            result.evaluation.liquidationDistanceAtr != null ? String(result.evaluation.liquidationDistanceAtr) : null,
          recommendedAction: result.evaluation.recommendedAction,
          summary: result.evaluation.summary,
          targetEvaluations: result.evaluation.targetEvaluations ?? [],
          dimensionDetails: result.dimensionDetails,
          previousOverallScore: previousEvaluation?.overallScore ?? null,
          previousVerdict: previousEvaluation?.verdict ?? null,
          triggeringEvent: 'manual_evaluate',
        })
        .returning();

      const evidenceRows = [
        ...result.evidence.supports,
        ...result.evidence.weakens,
        ...result.evidence.invalidates,
        ...result.evidence.still_required,
      ];
      if (evidenceRows.length > 0) {
        await ctx.db.insert(tradeEvaluationEvidence).values(
          evidenceRows.map((item) => ({
            tradeEvaluationId: evaluationRow!.id,
            category: item.category,
            timeframe: item.timeframe,
            signal: item.signal,
            rawValue: item.rawValue != null ? String(item.rawValue) : null,
            normalizedScore: String(item.normalizedScore),
            weight: String(item.weight),
            contribution: String(item.contribution),
            supportsTrade: item.supportsTrade,
            evidenceGroup: item.evidenceGroup,
            explanation: item.explanation,
            sourceTimestamp: evaluatedAt,
          })),
        );
      }

      if (transition.state !== existing.lifecycleState) {
        await ctx.db.insert(tradeEvaluationTransitions).values({
          tradeIntentId: existing.id,
          fromEvaluationId: previousEvaluation?.id ?? null,
          toEvaluationId: evaluationRow!.id,
          previousOverallScore: previousEvaluation?.overallScore ?? null,
          newOverallScore: result.evaluation.overallScore,
          previousVerdict: previousEvaluation?.verdict ?? null,
          newVerdict: result.evaluation.verdict,
          previousLifecycle: existing.lifecycleState,
          newLifecycle: transition.state,
          changeReasons: transition.reasons,
          triggeringEvent: 'manual_evaluate',
          marketSnapshotId: snapshot!.id,
          engineVersion: ENGINE_VERSION,
        });

        const notificationSpec = LIFECYCLE_NOTIFICATION[transition.state];
        if (notificationSpec) {
          await ctx.db
            .insert(tradeNotifications)
            .values({
              userId: user.id,
              tradeIntentId: existing.id,
              tradeEvaluationId: evaluationRow!.id,
              type: notificationSpec.type,
              severity: notificationSpec.severity,
              title: notificationSpec.title,
              message: transition.reasons.join(' '),
              previousState: existing.lifecycleState,
              currentState: transition.state,
              evidenceSummary: { overallScore: result.evaluation.overallScore, verdict: result.evaluation.verdict },
              deduplicationKey: `${existing.id}:${transition.state}`,
            })
            .onConflictDoNothing();
          await notifyChannel(ctx.db, 'trade_alert', { title: notificationSpec.title, tradeIntentId: existing.id }, user.id);
        }
      }

      await ctx.db
        .update(tradeIntents)
        .set({ lifecycleState: transition.state, updatedAt: evaluatedAt })
        .where(eq(tradeIntents.id, existing.id));

      await notifyChannel(ctx.db, 'trade_evaluation', serialize(evaluationRow), user.id);

      return reply.code(201).send(
        envelope(ctx.config, {
          evaluation: serialize(evaluationRow),
          lifecycleState: transition.state,
          lifecycleTransitionReasons: transition.reasons,
          evidence: result.evidence,
        }),
      );
    });

    app.get('/trades/:id/evaluation/current', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const existing = await loadOwnedTrade(ctx, params.id, user.id);
      if (!existing) return notFound(reply, 'Trade not found.');
      const [row] = await ctx.db
        .select()
        .from(tradeEvaluations)
        .where(eq(tradeEvaluations.tradeIntentId, existing.id))
        .orderBy(desc(tradeEvaluations.evaluatedAt))
        .limit(1);
      return envelope(ctx.config, row ? serialize(row) : null);
    });

    app.get('/trades/:id/evaluations', async (request, reply) => {
      const user = request.user!;
      const params = parse(uuidIdSchema, request.params, reply);
      if (!params) return;
      const query = parse(paginationSchema, request.query, reply);
      if (!query) return;
      const existing = await loadOwnedTrade(ctx, params.id, user.id);
      if (!existing) return notFound(reply, 'Trade not found.');
      const rows = await ctx.db
        .select()
        .from(tradeEvaluations)
        .where(eq(tradeEvaluations.tradeIntentId, existing.id))
        .orderBy(desc(tradeEvaluations.evaluatedAt))
        .limit(query.limit)
        .offset(query.offset);
      const [totalRow] = await ctx.db
        .select({ total: count() })
        .from(tradeEvaluations)
        .where(eq(tradeEvaluations.tradeIntentId, existing.id));
      return envelope(ctx.config, {
        items: serialize(rows),
        limit: query.limit,
        offset: query.offset,
        total: Number(totalRow?.total ?? 0),
      });
    });
  };
}
