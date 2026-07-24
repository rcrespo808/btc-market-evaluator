export type Direction = 'bullish' | 'bearish' | 'neutral';
export type Dimension = {
  key: string;
  score: number;
  label: string;
  direction: Direction;
  explanation: string;
  support: string;
  contradict: string;
};
export type Evidence = {
  signal: string;
  timeframe: string;
  explanation: string;
  contribution: number;
};
export type Scenario = {
  name: 'Bull' | 'Base' | 'Bear';
  trigger: string;
  path: string;
  invalidation: string;
  levels: string;
  probabilityHint?: 'favored' | 'base' | 'counter';
};
export type IfThen = { when: string; then: string };
export type EntryEvaluation = {
  status: 'active' | 'watching' | 'abstain';
  activation: string;
  entryLow: number | null;
  entryHigh: number | null;
  invalidation: number | null;
  targets: number[];
  rewardRisk: number | null;
  riskClass: string;
  distanceToInvalidationPct: number | null;
};
export type ChartLevels = {
  entryLow: number | null;
  entryHigh: number | null;
  invalidation: number | null;
  targets: number[];
};
export type Evaluation = {
  id: string;
  createdAt: string;
  symbol: string;
  spot: number;
  futures: number;
  mark: number;
  basis: number;
  structural: string;
  tactical: string;
  positioning: string;
  flow: string;
  volatility: string;
  tradeability: string;
  confidence: number;
  risk: string;
  dimensions: Dimension[];
  proposal: {
    direction: 'long' | 'short' | 'none';
    status: string;
    setup: string;
    entry: string;
    invalidation: string;
    targets: string[];
    leverage: string;
    reason: string;
    activation: string;
    rewardRisk: number | null;
    riskClass: string;
  };
  entryEvaluation: EntryEvaluation;
  ifThen: IfThen[];
  chartLevels: ChartLevels;
  supports: Evidence[];
  contradicts: Evidence[];
  scenarios: Scenario[];
};

function moneyRange(low: number | null, high: number | null): string {
  if (low == null && high == null) return 'Not applicable';
  if (low != null && high != null && low !== high) {
    return `${low.toLocaleString('en-US', { maximumFractionDigits: 1 })} – ${high.toLocaleString('en-US', { maximumFractionDigits: 1 })}`;
  }
  const value = low ?? high;
  return value == null
    ? 'Not applicable'
    : value.toLocaleString('en-US', { maximumFractionDigits: 1 });
}

export const demoEvaluation: Evaluation = {
  id: 'demo-2026-07-23-0715',
  createdAt: '2026-07-23T07:15:00.000Z',
  symbol: 'BTCUSDT',
  spot: 118432.5,
  futures: 118469.2,
  mark: 118450.1,
  basis: 0.031,
  structural: 'Range / compression',
  tactical: 'Breakout attempt',
  positioning: 'Long crowded',
  flow: 'Balanced',
  volatility: 'Quiet → expanding',
  tradeability: 'No trade',
  confidence: 58,
  risk: 'Elevated',
  dimensions: [
    {
      key: 'Structure',
      score: 18,
      label: 'Balanced range',
      direction: 'neutral',
      explanation: 'Price remains inside the 4h value area; acceptance is unresolved.',
      support: '4h VWAP holds',
      contradict: 'Daily lower-high intact',
    },
    {
      key: 'Flow',
      score: -12,
      label: 'Seller absorption',
      direction: 'bearish',
      explanation: 'Aggressive buying is not producing sustained upside extension.',
      support: 'Ask liquidity replenishes',
      contradict: 'Spot CVD stable',
    },
    {
      key: 'Pressure',
      score: -42,
      label: 'Long crowded',
      direction: 'bearish',
      explanation: 'Open interest rose faster than price through the local high.',
      support: 'Positive funding persists',
      contradict: 'No liquidation cascade',
    },
    {
      key: 'Temperature',
      score: 9,
      label: 'Warming',
      direction: 'neutral',
      explanation: 'Realized range is below average, with volatility beginning to expand.',
      support: 'ATR turns higher',
      contradict: 'Volume remains thin',
    },
  ],
  proposal: {
    direction: 'none',
    status: 'No trade',
    setup: 'Await confirmation',
    entry: 'Not applicable',
    invalidation: 'Not applicable',
    targets: ['No active targets'],
    leverage: 'Avoid leverage',
    reason:
      'The breakout lacks acceptance while long positioning remains crowded. Wait for confirmation with declining funding.',
    activation: 'No activation; wait for defensible structure.',
    rewardRisk: null,
    riskClass: 'elevated',
  },
  entryEvaluation: {
    status: 'abstain',
    activation: 'No activation; wait for defensible structure.',
    entryLow: null,
    entryHigh: null,
    invalidation: null,
    targets: [],
    rewardRisk: null,
    riskClass: 'elevated',
    distanceToInvalidationPct: null,
  },
  ifThen: [
    {
      when: 'Breakout lacks acceptance while positioning is crowded',
      then: 'Remain flat; wait for confirmation with declining funding',
    },
    {
      when: '1h acceptance above local highs with cooler funding',
      then: 'Re-evaluate long candidate against repaired structure',
    },
  ],
  chartLevels: {
    entryLow: null,
    entryHigh: null,
    invalidation: null,
    targets: [],
  },
  supports: [
    {
      signal: '4h VWAP retained',
      timeframe: '4h',
      explanation: 'Value remains supported above the session VWAP.',
      contribution: 0.23,
    },
    {
      signal: 'Spot CVD stable',
      timeframe: '15m',
      explanation: 'Spot selling has not accelerated.',
      contribution: 0.16,
    },
  ],
  contradicts: [
    {
      signal: 'Open interest expansion',
      timeframe: '1h',
      explanation: 'Leverage accumulated without matching price progress.',
      contribution: -0.31,
    },
    {
      signal: 'Daily lower-high',
      timeframe: '1d',
      explanation: 'Higher-timeframe structure is not yet repaired.',
      contribution: -0.22,
    },
  ],
  scenarios: [
    {
      name: 'Bull',
      trigger: '1h acceptance above local highs',
      path: 'Acceptance above value high → retest holds → expansion.',
      invalidation: 'Return below local value mid',
      levels: 'See chart overlays',
      probabilityHint: 'counter',
    },
    {
      name: 'Base',
      trigger: 'Continued trade inside value',
      path: 'Rotation between liquidity shelves; no directional edge.',
      invalidation: '1h close outside local range',
      levels: 'See chart overlays',
      probabilityHint: 'favored',
    },
    {
      name: 'Bear',
      trigger: '1h rejection below local lows',
      path: 'Long unwind through lower range support.',
      invalidation: 'Recovery above local value mid',
      levels: 'See chart overlays',
      probabilityHint: 'base',
    },
  ],
};

