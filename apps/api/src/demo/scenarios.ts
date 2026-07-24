import { randomUUID } from 'node:crypto';
import type {
  CollectorHealthSnapshot,
  DataQualitySnapshot,
  MarketStateEvaluationSnapshot,
  RealtimeMessage,
  TickerSnapshot,
  TradeEvaluation,
  TradeNotification,
} from '@bme/shared-types';
import {
  DEMO_TRADE_INTENT_ID,
  DEMO_USER_ID,
  demoDataQuality,
  demoMarketStateSnapshot,
  demoTicker,
  demoTradeEvaluation,
  demoTradeNotification,
} from './fixtures.js';

/** Deterministic demo clock base (ISO). Delays are relative offsets for playback. */
export const DEMO_SCENARIO_CLOCK = '2025-01-01T12:00:00.000Z';

export type ScenarioMessageTemplate = Omit<RealtimeMessage, 'id' | 'timestamp'> & {
  id?: string;
  timestamp?: string;
};

export type DemoScenarioStep = {
  /** Milliseconds to wait after the previous step before emitting (0 = immediate). */
  delayMs: number;
  /** When set, only authenticated WS clients with this user id receive the message. */
  userId?: string | null;
  message: ScenarioMessageTemplate;
};

export type DemoScenario = {
  id: string;
  title: string;
  description: string;
  tags: string[];
  steps: DemoScenarioStep[];
};

function msgId(scenarioId: string, step: number): string {
  return `demo-${scenarioId}-step-${step}`;
}

function at(offsetMs: number): string {
  return new Date(Date.parse(DEMO_SCENARIO_CLOCK) + offsetMs).toISOString();
}

function ticker(partial: Partial<TickerSnapshot> = {}): TickerSnapshot {
  return { ...demoTicker(), ...partial, updatedAt: partial.updatedAt ?? demoTicker().updatedAt };
}

function marketState(
  partial: Partial<MarketStateEvaluationSnapshot> = {},
): MarketStateEvaluationSnapshot {
  return { ...demoMarketStateSnapshot(), ...partial };
}

function tradeEval(partial: Partial<TradeEvaluation> = {}): TradeEvaluation {
  return { ...demoTradeEvaluation(), ...partial };
}

function alert(partial: Partial<TradeNotification> = {}): TradeNotification {
  return { ...demoTradeNotification(), ...partial };
}

function dataQuality(partial: Partial<DataQualitySnapshot> = {}): DataQualitySnapshot {
  return { ...demoDataQuality(), ...partial };
}

function collectorHealth(partial: Partial<CollectorHealthSnapshot> = {}): CollectorHealthSnapshot {
  return {
    connector: 'binance',
    stream: 'spot-trades',
    status: 'healthy',
    lastEventAt: DEMO_SCENARIO_CLOCK,
    updatedAt: DEMO_SCENARIO_CLOCK,
    ...partial,
  };
}

const spotLedBullishReclaim: DemoScenario = {
  id: 'spot-led-bullish-reclaim',
  title: 'Spot-led bullish reclaim',
  description:
    'Spot aggression leads a reclaim of a swept low while futures lag, then both confirm.',
  tags: ['flow', 'spot_led', 'structure'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '94850', futuresPrice: '94880', basisBps: 3.2 }),
      },
    },
    {
      delayMs: 800,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-spot-led-1',
          tacticalCondition: 'liquidity_sweep',
          flowState: 'flow_divergence',
          flowDivergence: 'spot_led',
          tradeability: 'conditional_long',
          summary: 'Spot buyers reclaim the sweep while futures CVD is flat — spot-led.',
        }),
      },
    },
    {
      delayMs: 1200,
      message: {
        type: 'market_state.changed',
        payload: {
          evaluatedAt: at(2_000),
          previous: { flowDivergence: 'spot_led', tradeability: 'conditional_long' },
          current: { flowDivergence: 'confirmed', tradeability: 'favorable_long' },
          changedFields: ['flowDivergence', 'tradeability'],
          summary: 'Futures aggression joins spot — divergence resolves to confirmed bullish flow.',
        },
      },
    },
    {
      delayMs: 800,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-spot-led-2',
          tacticalCondition: 'trend_continuation',
          flowState: 'buyers_in_control',
          flowDivergence: 'confirmed',
          tradeability: 'favorable_long',
          confidenceScore: 72,
          confidenceBand: 'high',
          summary: 'Spot-led reclaim confirmed by futures; structure holds higher low.',
        }),
      },
    },
  ],
};

