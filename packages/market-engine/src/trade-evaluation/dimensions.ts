import { EngineThresholds } from '@bme/config';
import type {
  FlowDivergenceInterpretation,
  LeverageGuidance,
  TargetEvaluation,
  TemperatureState,
} from '@bme/shared-types';
import { decimal } from '../decimal.js';
import type { FeatureSet, MarketState, Swing } from '../types.js';
import { resolveEntryReference, type TradeIntentCreate } from './validation.js';

export interface DimensionScoreResult {
  score: number;
  label: string;
  explanation: string;
  supporting: string[];
  contradictory: string[];
}

export interface LeverageScoreResult extends DimensionScoreResult {
  recommendedLeverage: LeverageGuidance;
  leverageDominatesThesis: boolean;
}

const clamp100 = (value: number): number => Math.max(0, Math.min(100, Math.round(value)));

function atrNumber(atr: string | null | undefined): number | null {
  if (atr === null || atr === undefined) return null;
  const n = decimal.toNumber(atr);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function distanceAtr(from: string, to: string, atr: string | null | undefined): number | null {
  const a = atrNumber(atr);
  if (a === null) return null;
  return Math.abs(decimal.toNumber(decimal.sub(from, to))) / a;
}

function nearestSwing(
  swings: Swing[],
  side: 'high' | 'low',
  reference: string,
): Swing | null {
  const candidates = swings.filter((s) => s.type === side);
  if (candidates.length === 0) return null;
  let best: Swing | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const swing of candidates) {
    const dist = Math.abs(decimal.toNumber(decimal.sub(swing.price, reference)));
    if (dist < bestDist) {
      bestDist = dist;
      best = swing;
    }
  }
  return best;
}

export function scoreStructuralAlignment(
  intent: TradeIntentCreate,
  marketState: MarketState,
  features: FeatureSet,
): DimensionScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  let score = 50;

  const bullish = intent.direction === 'long';
  const regime = marketState.structuralRegime;
  const aligned =
    (bullish && (regime === 'bull_trend' || marketState.tradeability === 'favorable_long')) ||
    (!bullish && (regime === 'bear_trend' || marketState.tradeability === 'favorable_short'));
  const conditional =
    (bullish && marketState.tradeability === 'conditional_long') ||
    (!bullish && marketState.tradeability === 'conditional_short');
  const counter =
    (bullish && (regime === 'bear_trend' || marketState.tradeability === 'favorable_short')) ||
    (!bullish && (regime === 'bull_trend' || marketState.tradeability === 'favorable_long'));

  if (aligned) {
    score += 25;
    supporting.push(`Structural regime ${regime} aligns with ${intent.direction}.`);
  } else if (conditional) {
    score += 5;
    supporting.push(`Tradeability is conditional for ${intent.direction}.`);
  } else if (counter) {
    score -= 30;
    contradictory.push(`Countertrend vs regime ${regime} / tradeability ${marketState.tradeability}.`);
  } else if (regime === 'insufficient_data') {
    score -= 20;
    contradictory.push('Structural regime is insufficient_data.');
  } else {
    score -= 5;
    contradictory.push(`Regime ${regime} is neutral-to-unclear for ${intent.direction}.`);
  }

  const structure = features.structure;
  if ((bullish && structure === 'HH_HL') || (!bullish && structure === 'LH_LL')) {
    score += 15;
    supporting.push(`Swing structure ${structure} supports ${intent.direction}.`);
  } else if (structure === 'mixed') {
    score -= 5;
    contradictory.push('Swing structure is mixed.');
  } else if (structure === 'insufficient_data') {
    score -= 15;
    contradictory.push('Insufficient swing structure data.');
  } else {
    score -= 15;
    contradictory.push(`Swing structure ${structure} opposes ${intent.direction}.`);
  }

  const entry = resolveEntryReference(intent);
  if (entry && features.vwap) {
    const vsVwap = decimal.compare(entry, features.vwap);
    if ((bullish && vsVwap <= 0) || (!bullish && vsVwap >= 0)) {
      score += 8;
      supporting.push(`Entry ${entry} is on the favorable side of VWAP ${features.vwap}.`);
    } else {
      score -= 8;
      contradictory.push(`Entry ${entry} is extended vs VWAP ${features.vwap}.`);
    }
  }

  const tactical = marketState.tacticalCondition;
  if (
    (bullish && (tactical === 'trend_continuation' || tactical === 'pullback' || tactical === 'liquidity_sweep')) ||
    (!bullish && (tactical === 'trend_continuation' || tactical === 'pullback' || tactical === 'liquidity_sweep'))
  ) {
    score += 5;
    supporting.push(`Tactical condition ${tactical} is workable.`);
  } else if (tactical === 'liquidation_cascade' || tactical === 'exhaustion') {
    score -= 10;
    contradictory.push(`Tactical condition ${tactical} elevates risk.`);
  }

  score = clamp100(score);
  const label =
    score >= 75
      ? 'aligned'
      : score >= 55
        ? 'conditionally_aligned'
        : score >= 40
          ? 'mixed'
          : counter
            ? 'countertrend'
            : 'misaligned';

  return {
    score,
    label,
    explanation: `Structural alignment for ${intent.direction} scores ${score}/100 under regime ${regime}.`,
    supporting,
    contradictory,
  };
}