type TickerPayload = {
  spot: number | null;
  futures: number | null;
  mark: number | null;
  basisPercent: number | null;
};

async function fetchTicker(base: string): Promise<TickerPayload | null> {
  const response = await fetch(`${base}/api/v1/market/ticker`, { cache: 'no-store' });
  if (!response.ok) return null;
  const json = (await response.json()) as { data: TickerPayload };
  return json.data;
}

function num(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapScenarios(raw: unknown): Scenario[] | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const paths = Array.isArray(record.paths)
    ? record.paths
    : Array.isArray(raw)
      ? raw
      : null;
  if (!paths) return null;
  const mapped = paths
    .map((item): Scenario | null => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const name = String(row.name ?? '');
      if (name !== 'Bull' && name !== 'Base' && name !== 'Bear') return null;
      const hint = row.probabilityHint;
      const probabilityHint =
        hint === 'favored' || hint === 'base' || hint === 'counter' ? hint : undefined;
      return {
        name,
        trigger: String(row.trigger ?? ''),
        path: String(row.path ?? ''),
        invalidation: String(row.invalidation ?? ''),
        levels: String(row.levels ?? ''),
        ...(probabilityHint ? { probabilityHint } : {}),
      };
    })
    .filter((item): item is Scenario => item != null);
  return mapped.length ? mapped : null;
}

function mapIfThen(raw: unknown): IfThen[] | null {
  if (!Array.isArray(raw)) return null;
  const mapped = raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      return { when: String(row.when ?? ''), then: String(row.then ?? '') };
    })
    .filter((item): item is IfThen => Boolean(item?.when && item.then));
  return mapped.length ? mapped : null;
}

