import type {
  ConfidenceBand,
  DataQualityState,
  DimensionScore,
  EvidenceItem,
  FlowDivergenceInterpretation,
  FlowState,
  LeverageGuidance,
  Outcome,
  PressureState,
  ProposalDirection,
  RiskClassification,
  SetupType,
  StructuralRegime,
  TacticalCondition,
  TemperatureState,
  Tradeability,
} from '@bme/shared-types';
import { z } from 'zod';

/** Decimal values are strings at the public boundary to avoid binary float price drift. */
export const DecimalStringSchema = z.string().regex(/^-?\d+(?:\.\d+)?$/);
export type DecimalString = z.infer<typeof DecimalStringSchema>;

export const CandleSchema = z.object({
  openTime: z.number().int().nonnegative(),
  closeTime: z.number().int().nonnegative(),
  open: DecimalStringSchema,
  high: DecimalStringSchema,
  low: DecimalStringSchema,
  close: DecimalStringSchema,
  volume: DecimalStringSchema.default('0'),
});
export type Candle = z.infer<typeof CandleSchema>;

export interface Trade {
  price: DecimalString;
  quantity: DecimalString;
  /** Binance's `m`: true when the buyer was the maker, therefore sell-initiated. */
  buyerMaker: boolean;
  timestamp?: number;
}

export interface OpenInterestPoint {
  timestamp: number;
  value: DecimalString;
}

export interface MarketInputs {
  candles: Candle[];
  trades?: Trade[];
  /** Optional per-market trade slices for spot/futures flow separation (falls back to `trades`). */
  spotTrades?: Trade[];
  futuresTrades?: Trade[];
  fundingRates?: DecimalString[];
  spotPrice?: DecimalString;
  futuresPrice?: DecimalString;
  openInterest?: OpenInterestPoint[];
  /** Cumulative volume delta computed upstream by the collector's flow aggregator. */
  spotCvd?: number;
  futuresCvd?: number;
  flowDivergence?: FlowDivergenceInterpretation;
  now?: number;
}

export interface Swing {
  index: number;
  time: number;
  price: DecimalString;
  type: 'high' | 'low';
}

export interface FeatureSet {
  version: string;
  atr: DecimalString | null;
  realizedVolatility: number | null;
  rsi: number | null;
  ema: DecimalString | null;
  vwap: DecimalString | null;
  swings: Swing[];
  structure: 'HH_HL' | 'LH_LL' | 'mixed' | 'insufficient_data';
  aggression: {
    buyVolume: DecimalString;
    sellVolume: DecimalString;
    delta: DecimalString;
    imbalance: number;
  };
  fundingPercentile: number | null;
  basisBps: number | null;
  oiChangePercent: number | null;
  dataQuality: DataQualityResult;
  /** Pass-through spot/futures flow context supplied by the collector, if available. */
  flow?: {
    spotCvd: number | null;
    futuresCvd: number | null;
    divergence: FlowDivergenceInterpretation | null;
  };
}

export interface DataQualityInputs {
  candleCount: number;
  expectedCandleCount?: number;
  missingCandles?: number;
  staleMs?: number;
  invalidRecords?: number;
  requiredStreamsPresent?: boolean;
}

export interface DataQualityResult {
  score: number;
  state: DataQualityState;
  reasons: string[];
}

export interface MarketState {
  structure: DimensionScore;
  flow: DimensionScore;
  pressure: DimensionScore;
  temperature: DimensionScore & { state: TemperatureState; riskMultiplier: number };
  structuralRegime: StructuralRegime;
  tacticalCondition: TacticalCondition;
  positioningState: PressureState;
  flowState: FlowState;
  volatilityState: TemperatureState;
  liquidityState: 'deep' | 'normal' | 'thin' | 'unknown';
  tradeability: Tradeability;
}

export interface PositionProposal {
  version: string;
  createdAt: number;
  expiresAt: number;
  direction: ProposalDirection;
  setup: SetupType;
  activation: string;
  entryZone: { low: DecimalString; high: DecimalString } | null;
  invalidation: DecimalString | null;
  targets: DecimalString[];
  rewardRisk: number | null;
  leverage: LeverageGuidance;
  riskClass: RiskClassification;
  confidence: { score: number; band: ConfidenceBand; disclaimer: string };
  evidence: EvidenceItem[];
  contradictingEvidence: EvidenceItem[];
  alternativeScenario: string;
  abstentionReason: string | null;
}

export interface ProposalOutcome {
  outcome: Outcome;
  evaluatedAt: number;
  activatedAt?: number;
  resolvedAt?: number;
  mfe: DecimalString;
  mae: DecimalString;
  notes: string[];
}

export interface OutcomeRecord {
  proposal: PositionProposal;
  outcome: ProposalOutcome;
  history: ProposalOutcome[];
}