export function scoreEntryQuality(
  intent: TradeIntentCreate,
  currentPrice: string,
  atr: string | null,
  features: FeatureSet,
): DimensionScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  const entry = resolveEntryReference(intent);
  if (!entry) {
    return {
      score: 0,
      label: 'invalid',
      explanation: 'No entry reference available to score entry quality.',
      supporting,
      contradictory: ['Missing entry price or zone.'],
    };
  }

  const atrDist = distanceAtr(currentPrice, entry, atr);
  const bullish = intent.direction === 'long';
  const priceVsEntry = decimal.compare(currentPrice, entry);
  let score = 55;
  let label = 'well_positioned';

  const inZone =
    intent.entryMin && intent.entryMax
      ? decimal.compare(currentPrice, intent.entryMin) >= 0 &&
        decimal.compare(currentPrice, intent.entryMax) <= 0
      : atrDist !== null && atrDist <= 0.25;

  if (intent.status === 'entered') {
    score += 10;
    supporting.push('Trade already entered; entry quality reflects fill vs plan.');
    label = 'well_positioned';
  } else if (inZone) {
    score += 20;
    supporting.push(`Price ${currentPrice} is inside/near the entry zone.`);
    label = 'well_positioned';
  } else if (atrDist !== null && atrDist <= 0.75) {
    score += 10;
    supporting.push(`Price is ${atrDist.toFixed(2)} ATR from entry — watching.`);
    label = 'waiting_for_confirmation';
  } else if (atrDist !== null && atrDist <= 1.5) {
    score -= 5;
    contradictory.push(`Price is ${atrDist.toFixed(2)} ATR from entry — premature.`);
    label = 'premature';
  } else if (atrDist !== null) {
    score -= 15;
    contradictory.push(`Price is ${atrDist.toFixed(2)} ATR from entry — far from activation.`);
    label = 'premature';
  }

  // Missed / chasing: price already moved through entry in trade direction.
  const missed =
    (bullish && priceVsEntry > 0 && !inZone && atrDist !== null && atrDist > 0.5) ||
    (!bullish && priceVsEntry < 0 && !inZone && atrDist !== null && atrDist > 0.5);
  if (missed) {
    if (atrDist !== null && atrDist > 1.5) {
      score = Math.min(score, 25);
      label = 'chasing';
      contradictory.push('Price has moved well beyond the planned entry (chasing).');
    } else {
      score = Math.min(score, 40);
      label = 'late';
      contradictory.push('Entry looks late relative to current price.');
    }
  }

  if (features.vwap) {
    const ext = distanceAtr(entry, features.vwap, atr);
    if (ext !== null && ext > 2) {
      score -= 12;
      contradictory.push(`Entry is ${ext.toFixed(2)} ATR from VWAP — extended.`);
    } else if (ext !== null && ext < 0.75) {
      score += 5;
      supporting.push('Entry is near VWAP.');
    }
  }

  if (features.structure === 'mixed') {
    score -= 8;
    contradictory.push('Entry sits in mixed/noisy structure.');
  }

  score = clamp100(score);
  return {
    score,
    label,
    explanation: `Entry quality labeled "${label}" at ${score}/100 (price ${currentPrice} vs entry ${entry}).`,
    supporting,
    contradictory,
  };
}

