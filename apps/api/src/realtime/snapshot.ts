import { desc, eq } from 'drizzle-orm';
import { collectorHealth, instruments, marketStateEvaluations, positionProposals } from '@bme/database';
import type {
  CollectorHealthSnapshot,
  DataQualitySnapshot,
  MarketStateEvaluationSnapshot,
  PositionProposalSnapshot,
  RealtimeSnapshotPayload,
  TickerSnapshot,
} from '@bme/shared-types';
import { demoMarketStates, demoProposals } from '../demo/fixtures.js';
import type { AppContext } from '../lib/context.js';
import { liveTicker } from '../lib/market-data.js';

function toTickerSnapshot(ticker: Awaited<ReturnType<typeof liveTicker>>): TickerSnapshot {
  return {
    symbol: 'BTCUSDT',
    spotPrice: ticker.spot != null ? String(ticker.spot) : null,
    futuresPrice: ticker.futures != null ? String(ticker.futures) : null,
    markPrice: ticker.mark != null ? String(ticker.mark) : null,
    basisBps: ticker.basisBps,
    fundingRate: ticker.fundingRate != null ? String(ticker.fundingRate) : null,
    openInterest: ticker.openInterest != null ? String(ticker.openInterest) : null,
    updatedAt: ticker.updatedAt,
  };
}

function demoTicker(): TickerSnapshot {
  return {
    symbol: 'BTCUSDT',
    spotPrice: '118432.5',
    futuresPrice: '118469.2',
    markPrice: '118450.1',
    basisBps: 3.1,
    fundingRate: '0.0001',
    openInterest: '120000',
    updatedAt: new Date().toISOString(),
  };
}

function toMarketStateSnapshot(row: {
  id: string;
  evaluatedAt: Date;
  engineVersion: string;
  structuralRegime: string;
  tacticalCondition: string;
  positioningState: string;
  flowState: string;
  volatilityState: string;
  tradeability: string;
  confidenceScore: number;
  confidenceBand: string;
  dataQualityScore: number;
  summary: string;
}): MarketStateEvaluationSnapshot {
  return {
    id: row.id,
    evaluatedAt: row.evaluatedAt.toISOString(),
    engineVersion: row.engineVersion,
    structuralRegime: row.structuralRegime as MarketStateEvaluationSnapshot['structuralRegime'],
    tacticalCondition: row.tacticalCondition as MarketStateEvaluationSnapshot['tacticalCondition'],
    positioningState: row.positioningState as MarketStateEvaluationSnapshot['positioningState'],
    flowState: row.flowState as MarketStateEvaluationSnapshot['flowState'],
    volatilityState: row.volatilityState as MarketStateEvaluationSnapshot['volatilityState'],
    tradeability: row.tradeability as MarketStateEvaluationSnapshot['tradeability'],
    confidenceScore: row.confidenceScore,
    confidenceBand: row.confidenceBand as MarketStateEvaluationSnapshot['confidenceBand'],
    dataQualityScore: row.dataQualityScore,
    summary: row.summary,
  };
}

function toProposalSnapshot(row: {
  id: string;
  direction: string;
  status: string;
  setupType: string;
  entryMin: string | null;
  entryMax: string | null;
  invalidationPrice: string | null;
  target1: string | null;
  target2: string | null;
  target3: string | null;
  expectedRewardRisk: string | null;
  maximumSuggestedLeverage: string;
  riskClassification: string;
  confidenceScore: number;
  confidenceBand: string;
  abstentionReason: string | null;
  createdAt: Date;
  expiresAt: Date | null;
}): PositionProposalSnapshot {
  return {
    id: row.id,
    direction: row.direction as PositionProposalSnapshot['direction'],
    status: row.status as PositionProposalSnapshot['status'],
    setupType: row.setupType as PositionProposalSnapshot['setupType'],
    entryMin: row.entryMin,
    entryMax: row.entryMax,
    invalidationPrice: row.invalidationPrice,
    target1: row.target1,
    target2: row.target2,
    target3: row.target3,
    expectedRewardRisk: row.expectedRewardRisk != null ? Number(row.expectedRewardRisk) : null,
    maximumSuggestedLeverage:
      row.maximumSuggestedLeverage as PositionProposalSnapshot['maximumSuggestedLeverage'],
    riskClassification: row.riskClassification as PositionProposalSnapshot['riskClassification'],
    confidenceScore: row.confidenceScore,
    confidenceBand: row.confidenceBand as PositionProposalSnapshot['confidenceBand'],
    abstentionReason: row.abstentionReason,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString(),
  };
}

function demoMarketStateSnapshot(
  state: (typeof demoMarketStates)[number],
): MarketStateEvaluationSnapshot {
  return {
    id: state.id,
    evaluatedAt: state.evaluatedAt,
    engineVersion: state.engineVersion,
    structuralRegime: state.structuralRegime as MarketStateEvaluationSnapshot['structuralRegime'],
    tacticalCondition: state.tacticalCondition as MarketStateEvaluationSnapshot['tacticalCondition'],
    positioningState: state.positioningState as MarketStateEvaluationSnapshot['positioningState'],
    flowState: state.flowState as MarketStateEvaluationSnapshot['flowState'],
    volatilityState: state.volatilityState as MarketStateEvaluationSnapshot['volatilityState'],
    tradeability: state.tradeability as MarketStateEvaluationSnapshot['tradeability'],
    confidenceScore: state.confidenceScore,
    confidenceBand: state.confidenceBand as MarketStateEvaluationSnapshot['confidenceBand'],
    dataQualityScore: state.dataQualityScore,
    summary: state.summary,
  };
}