const futuresLedFalseBreakout: DemoScenario = {
  id: 'futures-led-false-breakout',
  title: 'Futures-led false breakout',
  description:
    'Futures push price through resistance without spot confirmation, then reverse.',
  tags: ['flow', 'futures_led', 'failed_breakout'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '96200', futuresPrice: '96380', basisBps: 18.7 }),
      },
    },
    {
      delayMs: 700,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-fut-led-1',
          structuralRegime: 'range',
          tacticalCondition: 'breakout_attempt',
          flowState: 'flow_divergence',
          flowDivergence: 'futures_led',
          tradeability: 'no_trade',
          summary: 'Futures-led spike above range high; spot aggression absent.',
        }),
      },
    },
    {
      delayMs: 1400,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '95840', futuresPrice: '95810', basisBps: -3.1 }),
      },
    },
    {
      delayMs: 600,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-fut-led-2',
          structuralRegime: 'range',
          tacticalCondition: 'failed_breakout',
          flowState: 'sellers_in_control',
          flowDivergence: 'divergent',
          tradeability: 'conditional_short',
          summary: 'False breakout: futures exhaust, price reclaims range, spot stays soft.',
        }),
      },
    },
  ],
};

const longLiquidationCascade: DemoScenario = {
  id: 'long-liquidation-cascade',
  title: 'Long liquidation cascade',
  description: 'Accelerating long liquidations with OI drop and extreme temperature.',
  tags: ['liquidations', 'long_liquidation', 'risk'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'ticker.updated',
        payload: ticker({
          spotPrice: '94120',
          futuresPrice: '94050',
          markPrice: '94080',
          openInterest: '118500',
        }),
      },
    },
    {
      delayMs: 500,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-long-liq-1',
          structuralRegime: 'dislocation',
          tacticalCondition: 'liquidation_cascade',
          positioningState: 'deleveraging',
          flowDivergence: 'long_liquidation',
          volatilityState: 'extreme',
          tradeability: 'unstable',
          summary: 'Long liquidation cascade underway; avoid new risk.',
        }),
      },
    },
    {
      delayMs: 900,
      message: {
        type: 'ticker.updated',
        payload: ticker({
          spotPrice: '93200',
          futuresPrice: '93080',
          markPrice: '93120',
          openInterest: '112200',
        }),
      },
    },
    {
      delayMs: 700,
      message: {
        type: 'data_quality.updated',
        payload: dataQuality({
          score: 78,
          state: 'good',
          reasons: ['elevated_book_churn'],
        }),
      },
    },
  ],
};

const shortLiquidationSqueeze: DemoScenario = {
  id: 'short-liquidation-squeeze',
  title: 'Short liquidation squeeze',
  description: 'Short covering / short liquidations lift price with rising futures aggression.',
  tags: ['liquidations', 'short_covering'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '95500', futuresPrice: '95640', openInterest: '121000' }),
      },
    },
    {
      delayMs: 600,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-short-sq-1',
          tacticalCondition: 'volatility_expansion',
          positioningState: 'short_crowded',
          flowState: 'buyers_in_control',
          flowDivergence: 'short_covering',
          tradeability: 'conditional_long',
          summary: 'Short liquidation squeeze: futures lift with OI reduction on the short side.',
        }),
      },
    },
    {
      delayMs: 1100,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '96850', futuresPrice: '97020', openInterest: '116800' }),
      },
    },
  ],
};

