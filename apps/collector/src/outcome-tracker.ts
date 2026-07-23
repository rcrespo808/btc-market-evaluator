import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import {
  candles,
  evaluationOutcomes,
  marketStateEvaluations,
  positionProposals,
  type Database,
} from '@bme/database';
import { updateOutcome, type Candle, type OutcomeRecord, type PositionProposal } from '@bme/market-engine';

function log(level: 'info' | 'warn' | 'error', message: string, details: Record<string, unknown> = {}) {
  process.stdout.write(`${JSON.stringify({ level, message, service: 'collector', at: new Date().toISOString(), ...details })}\n`);
}

function toCandle(row: typeof candles.$inferSelect): Candle {
  return {
    openTime: row.openTime.getTime(),
    closeTime: row.closeTime.getTime(),
    open: String(row.open),
    high: String(row.high),
    low: String(row.low),
    close: String(row.close),
    volume: String(row.baseVolume),
  };
}

function touches(candle: Candle, value: string | null): boolean {
  return value != null && Number(candle.low) <= Number(value) && Number(candle.high) >= Number(value);
}

function firstTouch(candlesToCheck: Candle[], value: string | null): Date | null {
  const candle = candlesToCheck.find((item) => touches(item, value));
  return candle ? new Date(candle.closeTime) : null;
}

export async function updateOpenOutcomes(db: Database, spotInstrumentId: number) {
  const now = Date.now();
  const rows = await db
    .select({ proposal: positionProposals, outcome: evaluationOutcomes })
    .from(positionProposals)
    .innerJoin(evaluationOutcomes, eq(evaluationOutcomes.proposalId, positionProposals.id))
    .innerJoin(marketStateEvaluations, eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId))
    .where(and(
      eq(marketStateEvaluations.instrumentId, spotInstrumentId),
      inArray(evaluationOutcomes.outcome, ['not_activated', 'active']),
    ));

  let updated = 0;
  for (const row of rows) {
    const { proposal, outcome } = row;
    if (proposal.expiresAt && proposal.expiresAt.getTime() <= now) {
      await db.update(evaluationOutcomes).set({
        outcome: 'expired',
        measuredAt: new Date(now),
        timeToResolutionSeconds: Math.max(0, Math.floor((proposal.expiresAt.getTime() - proposal.createdAt.getTime()) / 1000)),
        updatedAt: new Date(now),
      }).where(eq(evaluationOutcomes.id, outcome.id));
      updated += 1;
      continue;
    }
    let candleRows = await db.select().from(candles).where(and(
      eq(candles.instrumentId, spotInstrumentId),
      eq(candles.interval, '1m'),
      gte(candles.closeTime, proposal.createdAt),
    )).orderBy(asc(candles.openTime)).limit(500);
    if (!candleRows.length) {
      candleRows = (await db.select().from(candles).where(and(
        eq(candles.instrumentId, spotInstrumentId),
        eq(candles.interval, '1m'),
      )).orderBy(desc(candles.openTime)).limit(500)).reverse();
    }
    if (!candleRows.length) continue;
    const history = candleRows.map(toCandle);
    const reconstructed: PositionProposal = {
      version: outcome.outcomeEngineVersion,
      createdAt: proposal.createdAt.getTime(),
      expiresAt: proposal.expiresAt?.getTime() ?? now,
      direction: proposal.direction as PositionProposal['direction'],
      setup: proposal.setupType as PositionProposal['setup'],
      activation: proposal.activationCondition ?? '',
      entryZone: proposal.entryMin && proposal.entryMax
        ? { low: String(proposal.entryMin), high: String(proposal.entryMax) }
        : null,
      invalidation: proposal.invalidationPrice == null ? null : String(proposal.invalidationPrice),
      targets: [proposal.target1, proposal.target2, proposal.target3].filter((value): value is NonNullable<typeof value> => value != null).map(String),
      rewardRisk: proposal.expectedRewardRisk == null ? null : Number(proposal.expectedRewardRisk),
      leverage: proposal.maximumSuggestedLeverage as PositionProposal['leverage'],
      riskClass: proposal.riskClassification as PositionProposal['riskClass'],
      confidence: {
        score: proposal.confidenceScore,
        band: proposal.confidenceBand as PositionProposal['confidence']['band'],
        disclaimer: '',
      },
      evidence: [],
      contradictingEvidence: [],
      alternativeScenario: proposal.alternativeScenario ?? '',
      abstentionReason: proposal.abstentionReason,
    };
    const record: OutcomeRecord = {
      proposal: reconstructed,
      outcome: {
        outcome: outcome.outcome as OutcomeRecord['outcome']['outcome'],
        evaluatedAt: outcome.measuredAt.getTime(),
        activatedAt: outcome.entryTouchedAt?.getTime(),
        mfe: String(outcome.maximumFavorableExcursion ?? '0'),
        mae: String(outcome.maximumAdverseExcursion ?? '0'),
        notes: [],
      },
      history: [],
    };
    const next = updateOutcome(record, history, now).outcome;
    const entryTouchedAt = firstTouch(history, proposal.entryMin == null ? null : String(proposal.entryMin));
    const invalidationTouchedAt = firstTouch(history, proposal.invalidationPrice == null ? null : String(proposal.invalidationPrice));
    const target1TouchedAt = firstTouch(history, proposal.target1 == null ? null : String(proposal.target1));
    const target2TouchedAt = firstTouch(history, proposal.target2 == null ? null : String(proposal.target2));
    const target3TouchedAt = firstTouch(history, proposal.target3 == null ? null : String(proposal.target3));
    const resolvedAt = next.resolvedAt ?? next.activatedAt ?? now;
    await db.update(evaluationOutcomes).set({
      measuredAt: new Date(now),
      entryTouched: entryTouchedAt !== null,
      entryTouchedAt,
      invalidationTouched: invalidationTouchedAt !== null,
      invalidationTouchedAt,
      target1Touched: target1TouchedAt !== null,
      target1TouchedAt,
      target2Touched: target2TouchedAt !== null,
      target2TouchedAt,
      target3Touched: target3TouchedAt !== null,
      target3TouchedAt,
      maximumFavorableExcursion: next.mfe,
      maximumAdverseExcursion: next.mae,
      outcome: next.outcome,
      timeToResolutionSeconds: next.resolvedAt
        ? Math.max(0, Math.floor((resolvedAt - proposal.createdAt.getTime()) / 1000))
        : null,
      updatedAt: new Date(now),
    }).where(eq(evaluationOutcomes.id, outcome.id));
    updated += 1;
  }
  if (updated) log('info', 'evaluation outcomes updated', { count: updated });
  return { updated };
}