export function scoreStopQuality(
  intent: TradeIntentCreate,
  atr: string | null,
  swings: Swing[],
): DimensionScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  const entry = resolveEntryReference(intent);
  if (!entry) {
    return {
      score: 0,
      label: 'invalid',
      explanation: 'Cannot score stop without an entry reference.',
      supporting,
      contradictory: ['Missing entry reference.'],
    };
  }

  const stopDistAtr = distanceAtr(entry, intent.stopPrice, atr);
  const bullish = intent.direction === 'long';
  const swingSide = bullish ? 'low' : 'high';
  const swing = nearestSwing(swings, swingSide, intent.stopPrice);
  let score = 55;
  let label = 'structurally_defensible';

  if (stopDistAtr === null) {
    score = 40;
    contradictory.push('ATR unavailable; stop distance cannot be normalized.');
  } else if (stopDistAtr < 0.4) {
    score = 20;
    label = 'too_tight';
    contradictory.push(`Stop is only ${stopDistAtr.toFixed(2)} ATR away — ordinary noise can hit it.`);
  } else if (stopDistAtr < 0.75) {
    score = 45;
    label = 'slightly_tight';
    contradictory.push(`Stop is ${stopDistAtr.toFixed(2)} ATR — slightly tight vs volatility.`);
  } else if (stopDistAtr <= 2.5) {
    score = 75;
    label = 'structurally_defensible';
    supporting.push(`Stop is ${stopDistAtr.toFixed(2)} ATR from entry — within a defensible band.`);
  } else if (stopDistAtr <= 4) {
    score = 50;
    label = 'too_wide';
    contradictory.push(`Stop is ${stopDistAtr.toFixed(2)} ATR — wide vs typical structure.`);
  } else {
    score = 30;
    label = 'too_wide';
    contradictory.push(`Stop is ${stopDistAtr.toFixed(2)} ATR — excessively wide.`);
  }

  if (swing) {
    const swingDist = distanceAtr(intent.stopPrice, swing.price, atr);
    if (swingDist !== null && swingDist <= 0.35) {
      score += 10;
      supporting.push(`Stop is near swing ${swingSide} at ${swing.price}.`);
      if (label === 'slightly_tight') label = 'structurally_defensible';
    } else if (swingDist !== null && swingDist > 1.5) {
      score -= 10;
      contradictory.push(`Stop is ${swingDist.toFixed(2)} ATR from nearest swing ${swingSide}.`);
      if (label === 'structurally_defensible') label = 'not_structural';
    }
  } else {
    contradictory.push('No recent swing available to anchor the stop.');
    if (label === 'structurally_defensible') label = 'not_structural';
    score -= 5;
  }

  score = clamp100(score);
  return {
    score,
    label,
    explanation: `Stop quality "${label}" scores ${score}/100.`,
    supporting,
    contradictory,
  };
}

export function scoreTargets(
  intent: TradeIntentCreate,
  atr: string | null,
): TargetEvaluation[] {
  const entry = resolveEntryReference(intent);
  const risk =
    entry !== null ? Math.abs(decimal.toNumber(decimal.sub(entry, intent.stopPrice))) : null;

  return intent.targets.map((price, targetIndex) => {
    const reward =
      entry !== null ? Math.abs(decimal.toNumber(decimal.sub(price, entry))) : null;
    const rewardRisk =
      risk !== null && risk > 0 && reward !== null ? Number((reward / risk).toFixed(4)) : null;
    const distAtr =
      entry !== null ? distanceAtr(entry, price, atr) : null;

    let score = 50;
    let label = 'plausible';
    let explanation = `Target ${targetIndex + 1} at ${price}.`;

    if (rewardRisk === null) {
      score = 35;
      label = 'unscored';
      explanation = 'Cannot compute reward/risk without entry and stop.';
    } else if (rewardRisk < EngineThresholds.minRewardRisk) {
      score = 30;
      label = 'poor_reward_risk';
      explanation = `Reward/risk ${rewardRisk.toFixed(2)} is below minimum ${EngineThresholds.minRewardRisk}.`;
    } else if (rewardRisk < 2) {
      score = 60;
      label = 'acceptable_reward_risk';
      explanation = `Reward/risk ${rewardRisk.toFixed(2)} meets the floor.`;
    } else if (rewardRisk < 3.5) {
      score = 80;
      label = 'attractive_reward_risk';
      explanation = `Reward/risk ${rewardRisk.toFixed(2)} is attractive.`;
    } else {
      score = 70;
      label = 'ambitious';
      explanation = `Reward/risk ${rewardRisk.toFixed(2)} is ambitious; may require regime continuation.`;
    }

    if (distAtr !== null) {
      if (distAtr > 6) {
        score = Math.min(score, 40);
        label = 'distant';
        explanation += ` Distance ${distAtr.toFixed(2)} ATR is far for ${intent.timeframe}.`;
      } else if (distAtr < 0.5 && targetIndex === 0) {
        score = Math.min(score, 45);
        label = 'too_near';
        explanation += ` First target is only ${distAtr.toFixed(2)} ATR away.`;
      }
    }

    return {
      targetIndex,
      price,
      score: clamp100(score),
      rewardRisk,
      label,
      explanation,
    };
  });
}

