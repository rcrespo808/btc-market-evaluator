# Market Engine

Engine / feature version: **0.2.0**

## Layers

1. **Feature engine** — ATR, RV, RSI, EMA, VWAP, swings, percentiles, candle anatomy, data quality
2. **Incremental realtime features** — rolling spot/futures flow, CVD, liquidation velocity, book degradation (`packages/market-engine/src/incremental.ts`)
3. **State engine** — Structure / Flow / Pressure / Temperature + regimes + tradeability + spot/futures divergence
4. **Position evaluator** — five setup families + no_trade + risk + confidence
5. **Trade evaluator** — user-submitted intents scored on eight dimensions (`evaluateTrade`)
6. **Outcome engine** — entry/targets/invalidation/MFE/MAE without hindsight rewrite
7. **Signal registry** — versioned Binance-native signal definitions; future adapters listed but not implemented

## Confidence and trade-strength scores

`Confidence` (market state) and `overallScore` (trade evaluation) reflect **evidence coherence**, not guaranteed probability of profit.

Bands: very_low, low, moderate, high. Calibrated probabilities are deferred until sufficient out-of-sample history exists.

See [docs/trade-evaluation.md](trade-evaluation.md).

## Incremental updates

Event-driven collector evaluations are throttled (`EngineThresholds.eventEvalThrottleMs`, default 5s) except for immediate reasons (e.g. critical data-quality or invalidation paths). Trade re-evaluation is debounced (`tradeEvalDebounceMs`).

Each evaluation stores a `market_snapshots` row with per-stream freshness timestamps. Stale inputs lower data-quality and can force `insufficient_data` / non-actionable recommended actions.

## Data quality

Score 0–100 → excellent / good / degraded / poor / unusable. Poor/unusable forces `insufficient_data` or `no_trade` for market proposals and suppresses actionable trade notifications.

## Frozen historical evaluations

Market-state evaluations, position proposals, and trade evaluations are immutable once written. Subsequent runs insert new rows (and transition records) rather than updating prior scores or verdicts.
