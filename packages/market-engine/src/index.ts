import { ENGINE_VERSION, FEATURE_VERSION } from '@bme/shared-types';
import { computeFeatures, scoreDataQuality } from './features.js';
import { updateOutcome } from './outcome.js';
import { evaluatePosition } from './position.js';
import { buildDecisionFramework, buildScenarioPaths } from './scenarios.js';
import { computeMarketState } from './state.js';
import type { MarketInputs } from './types.js';

export { ENGINE_VERSION, FEATURE_VERSION };
export { computeFeatures, scoreDataQuality, updateOutcome, evaluatePosition };
export { buildDecisionFramework, buildScenarioPaths };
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
export type { DecisionFramework, ScenarioPath, ScenarioName } from './scenarios.js';

export function evaluateMarket(input: MarketInputs) {
  const features = computeFeatures(input);
  const state = computeMarketState(features);
  const proposal = evaluatePosition(input, features, state);
  const decision = buildDecisionFramework(features, state, proposal, input.spotPrice ?? null);
  return { version: ENGINE_VERSION, features, state, proposal, decision };
}