export function aggregateTargetScore(targets: TargetEvaluation[]): DimensionScoreResult {
  if (targets.length === 0) {
    return {
      score: 0,
      label: 'missing',
      explanation: 'No targets to evaluate.',
      supporting: [],
      contradictory: ['At least one target is required.'],
    };
  }
  const score = clamp100(
    targets.reduce((sum, t) => sum + t.score, 0) / targets.length,
  );
  const supporting = targets.filter((t) => t.score >= 60).map((t) => t.explanation);
  const contradictory = targets.filter((t) => t.score < 60).map((t) => t.explanation);
  const label =
    score >= 75 ? 'strong_targets' : score >= 55 ? 'mixed_targets' : 'weak_targets';
  return {
    score,
    label,
    explanation: `Aggregate target score ${score}/100 across ${targets.length} target(s).`,
    supporting,
    contradictory,
  };
}

export function scoreFlowConfirmation(
  intent: TradeIntentCreate,
  spotDelta: number,
  futuresDelta: number,
  spotCvd: number,
  futuresCvd: number,
  divergence: FlowDivergenceInterpretation,
): DimensionScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  const sign = intent.direction === 'long' ? 1 : -1;
  const spotAlign = Math.sign(spotDelta) === sign || Math.sign(spotCvd) === sign;
  const futAlign = Math.sign(futuresDelta) === sign || Math.sign(futuresCvd) === sign;

  let score = 50;
  let label: string = 'neutral';

  if (spotAlign && futAlign && (divergence === 'confirmed' || divergence === 'balanced')) {
    score = 85;
    label = 'strong_confirmation';
    supporting.push('Spot and futures flow confirm the trade direction.');
  } else if (spotAlign || futAlign) {
    score = 65;
    label = 'partial_confirmation';
    supporting.push(
      spotAlign
        ? 'Spot flow aligns with the trade.'
        : 'Futures flow aligns with the trade.',
    );
    if (!spotAlign) contradictory.push('Spot flow does not confirm.');
    if (!futAlign) contradictory.push('Futures flow does not confirm.');
  } else if (divergence === 'divergent' || divergence === 'spot_led' || divergence === 'futures_led') {
    score = 35;
    label = 'divergent';
    contradictory.push(`Flow divergence interpretation: ${divergence}.`);
  } else {
    score = 25;
    label = 'contradictory';
    contradictory.push('Both spot and futures flow oppose the trade direction.');
  }

  if (
    (intent.direction === 'long' && divergence === 'long_liquidation') ||
    (intent.direction === 'short' && divergence === 'short_covering')
  ) {
    score = Math.min(score, 40);
    label = 'divergent';
    contradictory.push(`Adverse liquidation/covering regime: ${divergence}.`);
  }

  if (
    (intent.direction === 'long' && divergence === 'short_covering') ||
    (intent.direction === 'short' && divergence === 'long_liquidation')
  ) {
    score = Math.max(score, 70);
    supporting.push(`Supportive squeeze regime: ${divergence}.`);
  }

  return {
    score: clamp100(score),
    label,
    explanation: `Flow confirmation "${label}" for ${intent.direction} (spotΔ=${spotDelta}, futΔ=${futuresDelta}).`,
    supporting,
    contradictory,
  };
}

