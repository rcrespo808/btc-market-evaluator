# API

Base path: `/api/v1`

OpenAPI / Swagger UI: **`/documentation`** (not `/docs`).

Responses wrap payloads as `{ data, demo, dataTimestamp, live }`. When `DEMO_MODE=true`, `demo` is always `true` and `live` is `false`. Live mode never silently returns demo fixtures.

## Public endpoints

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health` | Liveness summary + collectors |
| GET | `/health/collectors` | Collector stream health |
| GET | `/health/data-quality` | Quality score/state + stale/missing streams |
| GET | `/instruments` | Enabled instruments |
| GET | `/instruments/BTCUSDT` | BTCUSDT instrument |
| GET | `/market/ticker` | Spot / futures / mark / basis |
| GET | `/market/candles` | Max 5000 points |
| GET | `/market/derivatives` | Latest derivatives snapshots |
| GET | `/market/flow` | Spot or futures flow buckets (`marketType`) |
| GET | `/market/liquidations` | Liquidation buckets + recent events |
| GET | `/market/levels` | Structural levels |
| GET | `/market-state/current` | Latest evaluation |
| GET | `/market-state/history` | Paginated history |
| GET | `/market-state/:id` | Frozen evaluation by id |
| GET | `/proposals/current` | Latest proposal or no_trade |
| GET | `/proposals/history` | Paginated |
| GET | `/proposals/:id` | Frozen proposal |
| GET | `/proposals/:id/evidence` | Supporting + contradicting |
| GET | `/proposals/:id/outcome` | Outcome row |
| GET | `/outcomes/summary` | Aggregate outcomes |
| GET | `/outcomes/by-setup` | By setup family |
| GET | `/outcomes/by-regime` | By structural regime |
| WS | `/ws` | Realtime messages (see below) |

Query params validated with Zod. Default page size 50, max 200 (candles up to 5000).

## Authenticated endpoints (Bearer Supabase JWT)

Require `Authorization: Bearer <access_token>`. In `DEMO_MODE` only, `x-demo-user-id` may impersonate a user for tests.

| Method | Path | Notes |
|--------|------|-------|
| POST | `/trades` | Create trade intent |
| GET | `/trades` | List own intents |
| GET | `/trades/:id` | Own intent |
| PATCH | `/trades/:id` | Update own intent |
| DELETE | `/trades/:id` | Delete own intent |
| POST | `/trades/:id/close` | Close / mark closed |
| POST | `/trades/:id/evaluate` | Run trade evaluation now |
| GET | `/trades/:id/evaluation/current` | Latest evaluation |
| GET | `/trades/:id/evaluations` | Evaluation history (frozen rows) |
| GET | `/trade-evaluations/:evaluationId` | Evaluation by id (owner) |
| GET | `/trade-evaluations/:evaluationId/evidence` | Evidence ledger |
| GET | `/notifications` | In-app notifications |
| GET | `/notifications/unread-count` | Unread count |
| PATCH | `/notifications/:id/read` | Acknowledge / read |
| PATCH | `/notifications/read-all` | Mark all read |
| GET | `/notification-preferences` | Preferences |
| PATCH | `/notification-preferences` | Update preferences |
| POST | `/push-subscriptions` | Register Web Push |
| DELETE | `/push-subscriptions/:id` | Remove subscription |

Ownership is enforced: other users’ trades return `404`, not `403`.

## Demo-only endpoints (`DEMO_MODE=true`)

| Method | Path | Notes |
|--------|------|-------|
| GET | `/demo/scenarios` | List playback scenarios |
| GET | `/demo/scenarios/:id` | Scenario step summary |
| POST | `/demo/scenarios/:id/play` | Play timed WS updates (`{ speed? }`) |
| GET | `/demo/playback` | Playback status |
| POST | `/demo/playback/stop` | Stop playback |

Demo playback emits in-memory realtime messages only — **no DB writes**.

## WebSocket messages (`/api/v1/ws`)

Auth: `?token=<jwt>`, post-connect `{ "type": "auth", "token": "..." }`, or demo `?demoUserId=<uuid>`.

Client → server: `{ "type": "resync" }` requests a fresh `snapshot`.

| `type` | Payload | Scope |
|--------|---------|-------|
| `snapshot` | ticker, marketState, proposal, dataQuality, collectorHealth | Public |
| `heartbeat` | `{ serverTime }` | Public |
| `ticker.updated` | `TickerSnapshot` | Public |
| `market_state.updated` | `MarketStateEvaluationSnapshot` | Public |
| `market_state.changed` | previous/current/changedFields | Public |
| `proposal.updated` | `PositionProposalSnapshot` | Public |
| `data_quality.updated` | `DataQualitySnapshot` | Public |
| `collector_health.updated` | `CollectorHealthSnapshot` | Public |
| `trade_evaluation.updated` | `TradeEvaluation` | Authenticated user |
| `trade_alert.created` | `TradeNotification` | Authenticated user |

## Stale data behavior

When collector streams are stale or data quality is poor/unusable:

- Market tradeability may become `insufficient_data` / `unstable`
- Actionable trade notifications are suppressed
- Clients should treat WS snapshots as degraded until `data_quality.updated` recovers

See [docs/authentication.md](authentication.md) and [docs/realtime-analysis.md](realtime-analysis.md).
