import { desc, eq, notInArray } from 'drizzle-orm';
import {
  tradeEvaluationEvidence,
  tradeEvaluations,
  tradeEvaluationTransitions,
  tradeIntents,
  type Database,
} from '@bme/database';
import {
  evaluateTrade,
  nextLifecycleState,
  type EvaluateTradeInput,
  type FeatureSet,
  type LifecycleContext,
  type MarketState,
  type TradeIntentCreate,
} from '@bme/market-engine';
import type {
  FlowDivergenceInterpretation,
  NotificationSeverity,
  NotificationType,
  TemperatureState,
  TradeDirection,
  TradeEntryType,
  TradeLifecycleState,
  TradeMarketType,
  TradeTimeframe,
} from '@bme/shared-types';
import { log } from './log.js';
import type { NotificationEngine } from './notification-engine.js';
import { notifyChannel } from './notify.js';

const TERMINAL_LIFECYCLE_STATES: TradeLifecycleState[] = ['closed', 'expired', 'invalidated'];

export interface MarketEvaluationContext {
  marketState: MarketState;
  features: FeatureSet;
  marketSnapshotId: string;
  evaluatedAt: number;
  reason: string;
  spotPrice: number | null;
  futuresPrice: number | null;
  markPrice: number | null;
  spotDelta: number;
  futuresDelta: number;
  spotCvd: number;
  futuresCvd: number;
  divergence: FlowDivergenceInterpretation;
  fundingPercentile: number | null;
  oiChangePercent: number | null;
  basisBps: number | null;
  liquidationState: string;
  temperature: TemperatureState;
  atrPercentile: number | null;
  realizedVol: number | null;
  priceVelocity: number | null;
  dataQualityScore: number;
  dataQualityState: string;
}

export type TradeMonitorSummary = { evaluated: number; transitioned: number; notified: number };

type TradeIntentRow = typeof tradeIntents.$inferSelect;

function toTradeIntentCreate(row: TradeIntentRow): TradeIntentCreate {
  return {
    instrument: row.instrument,
    marketType: (row.marketType as TradeMarketType) ?? 'spot',
    direction: row.direction as TradeDirection,
    status: row.status as TradeIntentCreate['status'],
    entryType: (row.entryType as TradeEntryType) ?? 'zone',
    entryPrice: row.entryPrice ?? undefined,
    entryMin: row.entryMin ?? undefined,
    entryMax: row.entryMax ?? undefined,
    stopPrice: row.stopPrice ?? '',
    targets: (row.targets as string[] | null) ?? [],
    timeframe: (row.timeframe as TradeTimeframe) ?? 'swing',
    leverage: row.leverage != null ? Number(row.leverage) : undefined,
    positionNotional: row.positionNotional ?? undefined,
    collateral: row.collateral ?? undefined,
    liquidationPrice: row.liquidationPrice ?? undefined,
    marginMode: (row.marginMode as 'isolated' | 'cross' | undefined) ?? undefined,
    actualEntryPrice: row.actualEntryPrice ?? undefined,
    openedAt: row.openedAt?.toISOString(),
    thesis: row.thesis ?? undefined,
    expiresAt: row.expiresAt?.toISOString(),
    lifecycleState: row.lifecycleState,
  };
}

function resolveCurrentPrice(marketType: TradeMarketType, context: MarketEvaluationContext): number | null {
  if (marketType === 'perpetual') return context.futuresPrice ?? context.markPrice ?? context.spotPrice;
  return context.spotPrice ?? context.futuresPrice ?? context.markPrice;
}

function crossedStop(direction: TradeDirection, currentPrice: number, stopPrice: number): boolean {
  return direction === 'long' ? currentPrice <= stopPrice : currentPrice >= stopPrice;
}

function approachingStop(
  direction: TradeDirection,
  currentPrice: number,
  stopPrice: number,
  atr: number | null,
): boolean {
  if (!atr || atr <= 0) return false;
  const distance = Math.abs(currentPrice - stopPrice) / atr;
  return distance <= 0.35 && !crossedStop(direction, currentPrice, stopPrice);
}

