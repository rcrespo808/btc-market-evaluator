# Outcome Tracking

Outcomes never rewrite the original evaluation.

## Possible outcomes

`not_activated | active | target1 | target2 | target3 | invalidated | expired | ambiguous | data_failure`

## Ambiguous candles

If a candle’s range touches both target and invalidation and event order cannot be determined:

```text
outcome = ambiguous
```

Never assume the favorable order.

## Metrics

Entry touch, time to entry/target/invalidation, MFE, MAE, resolution duration, stats by setup / regime / confidence band / temperature.
