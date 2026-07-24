# BTC Market Evaluator

Bitcoin-only market analysis platform. Collects **public** Binance data in real time, runs a deterministic market engine, evaluates user-submitted trades, and surfaces explainable long / short / **no-trade** analysis on an authenticated dashboard.

> **This software does not execute trades, access exchange accounts, or provide personalized financial advice.**

| | |
|---|---|
| **Version** | `0.2.0` |
| **Engine** | `0.2.0` (`ENGINE_VERSION` / `FEATURE_VERSION`) |
| **License** | MIT |
| **Stack** | TypeScript monorepo · pnpm · Turborepo · Supabase Postgres/Auth · Fastify · Next.js |

---

## Table of contents

1. [What it does](#what-it-does)
2. [Current state (v0.2.0)](#current-state-v020)
3. [Repository layout](#repository-layout)
4. [Architecture](#architecture)
5. [Market engine](#market-engine)
6. [Trade evaluation](#trade-evaluation)
7. [Database](#database)
8. [API](#api)
9. [Auth](#auth)
10. [Web dashboard](#web-dashboard)
11. [Quick start (Supabase)](#quick-start-supabase)
12. [Environment](#environment)
13. [Development commands](#development-commands)
14. [Known gaps](#known-gaps)
15. [Documentation](#documentation)
16. [Disclaimer](#disclaimer)

---

## What it does

| Capability | Description |
|------------|-------------|
| **Collect** | Public Spot + USDⓈ-M perpetual `BTCUSDT` via Binance **WebSocket + REST** (no API keys) |
| **Compute** | Structure / Flow / Pressure / Temperature + spot-vs-futures divergence + data quality |
| **Propose** | Long, short, conditional, or **no-trade** with activation, entry, invalidation, targets, leverage guidance |
| **Evaluate trades** | User-submitted intents scored on eight dimensions (trade-strength ≠ probability) |
| **Notify** | In-app + Web Push with throttling, dedupe, quiet hours |
| **Explain** | Weighted evidence; Bull / Base / Bear scenarios; if/then conditions |
| **Track** | Frozen historical market and trade evaluations (append-only) |
| **Present** | Dark analytical dashboard with live WS updates |

**Out of scope:** trade execution, exchange account access, calibrated profit probabilities, multi-exchange aggregation, on-chain/social/options feeds (listed as deferred).

---

## Current state (v0.2.0)

### What is live

With `DEMO_MODE=false`, Supabase/Postgres up, collector running, migrations applied, and Auth configured:

| Layer | Status |
|-------|--------|
| Schema + migrations (incl. v0.2 trade/realtime tables) | Live |
| Collector WS: spot/futures trades, depth, liquidations, mark | Live |
| Flow + liquidation buckets, order-book features | Live |
| Incremental market evaluation + market snapshots | Live |
| Feature → state → position → outcome engines | Live |
| Authenticated trade intents + trade evaluation | Live |
| In-app notifications + Web Push (VAPID) | Live |
| API market/flow/liquidations/health from DB | Live |
| WebSocket hub (`pg_notify` → clients) | Live |
| Supabase JWT auth on trade/notification routes | Live |

### What is not live / demo-only

| Area | Status |
|------|--------|
| Cross-exchange / options / on-chain / macro signals | Deferred (registry lists adapters) |
| Email / Telegram / Discord / native mobile push | Deferred |
| Automated execution / private Binance keys | Never in scope |
| `DEMO_MODE=true` fixtures + scenario playback | In-memory only; `demo: true` on envelopes |
| Visible “Demo” banner | Web concern (`NEXT_PUBLIC_DEMO_MODE`) |

Live-mode endpoints **do not** silently fall back to fixtures.

---

## Repository layout

```text
btc-market-evaluator/
├── apps/
│   ├── api/                 # Fastify REST + WebSocket (/api/v1)
│   ├── collector/           # WS ingestion + evaluation + notifications
│   └── web/                 # Next.js dashboard + trade workflows
├── packages/
│   ├── binance-connectors/  # Public Spot/Futures REST + WS clients
│   ├── config/              # Zod env validation + EngineThresholds
│   ├── database/            # Drizzle schema + SQL migrations
│   ├── market-engine/       # Features / state / trade evaluation / registry
│   ├── shared-types/        # Domain enums, realtime schemas, EventBus
│   └── ui/                  # Shared analytical UI primitives
├── docs/
├── docker/
├── docker-compose.yml
├── .env.example
└── package.json
```

---

## Architecture

```text
Binance public WS/REST
        │
        ▼
┌───────────────────┐
│  apps/collector   │  EventBus → aggregators → evaluate → pg_notify
│  (port 3002)      │  /live /ready /metrics
└─────────┬─────────┘
          │ persist
          ▼
┌───────────────────┐
│ Supabase Postgres │  market + trade_intents + evaluations + notifications
└─────────┬─────────┘
          │ read + LISTEN
          ▼
┌───────────────────┐     ┌───────────────────┐
│    apps/api       │────▶│    apps/web       │
│    (port 3001)    │ WS  │    (port 3000)    │
│  JWT + RealtimeHub│     │  Supabase Auth    │
└───────────────────┘     └───────────────────┘
```

**Runtime rules**

- **Collector** must be a long-running process. Do not put Binance ingestion inside serverless handlers.
- **API / Web** may be request-oriented; they read persisted evaluations and never rewrite frozen history.
- Every evaluation stores `engineVersion`. Historical rows are append-only.

Details: [docs/architecture.md](docs/architecture.md), [docs/realtime-analysis.md](docs/realtime-analysis.md).

---

## Market engine

Package: `packages/market-engine`  
Docs: [docs/market-engine.md](docs/market-engine.md), [docs/risk-model.md](docs/risk-model.md), [docs/signal-registry.md](docs/signal-registry.md)

```text
Market events
    → incremental features (spot/futures flow, liquidations, book)
    → computeMarketState()   Structure / Flow / Pressure / Temperature + divergence
    → evaluatePosition()     setup detection + risk filters → proposal
    → evaluateTrade()        user intent × eight dimensions → trade-strength
    → updateOutcome()        MFE/MAE (append-only)
```

Confidence and trade-strength reflect **evidence coherence**, not probability of profit.

---

## Trade evaluation

Users submit intents; the engine returns verdict, dimension scores, activation state, lifecycle, and recommended action.

- Score ≠ win probability — see [docs/trade-evaluation.md](docs/trade-evaluation.md)
- Liquidation closer than invalidation → critical leverage risk — see [docs/risk-model.md](docs/risk-model.md)
- Notifications throttled / deduped — see [docs/notifications.md](docs/notifications.md)

---

## Database

- **ORM / migrations:** Drizzle (`packages/database`)
- **SQL:** `0001_initial.sql`, `0002_v0_2_realtime.sql`, seeds
- **Money columns:** `numeric(36,18)` with decimal helpers

New in v0.2: `market_snapshots`, `liquidation_buckets`, `trade_intents`, `trade_evaluations`, evidence/transitions, `trade_notifications`, preferences, `push_subscriptions`.

```bash
pnpm db:migrate
```

---

## API

Base: **`http://localhost:3001/api/v1`**  
Swagger UI: **`http://localhost:3001/documentation`**

Responses: `{ data, demo, dataTimestamp, live }`.

| Area | Auth |
|------|------|
| Market, proposals, outcomes, health, instruments | Public |
| Trades, trade-evaluations, notifications, push | Bearer Supabase JWT |
| Demo scenario playback | `DEMO_MODE` only |

WS: `/api/v1/ws` — see [docs/api.md](docs/api.md) for message types.

Demo scenarios: `GET /demo/scenarios`, `POST /demo/scenarios/:id/play` (in-memory hub emit only).

---

## Auth

Supabase Auth → JWT → API verification (`SUPABASE_JWT_SECRET`). Web uses anon key + SSR cookie refresh. Enable RLS on user-owned tables. No private Binance credentials. Details: [docs/authentication.md](docs/authentication.md).

---

## Web dashboard

App: `apps/web` · default **http://localhost:3000**

Routes include live market dashboard, authenticated trades, notifications, and settings. Demo banner when `NEXT_PUBLIC_DEMO_MODE=true` (web label only; API sets `demo: true`).

---

## Quick start (Supabase)

**Requirements:** Node ≥ 20, pnpm 9.

1. Copy env and fill Supabase + optional local Docker Postgres for offline work:

```bash
pnpm install
cp .env.example .env
```

2. Set at minimum:

- `DATABASE_URL` / `DIRECT_URL` (Supabase pooler + direct)
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET`
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`
- Optional VAPID keys for Web Push

3. Migrate and run:

```bash
pnpm db:migrate
pnpm dev
```

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:3001 |
| API docs | http://localhost:3001/documentation |
| Collector | http://localhost:3002 (`/live`, `/ready`, `/metrics`) |

**Local Docker Postgres** (CI / offline): uncomment the local `DATABASE_URL` lines in `.env.example`, then `docker compose up -d postgres`.

**Demo without live Binance/DB population:** `DEMO_MODE=true` and `NEXT_PUBLIC_DEMO_MODE=true`.

---

## Environment

See [`.env.example`](.env.example). Validated by `@bme/config`.

| Variable | Purpose |
|----------|---------|
| `DEMO_MODE` | API/collector fixtures + scenario playback |
| `DATABASE_URL` / `DIRECT_URL` | Supabase or local Postgres |
| `SUPABASE_*` / `NEXT_PUBLIC_SUPABASE_*` | Auth |
| `VAPID_*` / `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Web Push |
| `BINANCE_*_REST_URL` / `*_WS_URL` | Public endpoints only |
| `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` | Web → API |
| `NEXT_PUBLIC_DEMO_MODE` | Web demo banner |

No Binance API keys are required for core functionality.

---

## Development commands

| Command | Purpose |
|---------|---------|
| `pnpm dev` | api + collector + web |
| `pnpm build` / `pnpm typecheck` / `pnpm test` | CI essentials |
| `pnpm db:migrate` | Apply SQL migrations |
| `pnpm backfill:*` | Historical REST backfills |

---

## Known gaps

Tracked in [docs/roadmap.md](docs/roadmap.md) and [docs/limitations.md](docs/limitations.md).

Deferred explicitly (plan §47): Coinbase/Kraken, cross-exchange consensus, Deribit/IV/skew, on-chain/mempool, FRED, CFTC, ETF flows, email/Telegram/Discord/native push, automated execution, private Binance integration, AI discretionary calls, calibrated profit probabilities.

---

## Documentation

| Doc | Topic |
|-----|-------|
| [Architecture](docs/architecture.md) | Components, realtime, metrics |
| [Realtime analysis](docs/realtime-analysis.md) | Spot vs futures, stale data, demo playback |
| [Trade evaluation](docs/trade-evaluation.md) | Score ≠ probability, lifecycle |
| [Notifications](docs/notifications.md) | Throttling / dedupe / push |
| [Authentication](docs/authentication.md) | JWT, ownership, RLS |
| [Signal registry](docs/signal-registry.md) | Implemented + future adapters |
| [Data model](docs/data-model.md) | Schema |
| [Binance connectors](docs/binance-connectors.md) | WS streams wired |
| [Market engine](docs/market-engine.md) | Incremental + trade eval |
| [Risk model](docs/risk-model.md) | Leverage / liquidation rules |
| [API](docs/api.md) | HTTP + WS |
| [Deployment](docs/deployment.md) | Supabase, VAPID, env |
| [Limitations](docs/limitations.md) | Caveats |
| [Roadmap](docs/roadmap.md) | Deferred items |
| [Security](SECURITY.md) | Auth, RLS, no private keys |

---

## License

MIT — see [LICENSE](LICENSE).

---

## Disclaimer

Past evaluations do not predict future results. Confidence and trade-strength scores reflect **evidence coherence**, not calibrated probabilities of profit. Order-book liquidity can disappear. One-exchange (Binance) data does not represent the entire Bitcoin market. This tool is analytical only — use at your own risk.