function targetProgress(
  direction: TradeDirection,
  currentPrice: number,
  targets: string[],
): { anyHit: boolean; allHit: boolean } {
  if (!targets.length) return { anyHit: false, allHit: false };
  const hits = targets.map((target) => {
    const value = Number(target);
    return direction === 'long' ? currentPrice >= value : currentPrice <= value;
  });
  return { anyHit: hits.some(Boolean), allHit: hits.every(Boolean) };
}

/**
 * Loads active trade intents, re-evaluates each against the latest market snapshot,
 * persists immutable evaluation history, drives lifecycle transitions, and requests
 * user notifications for meaningful state changes.
 */
export class TradeMonitor {
  private readonly metrics = { evaluated: 0, transitioned: 0, notified: 0, failedValidation: 0 };

  constructor(
    private readonly db: Database | undefined,
    private readonly notifications: NotificationEngine,
  ) {}

  getMetrics() {
    return { ...this.metrics };
  }

  async evaluateActiveTrades(context: MarketEvaluationContext): Promise<TradeMonitorSummary> {
    if (!this.db) return { evaluated: 0, transitioned: 0, notified: 0 };
    const rows = await this.db
      .select()
      .from(tradeIntents)
      .where(notInArray(tradeIntents.lifecycleState, TERMINAL_LIFECYCLE_STATES));

    let evaluated = 0;
    let transitioned = 0;
    let notified = 0;
    for (const row of rows) {
      try {
        const result = await this.evaluateOne(row, context);
        if (result === null) continue;
        evaluated += 1;
        if (result.transitioned) transitioned += 1;
        if (result.notified) notified += 1;
      } catch (error) {
        log('error', 'trade evaluation failed', {
          tradeIntentId: row.id,
          error: error instanceof Error ? error.message : 'unknown trade evaluation error',
        });
      }
    }
    this.metrics.evaluated += evaluated;
    this.metrics.transitioned += transitioned;
    this.metrics.notified += notified;
    return { evaluated, transitioned, notified };
  }