export function scorePositioning(
  intent: TradeIntentCreate,
  fundingPercentile: number | null,
  oiChange: number | null,
  basis: number | null,
  liquidationState: string,
): DimensionScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  let score = 55;
  let label = 'balanced';
  const long = intent.direction === 'long';

  if (fundingPercentile !== null) {
    const crowdedWith =
      (long && fundingPercentile >= 80) || (!long && fundingPercentile <= 20);
    const crowdedAgainst =
      (long && fundingPercentile <= 20) || (!long && fundingPercentile >= 80);
    if (crowdedWith) {
      score -= 20;
      label = 'crowded_with_trade';
      contradictory.push(
        `Funding percentile ${fundingPercentile} shows crowding with the ${intent.direction}.`,
      );
    } else if (crowdedAgainst) {
      score += 10;
      label = 'crowded_against_trade';
      supporting.push(
        `Funding percentile ${fundingPercentile} shows crowding against the trade (squeeze potential).`,
      );
    } else {
      supporting.push(`Funding percentile ${fundingPercentile} is not extreme.`);
    }
  }

  if (oiChange !== null) {
    if (Math.abs(oiChange) > 8) {
      score -= 10;
      contradictory.push(`OI change ${oiChange.toFixed(2)}% is elevated.`);
      if (label === 'balanced') label = 'unstable';
    } else if (Math.abs(oiChange) < 2) {
      supporting.push('OI change is calm.');
    }
  }

  if (basis !== null) {
    if ((long && basis > 40) || (!long && basis < -40)) {
      score -= 8;
      contradictory.push(`Basis ${basis} bps leans crowded with the trade.`);
    } else if ((long && basis < -20) || (!long && basis > 20)) {
      score += 5;
      supporting.push(`Basis ${basis} bps is not stretched with the trade.`);
    }
  }

  if (liquidationState === 'cascade' || liquidationState === 'accelerating') {
    score -= 25;
    label = 'unstable';
    contradictory.push(`Liquidation state "${liquidationState}" is unstable.`);
  } else if (liquidationState === 'deleveraging') {
    score -= 5;
    label = 'deleveraging';
    contradictory.push('Market is deleveraging.');
  } else if (liquidationState === 'quiet' || liquidationState === 'normal') {
    supporting.push(`Liquidation state "${liquidationState}" is manageable.`);
    if (label === 'balanced') label = 'supportive';
  }

  return {
    score: clamp100(score),
    label,
    explanation: `Positioning pressure labeled "${label}" at ${clamp100(score)}/100.`,
    supporting,
    contradictory,
  };
}

export function scoreTiming(
  intent: TradeIntentCreate,
  temperature: TemperatureState,
  atrPercentile: number | null,
  realizedVol: number | null,
  priceVelocity: number | null,
): DimensionScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  let score = 60;
  let label = 'favorable';

  switch (temperature) {
    case 'cold':
    case 'quiet':
      score += 10;
      label = 'calm';
      supporting.push(`Temperature ${temperature} favors controlled entries.`);
      break;
    case 'normal':
      supporting.push('Temperature is normal.');
      label = 'favorable';
      break;
    case 'warm':
      score -= 5;
      label = 'elevated';
      contradictory.push('Temperature is warm — size and timing matter more.');
      break;
    case 'hot':
      score -= 20;
      label = 'hot';
      contradictory.push('Temperature is hot — timing risk is elevated.');
      break;
    case 'extreme':
      score -= 35;
      label = 'extreme';
      contradictory.push('Temperature is extreme — unstable timing.');
      break;
  }

  if (atrPercentile !== null) {
    if (atrPercentile >= 90) {
      score -= 15;
      contradictory.push(`ATR percentile ${atrPercentile} is stretched.`);
      if (label === 'favorable' || label === 'calm') label = 'unstable';
    } else if (atrPercentile <= 40) {
      score += 5;
      supporting.push(`ATR percentile ${atrPercentile} is contained.`);
    }
  }

  if (realizedVol !== null && realizedVol > 80) {
    score -= 10;
    contradictory.push(`Realized volatility ${realizedVol} is elevated.`);
  }

  if (priceVelocity !== null) {
    const adverse =
      (intent.direction === 'long' && priceVelocity < -2) ||
      (intent.direction === 'short' && priceVelocity > 2);
    const favorable =
      (intent.direction === 'long' && priceVelocity > 0 && priceVelocity < 2) ||
      (intent.direction === 'short' && priceVelocity < 0 && priceVelocity > -2);
    if (adverse) {
      score -= 10;
      contradictory.push(`Price velocity ${priceVelocity} is adverse.`);
    } else if (favorable) {
      score += 5;
      supporting.push(`Price velocity ${priceVelocity} is constructive.`);
    }
  }

  return {
    score: clamp100(score),
    label,
    explanation: `Timing/temperature labeled "${label}" at ${clamp100(score)}/100.`,
    supporting,
    contradictory,
  };
}

