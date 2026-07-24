# Risk Model

Independent of directional conviction.

## Reject or downgrade when

- Invalidation inside normal noise or excessively far
- Reward/risk below configured minimum (default 1.5)
- Entry too near opposing structure
- Extreme temperature without stabilization
- Severely crowded funding / unhealthy OI expansion
- Accelerating liquidation velocity
- Abnormal spread / poor book quality
- Stale or incomplete data
- Severe multi-timeframe conflict
- Price already beyond planned entry
- Proposal past expiration
- Liquidation risk would dominate thesis

## Leverage guidance (market proposals)

`avoid_leverage | 1x | 2x | 3x | 5x` — analytical guidance never above **5x**. Not an order instruction.

## Leverage evaluation (user trades)

Users may declare leverage up to the analyzable exchange maximum (config `maxAnalyzableLeverage`, e.g. 125) for **risk analysis only**. The engine:

1. Estimates or uses the declared liquidation price
2. Compares `liquidationDistanceAtr` to `invalidationDistanceAtr`
3. If liquidation is closer than structural invalidation → critical risk, `recommendedAction: reduce_leverage`, often `leverage_warning` / `liquidation_risk` notifications

**Why liquidation can invalidate a position before the thesis fails:** exchange forced closure can close the position while price has not yet breached the analytical invalidation level. That is treated as a risk-model failure of the trade plan, not as proof the market thesis was wrong.

Excessive leverage always lowers the risk dimension score and can cap the overall trade-strength verdict regardless of directional evidence.
