# Market Engine

Engine version: **0.1.0**

## Layers

1. **Feature engine** — ATR, RV, RSI, EMA, VWAP, swings, percentiles, candle anatomy, data quality
2. **State engine** — Structure / Flow / Pressure / Temperature + regimes + tradeability
3. **Position evaluator** — five setup families + no_trade + risk + confidence
4. **Outcome engine** — entry/targets/invalidation/MFE/MAE without hindsight rewrite

## Confidence

`Confidence reflects evidence coherence, not guaranteed probability.`

Bands: very_low, low, moderate, high. Calibrated probabilities are deferred until sufficient out-of-sample history exists.

## Data quality

Score 0–100 → excellent / good / degraded / poor / unusable. Poor/unusable forces `insufficient_data` or `no_trade`.
