# Data Model

PostgreSQL schema defined in:

- `packages/database/migrations/0001_initial.sql` — v0.1 core market tables
- `packages/database/migrations/0002_v0_2_realtime.sql` — realtime trade evaluator
- `packages/database/migrations/0000_auth_shim.sql` / `0003_seed_instruments.sql` — auth helpers + seeds

## Core market tables (v0.1+)

- `instruments` — BTCUSDT spot + futures
- `candles` — unique on (instrument, interval, open_time)
- `raw_trades` — short retention (default 14d)
- `trade_flow_buckets` — 1s / 10s / 1m / 5m aggregates (buy/sell notional, delta, CVD)
- `funding_rates`, `open_interest_snapshots`, `liquidation_events`
- `derivatives_snapshots` — basis, mark, index, OI, funding
- `order_book_features` — compact snapshots (default 2s), including slope / liquidity churn
- `market_levels`, `feature_snapshots`
- `market_state_evaluations`, `position_proposals`, `evaluation_evidence`
- `evaluation_outcomes` — append/update outcome only; never mutate original proposal thesis
- `collector_health`, `engine_versions`

## v0.2 realtime / trade tables

| Table | Purpose |
|-------|---------|
| `market_snapshots` | Freshness stamps + data-quality for an evaluation moment |
| `liquidation_buckets` | Aggregated long/short liquidation notional, velocity, cascade metrics |
| `trade_intents` | User-submitted trade ideas (owned by `user_id`) |
| `trade_evaluations` | Immutable per-evaluation rows (verdict, dimension scores, lifecycle) |
| `trade_evaluation_evidence` | Supporting / weakening / invalidating evidence ledger |
| `trade_evaluation_transitions` | Score/verdict/lifecycle change audit trail |
| `trade_notifications` | In-app alerts with deduplication keys |
| `notification_preferences` | Quiet hours, per-type toggles, min score change |
| `push_subscriptions` | Web Push endpoints (VAPID) |

`market_state_evaluations.market_snapshot_id` links state evaluations to freshness metadata.

Financial columns use `numeric(36,18)`. Application code uses decimal-safe helpers in `@bme/database`.

## Auth and RLS

User identity comes from Supabase Auth (`user_id` UUID). Trade and notification tables are scoped by ownership in the API; enable Supabase RLS policies so service-role-only writers (collector) and user JWTs cannot cross tenants. The API never stores Binance private keys.

## Retention defaults

| Data | Retention |
|------|-----------|
| Raw trades | 14 days |
| 1s flow | 90 days |
| 1m flow | indefinite |
| Liquidations | 1 year |
| Order-book features | 90 days full, then downsample |
| Candles / features / evaluations / outcomes / trade evaluations | indefinite (append-only) |
