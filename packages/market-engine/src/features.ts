import { EngineThresholds } from '@bme/config';
import { FEATURE_VERSION } from '@bme/shared-types';
import { decimal } from './decimal.js';
import type {
  Candle,
  DataQualityInputs,
  DataQualityResult,
  FeatureSet,
  MarketInputs,
  Swing,
  Trade,
} from './types.js';

const clamp = (value: number, lower: number, upper: number) =>
  Math.min(upper, Math.max(lower, value));

export function atr(candles: Candle[], period = 14): string | null {
  if (period <= 0 || candles.length < period + 1) return null;
  const ranges = candles.slice(-period).map((candle, offset) => {
    const previous = candles[candles.length - period + offset - 1]!;
    return Math.max(
      decimal.toNumber(decimal.sub(candle.high, candle.low)),
      Math.abs(decimal.toNumber(decimal.sub(candle.high, previous.close))),
      Math.abs(decimal.toNumber(decimal.sub(candle.low, previous.close))),
    );
  });
  return decimal.fromNumber(ranges.reduce((sum, value) => sum + value, 0) / period);
}

/** Returns annualization-neutral realized volatility; callers choose timeframe interpretation. */
export function realizedVolatility(closes: string[], window: number): number | null {
  if (window <= 1 || closes.length < window + 1) return null;
  const values = closes.slice(-(window + 1)).map(decimal.toNumber);
  const returns = values.slice(1).map((value, index) => Math.log(value / values[index]!));
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / returns.length;
  return Math.sqrt(variance) * Math.sqrt(window) * 100;
}