const tradeEntryApproached: DemoScenario = {
  id: 'trade-entry-approached',
  title: 'Trade entry approached',
  description: 'Price nears a watched entry zone; lifecycle stays watching.',
  tags: ['trade', 'lifecycle'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '95280', futuresPrice: '95310' }),
      },
    },
    {
      delayMs: 500,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_evaluation.updated',
        payload: tradeEval({
          id: 'demo-te-approach',
          verdict: 'conditional',
          overallScore: 58,
          activationState: 'watching',
          lifecycleState: 'watching',
          recommendedAction: 'wait_for_confirmation',
          summary: 'Price approaching entry zone; wait for confirmation before committing.',
        }),
      },
    },
    {
      delayMs: 400,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-approach',
          type: 'trade_entry_approaching',
          severity: 'info',
          title: 'Entry approaching',
          message: 'BTCUSDT is within 0.3% of your planned entry zone.',
          previousState: 'watching',
          currentState: 'watching',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:trade_entry_approaching:watching`,
        }),
      },
    },
  ],
};

const tradeActivationConfirmed: DemoScenario = {
  id: 'trade-activation-confirmed',
  title: 'Trade activation confirmed',
  description: 'Entry zone touched with confirming flow; lifecycle → activation_met.',
  tags: ['trade', 'lifecycle'],
  steps: [
    {
      delayMs: 0,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_evaluation.updated',
        payload: tradeEval({
          id: 'demo-te-activate',
          verdict: 'acceptable',
          overallScore: 68,
          activationState: 'active',
          lifecycleState: 'activation_met',
          recommendedAction: 'manage_active_position',
          summary: 'Activation confirmed: entry zone accepted with spot+futures buy aggression.',
        }),
      },
    },
    {
      delayMs: 400,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-activate',
          type: 'trade_activation_confirmed',
          severity: 'info',
          title: 'Activation confirmed',
          message: 'Your trade activation conditions are met.',
          previousState: 'watching',
          currentState: 'activation_met',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:trade_activation_confirmed:activation_met`,
        }),
      },
    },
  ],
};

const tradeStrengthened: DemoScenario = {
  id: 'trade-strengthened',
  title: 'Trade strengthened',
  description: 'Overall trade-strength score rises on confirming flow (not a win probability).',
  tags: ['trade', 'lifecycle', 'score'],
  steps: [
    {
      delayMs: 0,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_evaluation.updated',
        payload: tradeEval({
          id: 'demo-te-strong',
          verdict: 'strong',
          overallScore: 78,
          flowScore: 82,
          lifecycleState: 'strengthening',
          recommendedAction: 'manage_active_position',
          summary:
            'Trade strengthened: flow and structure scores improved. Score is evidence coherence, not P(profit).',
        }),
      },
    },
    {
      delayMs: 350,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-strong',
          type: 'trade_strengthened',
          severity: 'info',
          title: 'Trade strengthened',
          message: 'Supporting evidence improved; overall score +10 vs prior evaluation.',
          previousState: 'stable',
          currentState: 'strengthening',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:trade_strengthened:strengthening`,
        }),
      },
    },
  ],
};

const tradeWeakened: DemoScenario = {
  id: 'trade-weakened',
  title: 'Trade weakened',
  description: 'Contradictory flow and positioning lower the trade-strength score.',
  tags: ['trade', 'lifecycle', 'score'],
  steps: [
    {
      delayMs: 0,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_evaluation.updated',
        payload: tradeEval({
          id: 'demo-te-weak',
          verdict: 'weak',
          overallScore: 42,
          flowScore: 28,
          positioningScore: 35,
          lifecycleState: 'weakening',
          recommendedAction: 'adjust_stop',
          summary: 'Trade weakened: futures-led opposing flow and crowded positioning.',
        }),
      },
    },
    {
      delayMs: 350,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-weak',
          type: 'trade_weakened',
          severity: 'warning',
          title: 'Trade weakened',
          message: 'Contradictory evidence increased; review stop and size.',
          previousState: 'stable',
          currentState: 'weakening',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:trade_weakened:weakening`,
        }),
      },
    },
  ],
};

const tradeInvalidated: DemoScenario = {
  id: 'trade-invalidated',
  title: 'Trade invalidated',
  description: 'Structural invalidation breached; lifecycle → invalidated.',
  tags: ['trade', 'lifecycle'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'ticker.updated',
        payload: ticker({ spotPrice: '93880', futuresPrice: '93840' }),
      },
    },
    {
      delayMs: 400,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_evaluation.updated',
        payload: tradeEval({
          id: 'demo-te-invalid',
          verdict: 'invalid',
          overallScore: 12,
          activationState: 'invalid',
          lifecycleState: 'invalidated',
          recommendedAction: 'avoid',
          summary: 'Thesis invalidated: price closed beyond structural invalidation.',
        }),
      },
    },
    {
      delayMs: 300,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-invalid',
          type: 'trade_invalidated',
          severity: 'critical',
          title: 'Trade invalidated',
          message: 'Structural invalidation was breached. Analytical thesis is closed.',
          previousState: 'at_risk',
          currentState: 'invalidated',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:trade_invalidated:invalidated`,
        }),
      },
    },
  ],
};

const excessiveLeverage: DemoScenario = {
  id: 'excessive-leverage',
  title: 'Excessive leverage',
  description:
    'Liquidation sits inside the invalidation distance — leverage flagged before thesis fails.',
  tags: ['trade', 'leverage', 'risk'],
  steps: [
    {
      delayMs: 0,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_evaluation.updated',
        payload: tradeEval({
          id: 'demo-te-lev',
          verdict: 'weak',
          overallScore: 38,
          riskScore: 15,
          liquidationDistanceAtr: 0.4,
          invalidationDistanceAtr: 1.8,
          recommendedAction: 'reduce_leverage',
          lifecycleState: 'at_risk',
          summary:
            'Excessive leverage: estimated liquidation is closer than structural invalidation.',
        }),
      },
    },
    {
      delayMs: 350,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-lev',
          type: 'leverage_warning',
          severity: 'critical',
          title: 'Excessive leverage',
          message:
            'Liquidation may hit before thesis invalidation. Reduce leverage or widen collateral.',
          previousState: 'entered',
          currentState: 'at_risk',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:leverage_warning:at_risk`,
        }),
      },
    },
  ],
};

