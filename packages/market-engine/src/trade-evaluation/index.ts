export {
  validateTradeIntent,
  resolveEntryReference,
  type TradeIntentCreate,
  type ValidationResult,
} from './validation.js';

export {
  scoreStructuralAlignment,
  scoreEntryQuality,
  scoreStopQuality,
  scoreTargets,
  aggregateTargetScore,
  scoreFlowConfirmation,
  scorePositioning,
  scoreTiming,
  scoreLeverageRisk,
  type DimensionScoreResult,
  type LeverageScoreResult,
} from './dimensions.js';

export {
  evaluateTrade,
  DIMENSION_WEIGHTS,
  type EvaluateTradeInput,
  type EvaluateTradeOutput,
  type TradeEvaluationResult,
  type TradeEvaluationFailure,
  type EvidenceLedger,
  type TradeEvidenceItem,
  type EvidenceGroup,
} from './evaluate-trade.js';

export {
  nextLifecycleState,
  shouldReevaluate,
  type LifecycleContext,
  type LifecycleTransition,
  type ReevaluateEvent,
  type LastEvaluationRef,
  type ReevaluateThresholds,
} from './lifecycle.js';
