import { and, desc, eq } from 'drizzle-orm';
import {
  candles,
  evaluationEvidence,
  evaluationOutcomes,
  featureSnapshots,
  fundingRates,
  marketSnapshots,
  marketStateEvaluations,
  openInterestSnapshots,
  positionProposals,
  type Database,
} from '@bme/database';
import { evaluateMarket, type Candle, type FeatureSet, type MarketInputs, type MarketState } from '@bme/market-engine';
import type { FlowDivergenceInterpretation, MarketSnapshotReference } from '@bme/shared-types';
import { log } from './log.js';
import { notifyChannel } from './notify.js';

export type FlowEvaluationContext = {
  spotCvd: number;
  futuresCvd: number;
  spotDelta: number;
  futuresDelta: number;
  divergence: FlowDivergenceInterpretation;
};

export type EvaluationOptions = {
  spotInstrumentId: number;
  futuresInstrumentId: number;
  reason: string;
  now?: number;
  /** Freshness snapshot built from the collector's in-memory RollingMarketState. */
  snapshotReference: MarketSnapshotReference;
  flow?: FlowEvaluationContext;
};

export type EvaluationResult = {
  evaluationId: string;
  proposalId: string;
  marketSnapshotId: string;
  tradeability: string;
  direction: string;
  spotPrice: string;
  features: FeatureSet;
  state: MarketState;
  engineVersion: string;
};

function score(value: number): number {
  return Math.round(Math.max(-100, Math.min(100, value)));
}

function decimalOrNull(value: number | string | null | undefined): string | null {
  return value == null || !Number.isFinite(Number(value)) ? null : String(value);
}