function demoProposalSnapshot(proposal: (typeof demoProposals)[number]): PositionProposalSnapshot {
  return {
    id: proposal.id,
    direction: proposal.direction as PositionProposalSnapshot['direction'],
    status: proposal.status as PositionProposalSnapshot['status'],
    setupType: proposal.setupType as PositionProposalSnapshot['setupType'],
    entryMin: proposal.entryMin != null ? String(proposal.entryMin) : null,
    entryMax: proposal.entryMax != null ? String(proposal.entryMax) : null,
    invalidationPrice: proposal.invalidationPrice != null ? String(proposal.invalidationPrice) : null,
    target1: proposal.target1 != null ? String(proposal.target1) : null,
    target2: proposal.target2 != null ? String(proposal.target2) : null,
    target3: proposal.target3 != null ? String(proposal.target3) : null,
    expectedRewardRisk: proposal.expectedRewardRisk ?? null,
    maximumSuggestedLeverage:
      proposal.maximumSuggestedLeverage as PositionProposalSnapshot['maximumSuggestedLeverage'],
    riskClassification: proposal.riskClassification as PositionProposalSnapshot['riskClassification'],
    confidenceScore: proposal.confidenceScore,
    confidenceBand: proposal.confidenceBand as PositionProposalSnapshot['confidenceBand'],
    abstentionReason: proposal.abstentionReason,
    createdAt: proposal.createdAt,
    expiresAt: proposal.expiresAt,
  };
}

/** Builds the full-state payload sent on WebSocket connect and on client-requested resync. */
export async function buildSnapshot(ctx: AppContext): Promise<RealtimeSnapshotPayload> {
  if (ctx.config.DEMO_MODE) {
    const latestState = demoMarketStates.at(-1);
    const proposal = demoProposals[0];
    return {
      ticker: demoTicker(),
      marketState: latestState ? demoMarketStateSnapshot(latestState) : null,
      proposal: proposal ? demoProposalSnapshot(proposal) : null,
      dataQuality: { score: 96, state: 'excellent', reasons: [], updatedAt: new Date().toISOString() },
      collectorHealth: [
        {
          connector: 'binance',
          stream: 'demo',
          status: 'healthy',
          lastEventAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    };
  }

  const [ticker, marketStateRows, proposalRows, collectorHealthRows] = await Promise.all([
    liveTicker(ctx),
    ctx.db
      .select({ evaluation: marketStateEvaluations })
      .from(marketStateEvaluations)
      .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
      .where(eq(instruments.symbol, 'BTCUSDT'))
      .orderBy(desc(marketStateEvaluations.evaluatedAt))
      .limit(1),
    ctx.db
      .select({ proposal: positionProposals })
      .from(positionProposals)
      .innerJoin(
        marketStateEvaluations,
        eq(marketStateEvaluations.id, positionProposals.marketStateEvaluationId),
      )
      .innerJoin(instruments, eq(instruments.id, marketStateEvaluations.instrumentId))
      .where(eq(instruments.symbol, 'BTCUSDT'))
      .orderBy(desc(positionProposals.createdAt))
      .limit(1),
    ctx.db.select().from(collectorHealth),
  ]);

  const dataQuality: DataQualitySnapshot | null = marketStateRows[0]
    ? {
        score: marketStateRows[0].evaluation.dataQualityScore,
        state:
          marketStateRows[0].evaluation.dataQualityScore >= 85
            ? 'excellent'
            : marketStateRows[0].evaluation.dataQualityScore >= 70
              ? 'good'
              : marketStateRows[0].evaluation.dataQualityScore >= 50
                ? 'degraded'
                : marketStateRows[0].evaluation.dataQualityScore >= 30
                  ? 'poor'
                  : 'unusable',
        reasons: [],
        updatedAt: marketStateRows[0].evaluation.evaluatedAt.toISOString(),
      }
    : null;

  const collectorHealthSnapshots: CollectorHealthSnapshot[] = collectorHealthRows.map((row) => ({
    connector: row.connector,
    stream: row.stream,
    status: row.status,
    lastEventAt: row.lastEventAt?.toISOString() ?? null,
    lastSuccessfulWriteAt: row.lastSuccessfulWriteAt?.toISOString() ?? null,
    reconnectCount: row.reconnectCount,
    duplicateCount: row.duplicateCount,
    lateEventCount: row.lateEventCount,
    gapCount: row.gapCount,
    clockDriftMs: row.clockDriftMs,
    errorMessage: row.errorMessage,
    updatedAt: row.updatedAt.toISOString(),
  }));

  return {
    ticker: toTickerSnapshot(ticker),
    marketState: marketStateRows[0] ? toMarketStateSnapshot(marketStateRows[0].evaluation) : null,
    proposal: proposalRows[0] ? toProposalSnapshot(proposalRows[0].proposal) : null,
    dataQuality,
    collectorHealth: collectorHealthSnapshots,
  };
}