export function scoreLeverageRisk(
  intent: TradeIntentCreate,
  atr: string | null,
  structuralInvalidation: string | null,
): LeverageScoreResult {
  const supporting: string[] = [];
  const contradictory: string[] = [];
  const entry = resolveEntryReference(intent);
  const leverage = intent.leverage ?? 1;
  const maxEndorse = EngineThresholds.maxLeverage;

  let score = 70;
  let recommendedLeverage: LeverageGuidance = '1x';
  let leverageDominatesThesis = false;

  if (intent.marketType === 'spot') {
    supporting.push('Spot market — no exchange liquidation from leverage.');
    recommendedLeverage = 'avoid_leverage';
    if (leverage > 1) {
      contradictory.push(
        `Leverage ${leverage}x was provided on a spot intent; treat as analytical only.`,
      );
      score -= 10;
    }
    return {
      score: clamp100(score),
      label: 'spot_no_liquidation',
      explanation: 'Spot positioning does not carry exchange liquidation risk.',
      supporting,
      contradictory,
      recommendedLeverage,
      leverageDominatesThesis: false,
    };
  }

  // Estimate liquidation distance if not provided: roughly entry / leverage for isolated.
  let liqPrice = intent.liquidationPrice ?? null;
  if (!liqPrice && entry && leverage > 1) {
    const buffer = decimal.div(entry, String(leverage));
    if (buffer) {
      liqPrice =
        intent.direction === 'long'
          ? decimal.sub(entry, buffer)
          : decimal.add(entry, buffer);
    }
  }

  const invalidation = structuralInvalidation ?? intent.stopPrice;
  const stopDistAtr = entry ? distanceAtr(entry, intent.stopPrice, atr) : null;
  const liqDistAtr = entry && liqPrice ? distanceAtr(entry, liqPrice, atr) : null;
  const invDistAtr = entry ? distanceAtr(entry, invalidation, atr) : null;

  if (leverage > maxEndorse) {
    score -= 25;
    contradictory.push(
      `Requested leverage ${leverage}x exceeds the maximum endorsed ${maxEndorse}x. Analyzed, not endorsed.`,
    );
  } else if (leverage > 3) {
    score -= 10;
    contradictory.push(`Leverage ${leverage}x is elevated; keep size small.`);
  } else {
    supporting.push(`Leverage ${leverage}x is within the analytical endorsement band.`);
  }

  // Critical: liquidation before/near structural invalidation.
  if (entry && liqPrice) {
    const long = intent.direction === 'long';
    const liqBeforeInvalidation = long
      ? decimal.compare(liqPrice, invalidation) >= 0
      : decimal.compare(liqPrice, invalidation) <= 0;

    const nearInvalidation =
      liqDistAtr !== null &&
      invDistAtr !== null &&
      liqDistAtr <= invDistAtr * 1.1;

    if (liqBeforeInvalidation || nearInvalidation) {
      leverageDominatesThesis = true;
      score = Math.min(score, 15);
      contradictory.push('Leverage risk dominates the market thesis.');
      contradictory.push(
        `Liquidation ${liqPrice} is before or near structural invalidation ${invalidation}.`,
      );
    } else {
      supporting.push(
        `Liquidation ${liqPrice} remains beyond structural invalidation ${invalidation}.`,
      );
    }
  }

  // Recommend leverage from stop distance in ATR — never above 5x.
  if (stopDistAtr === null || stopDistAtr < 0.5) {
    recommendedLeverage = 'avoid_leverage';
  } else if (stopDistAtr < 1) {
    recommendedLeverage = '1x';
  } else if (stopDistAtr < 1.5) {
    recommendedLeverage = '2x';
  } else if (stopDistAtr < 2.5) {
    recommendedLeverage = '3x';
  } else {
    recommendedLeverage = '5x';
  }

  if (leverageDominatesThesis) {
    recommendedLeverage = 'avoid_leverage';
  }

  const label = leverageDominatesThesis
    ? 'liquidation_dominates'
    : leverage > maxEndorse
      ? 'excessive_leverage'
      : recommendedLeverage === 'avoid_leverage'
        ? 'avoid_leverage'
        : 'manageable';

  return {
    score: clamp100(score),
    label,
    explanation: leverageDominatesThesis
      ? 'Leverage risk dominates the market thesis.'
      : `Leverage risk score ${clamp100(score)}/100; recommended ${recommendedLeverage}.`,
    supporting,
    contradictory,
    recommendedLeverage,
    leverageDominatesThesis,
  };
}
