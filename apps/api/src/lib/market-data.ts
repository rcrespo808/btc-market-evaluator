import { and, desc, eq } from 'drizzle-orm';
import {
  candles,
  derivativesSnapshots,
  fundingRates,
  instruments,
  openInterestSnapshots,
} from '@bme/database';
import type { AppContext } from './context.js';

export async function instrumentId(
  ctx: AppContext,
  marketType: 'spot' | 'futures',
  symbol = 'BTCUSDT',
): Promise<number | null> {
  const rows = await ctx.db
    .select({ id: instruments.id })
    .from(instruments)
    .where(and(eq(instruments.symbol, symbol), eq(instruments.marketType, marketType)))
    .limit(1);
  return rows[0]?.id ?? null;
}

export async function latestClose(
  ctx: AppContext,
  marketType: 'spot' | 'futures',
): Promise<{ price: number; openTime: string } | null> {
  const id = await instrumentId(ctx, marketType);
  if (id == null) return null;
  const rows = await ctx.db
    .select({ close: candles.close, openTime: candles.openTime })
    .from(candles)
    .where(and(eq(candles.instrumentId, id), eq(candles.interval, '1m')))
    .orderBy(desc(candles.openTime))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return { price: Number(row.close), openTime: row.openTime.toISOString() };
}

export interface LiveTicker {
  symbol: 'BTCUSDT';
  spot: number | null;
  futures: number | null;
  mark: number | null;
  basisPercent: number | null;
  basisBps: number | null;
  fundingRate: number | null;
  openInterest: number | null;
  spotOpenTime: string | null;
  futuresOpenTime: string | null;
  derivativeObservedAt: string | null;
  updatedAt: string;
}

export async function liveTicker(ctx: AppContext): Promise<LiveTicker> {
  const [spot, futures, funding, oi, derivative] = await Promise.all([
    latestClose(ctx, 'spot'),
    latestClose(ctx, 'futures'),
    ctx.db.select().from(fundingRates).orderBy(desc(fundingRates.fundingTime)).limit(1),
    ctx.db
      .select()
      .from(openInterestSnapshots)
      .orderBy(desc(openInterestSnapshots.observedAt))
      .limit(1),
    ctx.db
      .select()
      .from(derivativesSnapshots)
      .orderBy(desc(derivativesSnapshots.observedAt))
      .limit(1),
  ]);
  const spotPrice = spot?.price ?? null;
  const futuresPrice = futures?.price ?? null;
  const markPrice = funding[0]?.markPrice != null ? Number(funding[0].markPrice) : futuresPrice;
  const basis =
    spotPrice != null && futuresPrice != null && spotPrice !== 0
      ? ((futuresPrice - spotPrice) / spotPrice) * 100
      : null;
  return {
    symbol: 'BTCUSDT',
    spot: spotPrice,
    futures: futuresPrice,
    mark: markPrice,
    basisPercent: basis,
    basisBps: basis != null ? basis * 100 : null,
    fundingRate: funding[0]?.fundingRate != null ? Number(funding[0].fundingRate) : null,
    openInterest: oi[0]?.openInterest != null ? Number(oi[0].openInterest) : null,
    spotOpenTime: spot?.openTime ?? null,
    futuresOpenTime: futures?.openTime ?? null,
    derivativeObservedAt: derivative[0]?.observedAt?.toISOString() ?? null,
    updatedAt: new Date().toISOString(),
  };
}

/** Deterministic placeholder returned when live prices exist but no persisted evaluation does yet. */
export function syntheticNoTrade(ticker: Pick<LiveTicker, 'symbol'>) {
  return {
    id: 'live-insufficient-data',
    evaluatedAt: new Date().toISOString(),
    engineVersion: 'pending',
    structuralRegime: 'insufficient_data',
    tacticalCondition: 'indeterminate',
    positioningState: 'balanced',
    flowState: 'balanced',
    volatilityState: 'quiet',
    liquidityState: 'unknown',
    tradeability: 'insufficient_data',
    structureScore: 0,
    flowScore: 0,
    pressureScore: 0,
    temperatureScore: 0,
    confidenceScore: 0,
    confidenceBand: 'very_low',
    dataQualityScore: 0,
    summary: 'Live prices are available, but no persisted market evaluation exists yet.',
    dimensions: {},
    scenarios: {},
    expiresAt: null,
    symbol: ticker.symbol,
  };
}