const poorDataQuality: DemoScenario = {
  id: 'poor-data-quality',
  title: 'Poor data quality',
  description: 'Stale streams degrade data quality; actionable conclusions are blocked.',
  tags: ['data_quality', 'stale'],
  steps: [
    {
      delayMs: 0,
      message: {
        type: 'collector_health.updated',
        payload: collectorHealth({
          stream: 'futures-trades',
          status: 'stale',
          lastEventAt: at(-120_000),
          errorMessage: 'No futures trade events for >60s',
        }),
      },
    },
    {
      delayMs: 400,
      message: {
        type: 'data_quality.updated',
        payload: dataQuality({
          score: 28,
          state: 'unusable',
          reasons: ['stale_futures_trades', 'stale_order_book'],
          updatedAt: at(400),
        }),
      },
    },
    {
      delayMs: 500,
      message: {
        type: 'market_state.updated',
        payload: marketState({
          id: 'demo-ms-dq-1',
          structuralRegime: 'insufficient_data',
          tacticalCondition: 'indeterminate',
          tradeability: 'insufficient_data',
          confidenceScore: 10,
          confidenceBand: 'very_low',
          dataQualityScore: 28,
          summary: 'Poor data quality: abstaining from actionable market conclusions.',
        }),
      },
    },
    {
      delayMs: 300,
      userId: DEMO_USER_ID,
      message: {
        type: 'trade_alert.created',
        payload: alert({
          id: 'demo-alert-dq',
          type: 'data_quality_warning',
          severity: 'warning',
          title: 'Data quality poor',
          message: 'Stale futures stream — trade alerts suppressed until quality recovers.',
          deduplicationKey: `${DEMO_TRADE_INTENT_ID}:data_quality_warning:unusable`,
        }),
      },
    },
  ],
};

/** All deterministic event-driven demo scenarios (in-memory only; never persisted). */
export const DEMO_SCENARIOS: readonly DemoScenario[] = [
  spotLedBullishReclaim,
  futuresLedFalseBreakout,
  longLiquidationCascade,
  shortLiquidationSqueeze,
  tradeEntryApproached,
  tradeActivationConfirmed,
  tradeStrengthened,
  tradeWeakened,
  tradeInvalidated,
  excessiveLeverage,
  poorDataQuality,
];

export function listDemoScenarios(): Array<
  Pick<DemoScenario, 'id' | 'title' | 'description' | 'tags'> & { stepCount: number }
> {
  return DEMO_SCENARIOS.map(({ id, title, description, tags, steps }) => ({
    id,
    title,
    description,
    tags,
    stepCount: steps.length,
  }));
}

export function getDemoScenario(id: string): DemoScenario | undefined {
  return DEMO_SCENARIOS.find((scenario) => scenario.id === id);
}

/** Materialize a step into a RealtimeMessage with stable demo ids when provided. */
export function materializeScenarioMessage(
  scenarioId: string,
  stepIndex: number,
  template: ScenarioMessageTemplate,
): RealtimeMessage {
  return {
    ...template,
    id: template.id ?? msgId(scenarioId, stepIndex),
    timestamp: template.timestamp ?? new Date().toISOString(),
  } as RealtimeMessage;
}

/** Fresh random ids (for live playback so clients do not dedupe incorrectly). */
export function materializePlaybackMessage(template: ScenarioMessageTemplate): RealtimeMessage {
  return {
    ...template,
    id: randomUUID(),
    timestamp: new Date().toISOString(),
  } as RealtimeMessage;
}