export async function loadEvaluation(id?: string): Promise<Evaluation> {
  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  if (!apiUrl || demoMode) {
    return { ...demoEvaluation, id: id ?? demoEvaluation.id };
  }

  const base = apiUrl.replace(/\/$/, '');
  try {
    const ticker = await fetchTicker(base);
    let evaluation: Evaluation;

    if (id) {
      const [proposalRes, evidenceRes, stateRes] = await Promise.all([
        fetch(`${base}/api/v1/proposals/${encodeURIComponent(id)}`, { cache: 'no-store' }),
        fetch(`${base}/api/v1/proposals/${encodeURIComponent(id)}/evidence`, { cache: 'no-store' }),
        fetch(`${base}/api/v1/market-state/current`, { cache: 'no-store' }),
      ]);
      if (!proposalRes.ok) throw new Error('Proposal request failed');
      const proposalJson = (await proposalRes.json()) as { data: Record<string, unknown> };
      const evidenceJson = evidenceRes.ok
        ? ((await evidenceRes.json()) as { data: Array<Record<string, unknown>> })
        : { data: [] };
      const stateJson = stateRes.ok
        ? ((await stateRes.json()) as { data: Record<string, unknown> })
        : { data: {} };
      const stateFromProposal =
        proposalJson.data.evaluation && typeof proposalJson.data.evaluation === 'object'
          ? (proposalJson.data.evaluation as Record<string, unknown>)
          : stateJson.data;
      evaluation = mapApiToEvaluation(
        stateFromProposal,
        proposalJson.data,
        evidenceJson.data,
        id,
      );
    } else {
      const [stateRes, proposalRes] = await Promise.all([
        fetch(`${base}/api/v1/market-state/current`, { cache: 'no-store' }),
        fetch(`${base}/api/v1/proposals/current`, { cache: 'no-store' }),
      ]);
      if (!stateRes.ok || !proposalRes.ok) throw new Error('Current evaluation request failed');
      const stateJson = (await stateRes.json()) as { data: Record<string, unknown> };
      const proposalJson = (await proposalRes.json()) as { data: Record<string, unknown> };
      const proposalId = String(proposalJson.data.id ?? '');
      let evidence: Array<Record<string, unknown>> = [];
      if (proposalId) {
        const evidenceRes = await fetch(
          `${base}/api/v1/proposals/${encodeURIComponent(proposalId)}/evidence`,
          { cache: 'no-store' },
        );
        if (evidenceRes.ok) {
          evidence = ((await evidenceRes.json()) as { data: Array<Record<string, unknown>> }).data;
        }
      }
      evaluation = mapApiToEvaluation(
        stateJson.data,
        proposalJson.data,
        evidence,
        proposalId || 'current',
      );
    }

    if (ticker?.spot != null) evaluation.spot = ticker.spot;
    if (ticker?.futures != null) evaluation.futures = ticker.futures;
    if (ticker?.mark != null) evaluation.mark = ticker.mark;
    if (ticker?.basisPercent != null) evaluation.basis = ticker.basisPercent;
    return evaluation;
  } catch {
    try {
      const ticker = await fetchTicker(base);
      if (ticker?.spot != null) {
        return {
          ...demoEvaluation,
          id: id ?? 'live-prices-only',
          spot: ticker.spot,
          futures: ticker.futures ?? ticker.spot,
          mark: ticker.mark ?? ticker.spot,
          basis: ticker.basisPercent ?? 0,
          proposal: {
            ...demoEvaluation.proposal,
            reason:
              'Live market prices are connected, but the evaluation API request failed. Showing prices only.',
          },
        };
      }
    } catch {
      // fall through
    }
    return demoEvaluation;
  }
}

