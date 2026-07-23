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

## Leverage guidance

`avoid_leverage | 1x | 2x | 3x | 5x` — never above 5x. Analytical only; not an order instruction.