  private async evaluateOne(
    row: TradeIntentRow,
    context: MarketEvaluationContext,
  ): Promise<{ transitioned: boolean; notified: boolean } | null> {
    const db = this.db!;
    const intent = toTradeIntentCreate(row);
    const currentPrice = resolveCurrentPrice(intent.marketType, context);
    if (currentPrice === null) return null;

    const input: EvaluateTradeInput = {
      intent,
      marketState: context.marketState,
      features: context.features,
      currentPrice: String(currentPrice),
      marketSnapshotId: context.marketSnapshotId,
      tradeIntentId: row.id,
      evaluatedAt: new Date(context.evaluatedAt).toISOString(),
      spotDelta: context.spotDelta,
      futuresDelta: context.futuresDelta,
      spotCvd: context.spotCvd,
      futuresCvd: context.futuresCvd,
      divergence: context.divergence,
      fundingPercentile: context.fundingPercentile,
      oiChange: context.oiChangePercent,
      basis: context.basisBps,
      liquidationState: context.liquidationState,
      temperature: context.temperature,
      atrPercentile: context.atrPercentile,
      realizedVol: context.realizedVol,
      priceVelocity: context.priceVelocity,
    };

    const outcome = evaluateTrade(input);
    if (!outcome.ok) {
      this.metrics.failedValidation += 1;
      log('warn', 'trade intent failed validation; skipping evaluation', {
        tradeIntentId: row.id,
        errors: outcome.errors,
      });
      return null;
    }

    const previousRows = await db
      .select()
      .from(tradeEvaluations)
      .where(eq(tradeEvaluations.tradeIntentId, row.id))
      .orderBy(desc(tradeEvaluations.evaluatedAt))
      .limit(1);
    const previousEval = previousRows[0];
    const scoreDelta = previousEval ? outcome.evaluation.overallScore - previousEval.overallScore : 0;

    const atrNumber = context.features.atr ? Number(context.features.atr) : null;
    const stopNumber = Number(intent.stopPrice);
    const stopHit = Number.isFinite(stopNumber) ? crossedStop(intent.direction, currentPrice, stopNumber) : false;
    const stopApproaching =
      !stopHit && Number.isFinite(stopNumber)
        ? approachingStop(intent.direction, currentPrice, stopNumber, atrNumber)
        : false;
    const progress = targetProgress(intent.direction, currentPrice, intent.targets);
    const expired = intent.expiresAt ? Date.parse(intent.expiresAt) <= context.evaluatedAt : false;
    const currentLifecycle: TradeLifecycleState = (row.lifecycleState as TradeLifecycleState) ?? 'draft';

    const lifecycleContext: LifecycleContext = {
      priceInEntryZone: outcome.dimensions.entry.label === 'well_positioned',
      activationMet: outcome.evaluation.activationState === 'active',
      entered: intent.status === 'entered',
      scoreDelta,
      overallScore: outcome.evaluation.overallScore,
      previousOverallScore: previousEval?.overallScore,
      stopHit,
      stopApproaching,
      targetHit: progress.allHit,
      partialTargetHit: progress.anyHit && !progress.allHit,
      expired,
      dataUnusable: outcome.evaluation.verdict === 'insufficient_data',
      leverageDominates: outcome.dimensions.risk.leverageDominatesThesis,
      atRisk: outcome.dimensions.risk.leverageDominatesThesis,
    };
    const transition = nextLifecycleState(currentLifecycle, lifecycleContext);

    const [insertedEval] = await db
      .insert(tradeEvaluations)
      .values({
        tradeIntentId: row.id,
        marketSnapshotId: context.marketSnapshotId,
        evaluatedAt: new Date(context.evaluatedAt),
        engineVersion: outcome.evaluation.engineVersion,
        verdict: outcome.evaluation.verdict,
        overallScore: outcome.evaluation.overallScore,
        structuralScore: outcome.evaluation.structuralScore,
        entryScore: outcome.evaluation.entryScore,
        stopScore: outcome.evaluation.stopScore,
        targetScore: outcome.evaluation.targetScore,
        flowScore: outcome.evaluation.flowScore,
        positioningScore: outcome.evaluation.positioningScore,
        timingScore: outcome.evaluation.timingScore,
        riskScore: outcome.evaluation.riskScore,
        activationState: outcome.evaluation.activationState,
        expectedRewardRisk:
          outcome.evaluation.expectedRewardRisk == null ? null : String(outcome.evaluation.expectedRewardRisk),
        invalidationDistanceAtr:
          outcome.evaluation.invalidationDistanceAtr == null
            ? null
            : String(outcome.evaluation.invalidationDistanceAtr),
        liquidationDistanceAtr:
          outcome.evaluation.liquidationDistanceAtr == null
            ? null
            : String(outcome.evaluation.liquidationDistanceAtr),
        recommendedAction: outcome.evaluation.recommendedAction,
        summary: outcome.evaluation.summary,
        targetEvaluations: outcome.targetEvaluations,
        dimensionDetails: outcome.dimensionDetails,
        previousOverallScore: previousEval?.overallScore ?? null,
        previousVerdict: previousEval?.verdict ?? null,
        triggeringEvent: context.reason,
      })
      .returning({ id: tradeEvaluations.id });
    const evaluationId = insertedEval!.id;

    const evidenceRows = [
      ...outcome.evidence.supports,
      ...outcome.evidence.weakens,
      ...outcome.evidence.invalidates,
      ...outcome.evidence.still_required,
    ];
    if (evidenceRows.length) {
      await db.insert(tradeEvaluationEvidence).values(
        evidenceRows.map((item) => ({
          tradeEvaluationId: evaluationId,
          category: item.category,
          timeframe: item.timeframe,
          signal: item.signal,
          rawValue: item.rawValue == null ? null : String(item.rawValue),
          normalizedScore: String(item.normalizedScore),
          weight: String(item.weight),
          contribution: String(item.contribution),
          supportsTrade: item.supportsTrade,
          evidenceGroup: item.evidenceGroup,
          explanation: item.explanation,
        })),
      );
    }

    let transitioned = false;
    if (transition.state !== currentLifecycle) {
      transitioned = true;
      await db
        .update(tradeIntents)
        .set({ lifecycleState: transition.state, updatedAt: new Date(context.evaluatedAt) })
        .where(eq(tradeIntents.id, row.id));
      await db.insert(tradeEvaluationTransitions).values({
        tradeIntentId: row.id,
        fromEvaluationId: previousEval?.id ?? null,
        toEvaluationId: evaluationId,
        previousOverallScore: previousEval?.overallScore ?? null,
        newOverallScore: outcome.evaluation.overallScore,
        previousVerdict: previousEval?.verdict ?? null,
        newVerdict: outcome.evaluation.verdict,
        previousLifecycle: currentLifecycle,
        newLifecycle: transition.state,
        changedDimensions: [],
        changeReasons: transition.reasons,
        triggeringEvent: context.reason,
        marketSnapshotId: context.marketSnapshotId,
        engineVersion: outcome.evaluation.engineVersion,
      });
    }

    await notifyChannel(db, 'trade_evaluation', {
      tradeIntentId: row.id,
      tradeEvaluationId: evaluationId,
      verdict: outcome.evaluation.verdict,
      overallScore: outcome.evaluation.overallScore,
      recommendedAction: outcome.evaluation.recommendedAction,
      lifecycleState: transition.state,
      evaluatedAt: new Date(context.evaluatedAt).toISOString(),
    });

    const notified = await this.maybeNotify(
      row,
      outcome.dimensions.risk.leverageDominatesThesis,
      transition,
      currentLifecycle,
      scoreDelta,
      evaluationId,
      context,
    );

    return { transitioned, notified };
  }