function mapApiToEvaluation(
  state: Record<string, unknown>,
  proposal: Record<string, unknown>,
  evidence: Array<Record<string, unknown>>,
  id: string,
): Evaluation {
  const liveDimensions =
    state.dimensions && typeof state.dimensions === 'object' && !Array.isArray(state.dimensions)
      ? (state.dimensions as Record<string, Record<string, unknown>>)
      : {};
  const dimensions = (['structure', 'flow', 'pressure', 'temperature'] as const)
    .map((key) => {
      const dimension = liveDimensions[key];
      if (!dimension) return null;
      return {
        key: key.charAt(0).toUpperCase() + key.slice(1),
        score: Number(dimension.score ?? 0),
        label: String(dimension.label ?? key),
        direction: (dimension.direction as Direction) ?? 'neutral',
        explanation: String(dimension.explanation ?? ''),
        support: String(dimension.supportingSignal ?? ''),
        contradict: String(dimension.contradictingSignal ?? ''),
      } satisfies Dimension;
    })
    .filter((dimension): dimension is Dimension => dimension !== null);

  const supports = evidence
    .filter((e) => e.supportsProposal === true)
    .map((e) => ({
      signal: String(e.signal ?? ''),
      timeframe: String(e.timeframe ?? ''),
      explanation: String(e.explanation ?? ''),
      contribution: Number(e.contribution ?? 0),
    }));
  const contradicts = evidence
    .filter((e) => e.supportsProposal === false)
    .map((e) => ({
      signal: String(e.signal ?? ''),
      timeframe: String(e.timeframe ?? ''),
      explanation: String(e.explanation ?? ''),
      contribution: Number(e.contribution ?? 0),
    }));

  const scenariosPayload = state.scenarios;
  const scenarios = mapScenarios(scenariosPayload) ?? demoEvaluation.scenarios;
  const scenarioRecord =
    scenariosPayload && typeof scenariosPayload === 'object' && !Array.isArray(scenariosPayload)
      ? (scenariosPayload as Record<string, unknown>)
      : {};
  const entryFromScenario =
    scenarioRecord.entryEvaluation && typeof scenarioRecord.entryEvaluation === 'object'
      ? (scenarioRecord.entryEvaluation as Record<string, unknown>)
      : {};

  const entryLow = num(proposal.entryMin ?? entryFromScenario.entryLow);
  const entryHigh = num(proposal.entryMax ?? entryFromScenario.entryHigh);
  const invalidation = num(proposal.invalidationPrice ?? entryFromScenario.invalidation);
  const targets = [proposal.target1, proposal.target2, proposal.target3]
    .map(num)
    .filter((value): value is number => value != null);
  const rewardRisk = num(proposal.expectedRewardRisk ?? entryFromScenario.rewardRisk);
  const riskClass = String(
    proposal.riskClassification ?? entryFromScenario.riskClass ?? state.riskClassification ?? 'elevated',
  );
  const activation = String(
    proposal.activationCondition ??
      entryFromScenario.activation ??
      'No activation; wait for defensible structure.',
  );
  const direction = (proposal.direction as Evaluation['proposal']['direction']) ?? 'none';
  const status = String(proposal.status ?? 'no_trade').replaceAll('_', ' ');
  const entryStatus =
    (entryFromScenario.status as EntryEvaluation['status'] | undefined) ??
    (direction === 'none'
      ? 'abstain'
      : status.toLowerCase().includes('conditional')
        ? 'watching'
        : 'active');

  const ifThen =
    mapIfThen(scenarioRecord.ifThen) ??
    (direction === 'none'
      ? [
          {
            when: String(proposal.abstentionReason ?? 'Filters reject the current setup'),
            then: 'Remain flat until structure and risk conditions normalize',
          },
          {
            when: 'A recognized setup appears with defensible invalidation',
            then: String(
              proposal.alternativeScenario ?? 'Re-evaluate long/short candidate against live levels',
            ),
          },
        ]
      : [
          {
            when: activation,
            then: `${direction.toUpperCase()} becomes actionable in ${moneyRange(entryLow, entryHigh)}`,
          },
          {
            when: `Price violates invalidation ${invalidation?.toLocaleString('en-US') ?? 'n/a'}`,
            then: 'Thesis fails — stand down',
          },
        ]);

  return {
    ...demoEvaluation,
    id,
    createdAt: String(proposal.createdAt ?? state.evaluatedAt ?? demoEvaluation.createdAt),
    structural: String(state.structuralRegime ?? demoEvaluation.structural).replaceAll('_', ' '),
    tactical: String(state.tacticalCondition ?? demoEvaluation.tactical).replaceAll('_', ' '),
    positioning: String(state.positioningState ?? demoEvaluation.positioning).replaceAll('_', ' '),
    flow: String(state.flowState ?? demoEvaluation.flow).replaceAll('_', ' '),
    volatility: String(state.volatilityState ?? demoEvaluation.volatility).replaceAll('_', ' '),
    tradeability: String(state.tradeability ?? demoEvaluation.tradeability).replaceAll('_', ' '),
    confidence: Number(state.confidenceScore ?? proposal.confidenceScore ?? demoEvaluation.confidence),
    risk: riskClass.replaceAll('_', ' '),
    dimensions: dimensions.length ? dimensions : demoEvaluation.dimensions,
    proposal: {
      direction,
      status,
      setup: String(proposal.setupType ?? 'no_trade').replaceAll('_', ' '),
      entry: moneyRange(entryLow, entryHigh),
      invalidation:
        invalidation == null
          ? 'Not applicable'
          : invalidation.toLocaleString('en-US', { maximumFractionDigits: 1 }),
      targets: targets.length
        ? targets.map((t) => t.toLocaleString('en-US', { maximumFractionDigits: 1 }))
        : ['No active targets'],
      leverage: String(proposal.maximumSuggestedLeverage ?? 'Avoid leverage').replaceAll('_', ' '),
      reason: String(
        proposal.abstentionReason ??
          proposal.alternativeScenario ??
          demoEvaluation.proposal.reason,
      ),
      activation,
      rewardRisk,
      riskClass,
    },
    entryEvaluation: {
      status: entryStatus,
      activation,
      entryLow,
      entryHigh,
      invalidation,
      targets,
      rewardRisk,
      riskClass,
      distanceToInvalidationPct: num(entryFromScenario.distanceToInvalidationPct),
    },
    ifThen,
    chartLevels: {
      entryLow,
      entryHigh,
      invalidation,
      targets,
    },
    supports: supports.length ? supports : demoEvaluation.supports,
    contradicts: contradicts.length ? contradicts : demoEvaluation.contradicts,
    scenarios,
  };
}
