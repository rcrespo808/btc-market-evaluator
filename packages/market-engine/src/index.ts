import { ENGINE_VERSION, FEATURE_VERSION } from '@bme/shared-types';
import { computeFeatures, scoreDataQuality } from './features.js';
import { updateOutcome } from './outcome.js';
import { evaluatePosition } from './position.js';
import { computeMarketState } from './state.js';
import type { MarketInputs } from './types.js';

export { ENGINE_VERSION, FEATURE_VERSION };
export { computeFeatures, scoreDataQuality, updateOutcome, evaluatePosition };
export {
  atr,
  basisBps,
  candleAnatomy,
  ema,
  fundingPercentile,
  oiChangePercent,
  percentile,
  realizedVolatility,
  rsi,
  structureClassification,
  swingHighsLows,
  tradeAggression,
  vwap,
  zScore,
} from './features.js';
export {
  detectBreakoutAcceptance,
  detectFailedBreakout,
  detectLiquiditySweep,
} from './position.js';
export { computeMarketState };
export type * from './types.js';

export function evaluateMarket(input: MarketInputs) {
  const features = computeFeatures(input);
  const state = computeMarketState(features);
  const proposal = evaluatePosition(input, features, state);
  return { version: ENGINE_VERSION, features, state, proposal };
}