  private async maybeNotify(
    row: TradeIntentRow,
    leverageDominatesThesis: boolean,
    transition: { state: TradeLifecycleState; reasons: string[] },
    previousLifecycle: TradeLifecycleState,
    scoreDelta: number,
    evaluationId: string,
    context: MarketEvaluationContext,
  ): Promise<boolean> {
    type Candidate = {
      type: NotificationType;
      severity: NotificationSeverity;
      title: string;
      message: string;
      scoreChange?: number;
      isActionable?: boolean;
    };
    const candidates: Candidate[] = [];

    if (transition.state !== previousLifecycle) {
      const reasonText = transition.reasons.join(' ');
      switch (transition.state) {
        case 'invalidated':
          candidates.push({ type: 'trade_invalidated', severity: 'critical', title: 'Trade invalidated', message: reasonText });
          break;
        case 'at_risk':
          candidates.push({ type: 'trade_at_risk', severity: 'warning', title: 'Trade at risk', message: reasonText });
          break;
        case 'activation_met':
          candidates.push({ type: 'trade_activation_confirmed', severity: 'info', title: 'Entry zone reached', message: reasonText });
          break;
        case 'strengthening':
          candidates.push({
            type: 'trade_strengthened',
            severity: 'info',
            title: 'Trade strengthened',
            message: reasonText,
            scoreChange: scoreDelta,
          });
          break;
        case 'weakening':
          candidates.push({
            type: 'trade_weakened',
            severity: 'warning',
            title: 'Trade weakened',
            message: reasonText,
            scoreChange: scoreDelta,
          });
          break;
        case 'partially_realized':
          candidates.push({ type: 'target_reached', severity: 'info', title: 'Target reached', message: reasonText });
          break;
        case 'expired':
          candidates.push({ type: 'trade_expired', severity: 'info', title: 'Trade expired', message: reasonText });
          break;
        default:
          break;
      }
    }

    if (leverageDominatesThesis) {
      candidates.push({
        type: 'leverage_warning',
        severity: 'warning',
        title: 'Leverage risk dominates',
        message: 'Liquidation is at or before structural invalidation for this trade.',
        isActionable: true,
      });
    }

    let notifiedAny = false;
    for (const candidate of candidates) {
      const result = await this.notifications.notify(
        {
          userId: row.userId,
          tradeIntentId: row.id,
          tradeEvaluationId: evaluationId,
          type: candidate.type,
          severity: candidate.severity,
          title: candidate.title,
          message: candidate.message,
          previousState: previousLifecycle,
          currentState: transition.state,
          evidenceSummary: { reasons: transition.reasons },
          deduplicationKey: `${row.id}:${candidate.type}:${transition.state}`,
          scoreChange: candidate.scoreChange,
          dataQualityScore: context.dataQualityScore,
          dataQualityState: context.dataQualityState,
          isActionable: candidate.isActionable ?? true,
        },
        context.evaluatedAt,
      );
      if (result.created) notifiedAny = true;
    }
    return notifiedAny;
  }
}