function toDate(value: string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

function toEngineCandle(row: typeof candles.$inferSelect): Candle {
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

export async function runMarketEvaluation(
  db: Database,
  options: EvaluationOptions,
): Promise<EvaluationResult | null> {
  const now = options.now ?? Date.now();
  let rows = await db
    .select()
    .from(candles)
    .where(and(eq(candles.instrumentId, options.spotInstrumentId), eq(candles.interval, '15m'), eq(candles.isClosed, true)))
    .orderBy(desc(candles.openTime))
    .limit(240);
  let sourceTimeframe = '15m';
  if (rows.length < 50) {
    rows = await db
      .select()
      .from(candles)
      .where(and(eq(candles.instrumentId, options.spotInstrumentId), eq(candles.interval, '1h'), eq(candles.isClosed, true)))
      .orderBy(desc(candles.openTime))
      .limit(240);
    sourceTimeframe = '1h';
  }
  if (!rows.length) {
    log('warn', 'market evaluation skipped: no closed candles', { reason: options.reason });
    return null;
  }

  const [funding, openInterest, spotLast, futuresLast] = await Promise.all([
    db.select({ fundingRate: fundingRates.fundingRate }).from(fundingRates)
      .where(eq(fundingRates.instrumentId, options.futuresInstrumentId)).orderBy(desc(fundingRates.fundingTime)).limit(200),
    db.select({ observedAt: openInterestSnapshots.observedAt, openInterest: openInterestSnapshots.openInterest })
      .from(openInterestSnapshots).where(eq(openInterestSnapshots.instrumentId, options.futuresInstrumentId))
      .orderBy(desc(openInterestSnapshots.observedAt)).limit(100),
    db.select({ close: candles.close }).from(candles)
      .where(and(eq(candles.instrumentId, options.spotInstrumentId), eq(candles.interval, '1m')))
      .orderBy(desc(candles.openTime)).limit(1),
    db.select({ close: candles.close }).from(candles)
      .where(and(eq(candles.instrumentId, options.futuresInstrumentId), eq(candles.interval, '1m')))
      .orderBy(desc(candles.openTime)).limit(1),
  ]);

  const inputs: MarketInputs = {
    candles: rows.reverse().map(toEngineCandle),
    fundingRates: funding.reverse().map((row) => String(row.fundingRate)),
    openInterest: openInterest.reverse().map((row) => ({ timestamp: row.observedAt.getTime(), value: String(row.openInterest) })),
    spotPrice: spotLast[0] ? String(spotLast[0].close) : undefined,
    futuresPrice: futuresLast[0] ? String(futuresLast[0].close) : undefined,
    spotCvd: options.flow?.spotCvd,
    futuresCvd: options.flow?.futuresCvd,
    flowDivergence: options.flow?.divergence,
    now,
  };
  const result = evaluateMarket(inputs);
  const latest = inputs.candles.at(-1)!;
  const dimensions = {
    structure: result.state.structure,
    flow: result.state.flow,
    pressure: result.state.pressure,
    temperature: result.state.temperature,
  };

  const persisted = await db.transaction(async (tx) => {
    await tx
      .insert(marketSnapshots)
      .values({
        id: options.snapshotReference.id,
        evaluatedAt: new Date(options.snapshotReference.evaluatedAt),
        spotTradeDataAt: toDate(options.snapshotReference.spotTradeDataAt),
        futuresTradeDataAt: toDate(options.snapshotReference.futuresTradeDataAt),
        spotBookDataAt: toDate(options.snapshotReference.spotBookDataAt),
        futuresBookDataAt: toDate(options.snapshotReference.futuresBookDataAt),
        candleDataAt: toDate(options.snapshotReference.candleDataAt),
        openInterestDataAt: toDate(options.snapshotReference.openInterestDataAt),
        fundingDataAt: toDate(options.snapshotReference.fundingDataAt),
        markPriceDataAt: toDate(options.snapshotReference.markPriceDataAt),
        dataQualityScore: options.snapshotReference.dataQualityScore,
        dataQualityState: options.snapshotReference.dataQualityState,
        engineVersion: options.snapshotReference.engineVersion,
        featureVersion: options.snapshotReference.featureVersion,
      })
      .onConflictDoNothing();

    await tx.insert(featureSnapshots).values({
      instrumentId: options.spotInstrumentId,
      evaluatedAt: new Date(now),
      timeframe: sourceTimeframe,
      close: latest.close,
      atr: result.features.atr,
      realizedVolatility: decimalOrNull(result.features.realizedVolatility),
      rsi: decimalOrNull(result.features.rsi),
      ema20: result.features.ema,
      vwap: result.features.vwap,
      delta: result.features.aggression.delta,
      openInterestChangePercent: decimalOrNull(result.features.oiChangePercent),
      fundingPercentile: decimalOrNull(result.features.fundingPercentile),
      basisBps: decimalOrNull(result.features.basisBps),
      structureState: result.features.structure,
      experimentalFeatures: {
        dataQuality: result.features.dataQuality,
        aggression: result.features.aggression,
        flow: result.features.flow ?? null,
      },
      featureVersion: result.features.version,
    });
    const [evaluation] = await tx.insert(marketStateEvaluations).values({
      instrumentId: options.spotInstrumentId,
      evaluatedAt: new Date(now),
      engineVersion: result.version,
      structuralRegime: result.state.structuralRegime,
      tacticalCondition: result.state.tacticalCondition,
      positioningState: result.state.positioningState,
      flowState: result.state.flowState,
      volatilityState: result.state.volatilityState,
      liquidityState: result.state.liquidityState,
      tradeability: result.state.tradeability,
      structureScore: score(result.state.structure.score),
      flowScore: score(result.state.flow.score),
      pressureScore: score(result.state.pressure.score),
      temperatureScore: score(result.state.temperature.score),
      confidenceScore: score(result.proposal.confidence.score),
      confidenceBand: result.proposal.confidence.band,
      dataQualityScore: score(result.features.dataQuality.score),
      summary: result.proposal.abstentionReason ?? result.proposal.alternativeScenario,
      dimensions,
      scenarios: {
        alternativeScenario: result.proposal.alternativeScenario,
        ifThen: result.decision.ifThen,
        entryEvaluation: result.decision.entryEvaluation,
        paths: result.decision.scenarios,
      },
      triggerReason: options.reason,
      marketSnapshotId: options.snapshotReference.id,
      expiresAt: new Date(result.proposal.expiresAt),
    }).returning({ id: marketStateEvaluations.id });
    const status = result.proposal.direction === 'none'
      ? 'no_trade'
      : result.state.tradeability.startsWith('conditional') ? 'conditional' : 'watching';
    const [proposal] = await tx.insert(positionProposals).values({
      marketStateEvaluationId: evaluation!.id,
      direction: result.proposal.direction,
      status,
      setupType: result.proposal.setup,
      activationCondition: result.proposal.activation,
      entryMin: result.proposal.entryZone?.low ?? null,
      entryMax: result.proposal.entryZone?.high ?? null,
      invalidationPrice: result.proposal.invalidation,
      target1: result.proposal.targets[0] ?? null,
      target2: result.proposal.targets[1] ?? null,
      target3: result.proposal.targets[2] ?? null,
      expectedRewardRisk: decimalOrNull(result.proposal.rewardRisk),
      maximumSuggestedLeverage: result.proposal.leverage,
      riskClassification: result.proposal.riskClass,
      confidenceScore: score(result.proposal.confidence.score),
      confidenceBand: result.proposal.confidence.band,
      alternativeScenario: result.proposal.alternativeScenario,
      abstentionReason: result.proposal.abstentionReason,
      timeHorizon: '4h–1d',
      createdAt: new Date(result.proposal.createdAt),
      expiresAt: new Date(result.proposal.expiresAt),
    }).returning({ id: positionProposals.id });
    const evidence = [...result.proposal.evidence, ...result.proposal.contradictingEvidence];
    if (evidence.length) {
      await tx.insert(evaluationEvidence).values(evidence.map((item) => ({
        proposalId: proposal!.id,
        marketStateEvaluationId: evaluation!.id,
        category: item.category,
        timeframe: item.timeframe,
        signal: item.signal,
        rawValue: item.rawValue == null ? null : String(item.rawValue),
        normalizedScore: String(item.normalizedScore),
        weight: String(item.weight),
        contribution: String(item.contribution),
        supportsProposal: item.supportsProposal,
        explanation: item.explanation,
        metadata: item.metadata ?? {},
      })));
    }
    if (result.proposal.direction !== 'none' && result.proposal.invalidation) {
      await tx.insert(evaluationOutcomes).values({
        proposalId: proposal!.id,
        measuredAt: new Date(now),
        outcome: 'not_activated',
        outcomeEngineVersion: result.version,
      });
    }
    return { evaluationId: evaluation!.id, proposalId: proposal!.id, marketSnapshotId: options.snapshotReference.id };
  });

  const response: EvaluationResult = {
    ...persisted,
    tradeability: result.state.tradeability,
    direction: result.proposal.direction,
    spotPrice: inputs.spotPrice ?? latest.close,
    features: result.features,
    state: result.state,
    engineVersion: result.version,
  };
  log('info', 'market evaluation persisted', {
    evaluationId: response.evaluationId,
    proposalId: response.proposalId,
    marketSnapshotId: response.marketSnapshotId,
    tradeability: response.tradeability,
    direction: response.direction,
    spotPrice: response.spotPrice,
    sourceTimeframe,
    reason: options.reason,
  });

  await notifyChannel(db, 'market_state', {
    evaluationId: response.evaluationId,
    marketSnapshotId: response.marketSnapshotId,
    tradeability: response.tradeability,
    direction: response.direction,
    spotPrice: response.spotPrice,
    dataQualityScore: options.snapshotReference.dataQualityScore,
    dataQualityState: options.snapshotReference.dataQualityState,
    evaluatedAt: new Date(now).toISOString(),
    reason: options.reason,
  });

  return response;
}
