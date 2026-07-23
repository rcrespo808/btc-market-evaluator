# Data Model

PostgreSQL schema defined in `packages/database/migrations/0001_initial.sql`.

## Core tables

- `instruments` — BTCUSDT spot + futures
- `candles` — unique on (instrument, interval, open_time)
- `raw_trades` — short retention (default 14d)
- `trade_flow_buckets` — 1s / 1m aggregates
- `funding_rates`, `open_interest_snapshots`, `liquidation_events`
- `derivatives_snapshots` — basis, mark, index, OI, funding
- `order_book_features` — compact snapshots (default 2s)
- `market_levels`, `feature_snapshots`
- `market_state_evaluations`, `position_proposals`, `evaluation_evidence`
- `evaluation_outcomes` — append/update outcome only; never mutate original proposal thesis
- `collector_health`, `engine_versions`

Financial columns use `numeric(36,18)`. Application code uses decimal-safe helpers in `@bme/database`.

## Retention defaults

| Data | Retention |
|------|-----------|
| Raw trades | 14 days |
| 1s flow | 90 days |
| 1m flow | indefinite |
| Liquidations | 1 year |
| Order-book features | 90 days full, then downsample |
| Candles / features / evaluations / outcomes | indefinite |