export function rsi(closes: string[], period = 14): number | null {
  if (period <= 0 || closes.length < period + 1) return null;
  const changes = closes
    .slice(-(period + 1))
    .map(decimal.toNumber)
    .slice(1)
    .map(
      (value, index, array) =>
        value - decimal.toNumber(closes[closes.length - period - 1 + index]!),
    );
  const gains = changes.map((change) => Math.max(change, 0));
  const losses = changes.map((change) => Math.max(-change, 0));
  const averageGain = gains.reduce((sum, value) => sum + value, 0) / period;
  const averageLoss = losses.reduce((sum, value) => sum + value, 0) / period;
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

export function ema(values: string[], period: number): string | null {
  if (period <= 0 || values.length < period) return null;
  const multiplier = 2 / (period + 1);
  let current =
    values
      .slice(0, period)
      .map(decimal.toNumber)
      .reduce((sum, value) => sum + value, 0) / period;
  for (const value of values.slice(period))
    current = (decimal.toNumber(value) - current) * multiplier + current;
  return decimal.fromNumber(current);
}

export function vwap(candles: Candle[]): string | null {
  if (!candles.length) return null;
  let weighted = '0';
  let volume = '0';
  for (const candle of candles) {
    const typical = decimal.div(
      decimal.add(decimal.add(candle.high, candle.low), candle.close),
      '3',
    );
    if (!typical) continue;
    weighted = decimal.add(weighted, decimal.mul(typical, candle.volume));
    volume = decimal.add(volume, candle.volume);
  }
  return decimal.div(weighted, volume);
}

export function swingHighsLows(candles: Candle[], lookback = 2): Swing[] {
  if (lookback < 1 || candles.length < lookback * 2 + 1) return [];
  const swings: Swing[] = [];
  for (let index = lookback; index < candles.length - lookback; index += 1) {
    const candle = candles[index]!;
    const surrounding = candles.slice(index - lookback, index + lookback + 1);
    if (surrounding.every((item) => decimal.compare(candle.high, item.high) >= 0)) {
      swings.push({ index, time: candle.closeTime, price: candle.high, type: 'high' });
    }
    if (surrounding.every((item) => decimal.compare(candle.low, item.low) <= 0)) {
      swings.push({ index, time: candle.closeTime, price: candle.low, type: 'low' });
    }
  }
  return swings.sort((a, b) => a.index - b.index || (a.type === 'high' ? -1 : 1));
}

export function structureClassification(swings: Swing[]): FeatureSet['structure'] {
  const highs = swings.filter((swing) => swing.type === 'high').slice(-2);
  const lows = swings.filter((swing) => swing.type === 'low').slice(-2);
  if (highs.length < 2 || lows.length < 2) return 'insufficient_data';
  const higherHigh = decimal.compare(highs[1]!.price, highs[0]!.price) > 0;
  const higherLow = decimal.compare(lows[1]!.price, lows[0]!.price) > 0;
  const lowerHigh = decimal.compare(highs[1]!.price, highs[0]!.price) < 0;
  const lowerLow = decimal.compare(lows[1]!.price, lows[0]!.price) < 0;
  if (higherHigh && higherLow) return 'HH_HL';
  if (lowerHigh && lowerLow) return 'LH_LL';
  return 'mixed';
}

export function percentile(values: number[], value: number): number | null {
  if (!values.length) return null;
  return (values.filter((item) => item <= value).length / values.length) * 100;
}

export function zScore(values: number[], value: number): number | null {
  if (!values.length) return null;
  const mean = values.reduce((sum, item) => sum + item, 0) / values.length;
  const deviation = Math.sqrt(
    values.reduce((sum, item) => sum + (item - mean) ** 2, 0) / values.length,
  );
  return deviation === 0 ? 0 : (value - mean) / deviation;
}

export function candleAnatomy(candle: Candle): {
  bodyToRange: number;
  upperWick: number;
  lowerWick: number;
  rangePosition: number;
} {
  const high = decimal.toNumber(candle.high);
  const low = decimal.toNumber(candle.low);
  const open = decimal.toNumber(candle.open);
  const close = decimal.toNumber(candle.close);
  const range = high - low;
  if (range <= 0) return { bodyToRange: 0, upperWick: 0, lowerWick: 0, rangePosition: 0.5 };
  return {
    bodyToRange: Math.abs(close - open) / range,
    upperWick: (high - Math.max(open, close)) / range,
    lowerWick: (Math.min(open, close) - low) / range,
    rangePosition: (close - low) / range,
  };
}

export function tradeAggression(trades: Trade[]): {
  buyVolume: string;
  sellVolume: string;
  delta: string;
  imbalance: number;
} {
  let buyVolume = '0';
  let sellVolume = '0';
  for (const trade of trades) {
    if (trade.buyerMaker) sellVolume = decimal.add(sellVolume, trade.quantity);
    else buyVolume = decimal.add(buyVolume, trade.quantity);
  }
  const delta = decimal.sub(buyVolume, sellVolume);
  const total = decimal.add(buyVolume, sellVolume);
  return {
    buyVolume,
    sellVolume,
    delta,
    imbalance: decimal.compare(total, '0') === 0 ? 0 : decimal.toNumber(decimal.div(delta, total)!),
  };
}

export const fundingPercentile = (rates: string[], window = rates.length): number | null => {
  const sample = rates.slice(-window).map(decimal.toNumber);
  return sample.length ? percentile(sample, sample[sample.length - 1]!) : null;
};

export const basisBps = (spot: string, futures: string): number | null => {
  if (decimal.compare(spot, '0') <= 0) return null;
  return decimal.toNumber(decimal.div(decimal.sub(futures, spot), spot)!) * 10_000;
};

export function oiChangePercent(points: { value: string }[], intervals = 1): number | null {
  if (intervals < 1 || points.length <= intervals) return null;
  const current = points[points.length - 1]!.value;
  const prior = points[points.length - 1 - intervals]!.value;
  if (decimal.compare(prior, '0') === 0) return null;
  return decimal.toNumber(decimal.div(decimal.sub(current, prior), prior)!) * 100;
}

export function scoreDataQuality(input: DataQualityInputs): DataQualityResult {
  const expected = input.expectedCandleCount ?? input.candleCount;
  const missing = input.missingCandles ?? Math.max(0, expected - input.candleCount);
  let score = 100;
  score -= clamp((missing / Math.max(1, expected)) * 50, 0, 50);
  score -= clamp((input.invalidRecords ?? 0) * 5, 0, 30);
  if ((input.staleMs ?? 0) > 300_000) score -= 30;
  else if ((input.staleMs ?? 0) > 120_000) score -= 15;
  if (input.requiredStreamsPresent === false) score -= 30;
  score = Math.round(clamp(score, 0, 100));
  const state =
    score >= 85
      ? 'excellent'
      : score >= 70
        ? 'good'
        : score >= 50
          ? 'degraded'
          : score >= 30
            ? 'poor'
            : 'unusable';
  const reasons = [
    ...(missing ? [`${missing} missing candle(s)`] : []),
    ...((input.invalidRecords ?? 0) ? [`${input.invalidRecords} invalid record(s)`] : []),
    ...((input.staleMs ?? 0) > 120_000 ? ['market data is stale'] : []),
    ...(input.requiredStreamsPresent === false ? ['required data stream missing'] : []),
  ];
  return { score, state, reasons };
}

export function computeFeatures(input: MarketInputs): FeatureSet {
  const closes = input.candles.map((candle) => candle.close);
  const swings = swingHighsLows(input.candles);
  return {
    version: FEATURE_VERSION,
    atr: atr(input.candles),
    realizedVolatility: realizedVolatility(closes, 14),
    rsi: rsi(closes),
    ema: ema(closes, 14),
    vwap: vwap(input.candles),
    swings,
    structure: structureClassification(swings),
    aggression: tradeAggression(input.spotTrades ?? input.trades ?? []),
    fundingPercentile: fundingPercentile(input.fundingRates ?? []),
    basisBps:
      input.spotPrice && input.futuresPrice ? basisBps(input.spotPrice, input.futuresPrice) : null,
    oiChangePercent: oiChangePercent(input.openInterest ?? []),
    dataQuality: scoreDataQuality({
      candleCount: input.candles.length,
      staleMs: input.candles.length
        ? Math.max(
            0,
            (input.now ?? Date.now()) - input.candles[input.candles.length - 1]!.closeTime,
          )
        : undefined,
      requiredStreamsPresent: input.candles.length > 0,
    }),
    flow:
      input.spotCvd !== undefined || input.futuresCvd !== undefined || input.flowDivergence !== undefined
        ? {
            spotCvd: input.spotCvd ?? null,
            futuresCvd: input.futuresCvd ?? null,
            divergence: input.flowDivergence ?? null,
          }
        : undefined,
  };
}

export { EngineThresholds };
