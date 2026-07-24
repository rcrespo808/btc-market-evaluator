# Architecture

## Overview

BTC Market Evaluator separates durable real-time market-data collection from request-serving surfaces.

| Component | Role | Runtime |
|-----------|------|---------|
| `apps/collector` | Binance public WS/REST ingestion, rolling state, aggregators, market + trade evaluation, notifications | Long-running Node process |
| `apps/api` | Versioned HTTP + WebSocket API, Supabase JWT auth, realtime hub | Request-oriented (Vercel-capable) |
| `apps/web` | Analytical dashboard + authenticated trade workflows | Next.js App Router |
| `packages/binance-connectors` | Spot/futures clients, normalizer, local order book | Library |
| `packages/market-engine` | Features, incremental state, position proposals, trade evaluation, signal registry | Library |
| `packages/database` | Drizzle schema + SQL migrations (Supabase Postgres) | Library |
| `packages/config` | Zod-validated environment + engine thresholds | Library |
| `packages/shared-types` | Domain enums, realtime message schemas, event bus | Library |
| `packages/ui` | Shared dark analytical UI primitives | Library |

## Data flow (v0.2)

```text
Binance WS (spot/futures trades, depth, liquidations, mark)
        │
        ▼
 EventBus → RollingState + Flow/Liquidation aggregators
        │
        ▼
 Persist buckets / snapshots → debounced evaluateMarket + evaluateActiveTrades
        │
        ▼
 PostgreSQL (Supabase) ──pg_notify──▶ API RealtimeHub ──WS──▶ Web clients
```

1. Connectors normalize Binance events into `EventEnvelope` messages on an in-process event bus.
2. Collector maintains rolling in-memory state; persists flow/liquidation buckets and compact book features.
3. Engines compute versioned market-state and user-trade evaluations into PostgreSQL.
4. Collector / API emit `pg_notify` on realtime channels; API fans out to authenticated WebSocket clients.
5. Web renders live state, trade strength, and notifications without recomputing frozen history.

## Realtime channels

| Postgres channel | WS message type | Scope |
|------------------|-----------------|-------|
| `ticker` | `ticker.updated` | Public |
| `market_state` | `market_state.updated` | Public |
| `data_quality` | `data_quality.updated` | Public |
| `collector_health` | `collector_health.updated` | Public |
| `trade_evaluation` | `trade_evaluation.updated` | Per-user |
| `trade_alert` | `trade_alert.created` | Per-user |

Additional WS types (`snapshot`, `heartbeat`, `market_state.changed`, `proposal.updated`) are emitted in-process by the API.

## Deployment split

- **Collector**: always a persistent service (VM, container, Railway, Fly, etc.). Hosts Binance sockets and `/metrics`.
- **API / Web**: may be serverless; must not host the Binance collector inside request handlers.
- **Database / Auth**: Supabase Postgres + Supabase Auth (JWT verified by the API).

## Engine versioning and frozen history

Every market-state and trade evaluation stores `engineVersion` (and related feature version). Outcome tracking and historical trade evaluations are **append-only**: newer engines never rewrite prior rows.

## Demo mode

With `DEMO_MODE=true`, the API serves in-memory fixtures and can play deterministic realtime scenarios via `/api/v1/demo/scenarios/:id/play`. Demo playback uses `RealtimeHub.emit` only — **never** writes demo records into production tables. Responses always include `demo: true`.

## Observability (collector)

The collector exposes `GET /metrics` (port `COLLECTOR_PORT`, default 3002) with counters such as:

- Spot / futures trades received
- Liquidations received
- Order-book rebuilds and sequence gaps
- Flow buckets written
- Market evaluations / trade evaluations / evaluation latency
- Notifications created and deduplicated
- Data-quality changes
- Active monitored trades

Structured logs may include trade intent / evaluation ids, verdict and score transitions, and notification ids. Do not log authentication secrets or JWTs.

See also [docs/realtime-analysis.md](realtime-analysis.md) and [docs/deployment.md](deployment.md).
