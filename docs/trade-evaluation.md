# Trade Evaluation

Users submit **trade intents** (idea / planned / entered). The engine scores them against the live market snapshot.

## Dimensions

Weighted into `overallScore` (0–100):

| Dimension | Weight (v0.2) | Focus |
|-----------|---------------|-------|
| Structural | 0.20 | Alignment with regime / swings |
| Entry | 0.15 | Zone quality vs chasing |
| Stop | 0.15 | Invalidation distance vs noise |
| Target | 0.10 | R:R and structural targets |
| Flow | 0.15 | Spot/futures confirmation |
| Positioning | 0.10 | Crowding / funding / OI |
| Timing | 0.05 | Activation prematurity / lateness |
| Risk | 0.10 | Leverage, liquidation, temperature |

Verdicts: `strong` · `acceptable` · `conditional` · `weak` · `invalid` · `insufficient_data`.

## Trade-strength score is NOT a probability

`overallScore` measures **how coherent the supporting evidence is right now** relative to the submitted plan.

It is **not**:

- A probability of profit
- A calibrated win-rate
- Financial advice
- An order to increase size

A rising score (“strengthened”) means confirming evidence improved; a falling score (“weakened”) means contradictions increased. Either can reverse quickly when flow or structure changes.

## Lifecycle

`draft` → `watching` → `activation_met` → `entered` → `strengthening` / `stable` / `weakening` / `at_risk` → `partially_realized` / `invalidated` / `closed` / `expired`

Notifications map to meaningful transitions (entry approaching, activation confirmed, strengthened, weakened, invalidated, leverage/liquidation risk).

## Leverage and liquidation-before-invalidation

If estimated liquidation is closer than structural invalidation, the risk dimension collapses and the recommended action is typically `reduce_leverage`. Liquidation can close a leveraged position **before** the analytical thesis invalidates — that is flagged as critical plan risk.

## Frozen historical evaluations

Each `POST /trades/:id/evaluate` (and collector re-eval) **inserts** a new `trade_evaluations` row. Prior rows, evidence, and transition records remain unchanged. History APIs return the append-only sequence for auditability.

See [docs/risk-model.md](risk-model.md) and [docs/notifications.md](notifications.md).
