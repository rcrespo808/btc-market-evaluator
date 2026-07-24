import { decimal } from './decimal.js';
import type { FeatureSet, MarketState, PositionProposal } from './types.js';

export type ScenarioName = 'Bull' | 'Base' | 'Bear';

export interface ScenarioPath {
  name: ScenarioName;
  trigger: string;
  path: string;
  invalidation: string;
  levels: string;
  probabilityHint: 'favored' | 'base' | 'counter';
}

export interface DecisionFramework {
  ifThen: Array<{ when: string; then: string }>;
  entryEvaluation: {
    status: 'active' | 'watching' | 'abstain';
    activation: string;
    entryLow: string | null;
    entryHigh: string | null;
    invalidation: string | null;
    targets: string[];
    rewardRisk: number | null;
    riskClass: string;
    distanceToInvalidationPct: number | null;
  };
  scenarios: ScenarioPath[];
}

function formatLevel(value: string | null | undefined): string {
  if (value == null) return 'n/a';
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: 1 }) : value;
}

function recentRange(features: FeatureSet): { high: string | null; low: string | null; mid: string | null } {
  const highs = features.swings.filter((s) => s.type === 'high').slice(-3).map((s) => s.price);
  const lows = features.swings.filter((s) => s.type === 'low').slice(-3).map((s) => s.price);
  const high = highs.length ? decimal.max(highs) ?? null : null;
  const low = lows.length ? decimal.min(lows) ?? null : null;
  const mid =
    high && low
      ? decimal.div(decimal.add(high, low), '2')
      : features.ema ?? features.vwap ?? null;
  return { high, low, mid };
}

function favoredBias(state: MarketState, proposal: PositionProposal): ScenarioName {
  if (proposal.direction === 'long') return 'Bull';
  if (proposal.direction === 'short') return 'Bear';
  if (state.structuralRegime === 'bull_trend') return 'Bull';
  if (state.structuralRegime === 'bear_trend') return 'Bear';
  return 'Base';
}

export function buildScenarioPaths(
  features: FeatureSet,
  state: MarketState,
  proposal: PositionProposal,
): ScenarioPath[] {
  const range = recentRange(features);
  const high = formatLevel(range.high);
  const low = formatLevel(range.low);
  const mid = formatLevel(range.mid);
  const invalidation = formatLevel(proposal.invalidation);
  const entry =
    proposal.entryZone != null
      ? `${formatLevel(proposal.entryZone.low)} - ${formatLevel(proposal.entryZone.high)}`
      : mid;
  const t1 = formatLevel(proposal.targets[0]);
  const t2 = formatLevel(proposal.targets[1] ?? proposal.targets[0]);
  const favored = favoredBias(state, proposal);

  const bull: ScenarioPath = {
    name: 'Bull',
    trigger:
      proposal.direction === 'long'
        ? proposal.activation
        : `Acceptance above ${high} with structure remaining HH/HL.`,
    path:
      proposal.direction === 'long'
        ? `Hold entry zone ${entry} -> defend invalidation ${invalidation} -> expand toward ${t1}/${t2}.`
        : `Break and hold above ${high} -> reclaim ${mid} as support -> trend continuation higher.`,
    invalidation:
      proposal.direction === 'long'
        ? `Close back below ${invalidation}.`
        : `Failure to hold above ${mid} after the breakout attempt.`,
    levels: `Support ${low} | Mid ${mid} | Resistance ${high}${proposal.targets.length ? ` | Targets ${proposal.targets.map(formatLevel).join(' / ')}` : ''}`,
    probabilityHint: favored === 'Bull' ? 'favored' : favored === 'Base' ? 'base' : 'counter',
  };

  const base: ScenarioPath = {
    name: 'Base',
    trigger: `Continued trade between ${low} and ${high} without acceptance.`,
    path: `Rotate around ${mid}; ${state.tacticalCondition.replaceAll('_', ' ')}; no durable directional edge until acceptance.`,
    invalidation: `1h close outside ${low}-${high} with follow-through.`,
    levels: `Range ${low} - ${high} | Pivot ${mid}`,
    probabilityHint: favored === 'Base' ? 'favored' : 'base',
  };

  const bear: ScenarioPath = {
    name: 'Bear',
    trigger:
      proposal.direction === 'short'
        ? proposal.activation
        : `Rejection below ${low} with structure remaining LH/LL.`,
    path:
      proposal.direction === 'short'
        ? `Hold entry zone ${entry} -> defend invalidation ${invalidation} -> expand toward ${t1}/${t2}.`
        : `Lose ${low} -> fail reclaim of ${mid} -> downside continuation.`,
    invalidation:
      proposal.direction === 'short'
        ? `Close back above ${invalidation}.`
        : `Recovery and acceptance back above ${mid}.`,
    levels: `Resistance ${high} | Mid ${mid} | Support ${low}${proposal.targets.length ? ` | Targets ${proposal.targets.map(formatLevel).join(' / ')}` : ''}`,
    probabilityHint: favored === 'Bear' ? 'favored' : favored === 'Base' ? 'base' : 'counter',
  };

  return [bull, base, bear];
}

export function buildDecisionFramework(
  features: FeatureSet,
  state: MarketState,
  proposal: PositionProposal,
  spotPrice?: string | null,
): DecisionFramework {
  const scenarios = buildScenarioPaths(features, state, proposal);
  const entryLow = proposal.entryZone?.low ?? null;
  const entryHigh = proposal.entryZone?.high ?? null;
  let distanceToInvalidationPct: number | null = null;
  if (proposal.invalidation && spotPrice) {
    const ratio = decimal.div(decimal.sub(spotPrice, proposal.invalidation), spotPrice);
    if (ratio != null) {
      distanceToInvalidationPct = Number((Math.abs(decimal.toNumber(ratio)) * 100).toFixed(3));
    }
  }

  const status: DecisionFramework['entryEvaluation']['status'] =
    proposal.direction === 'none'
      ? 'abstain'
      : state.tradeability.startsWith('conditional')
        ? 'watching'
        : 'active';

  const ifThen: DecisionFramework['ifThen'] = [];
  if (proposal.direction === 'none') {
    ifThen.push({
      when: proposal.abstentionReason ?? 'Risk or structure filters reject the setup',
      then: 'Remain flat; wait for a recognized setup with defensible invalidation',
    });
    ifThen.push({
      when: 'Temperature cools and structure clarifies',
      then: proposal.alternativeScenario,
    });
  } else {
    ifThen.push({
      when: proposal.activation,
      then: `${proposal.direction.toUpperCase()} candidate becomes actionable in ${formatLevel(entryLow)}-${formatLevel(entryHigh)}`,
    });
    ifThen.push({
      when: `Price violates invalidation ${formatLevel(proposal.invalidation)}`,
      then: 'Thesis fails - stand down / reverse scenario takes priority',
    });
    if (proposal.targets[0]) {
      ifThen.push({
        when: `Price reaches target 1 ${formatLevel(proposal.targets[0])}`,
        then: 'Partial thesis confirmed; trail risk and reassess remaining targets',
      });
    }
  }

  for (const scenario of scenarios.filter((s) => s.probabilityHint === 'favored')) {
    ifThen.push({
      when: scenario.trigger,
      then: scenario.path,
    });
  }

  return {
    ifThen,
    entryEvaluation: {
      status,
      activation: proposal.activation,
      entryLow,
      entryHigh,
      invalidation: proposal.invalidation,
      targets: proposal.targets,
      rewardRisk: proposal.rewardRisk,
      riskClass: proposal.riskClass,
      distanceToInvalidationPct,
    },
    scenarios,
  };
}
