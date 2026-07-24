# BTC Market Evaluator

Bitcoin-only market analysis platform. Collects **public** Binance data, runs a deterministic market engine, and surfaces explainable long / short / **no-trade** proposals on an analytical dashboard.

> **This software does not execute trades, access exchange accounts, or provide personalized financial advice.**

| | |
|---|---|
| **Version** | `0.1.0` ([release](https://github.com/rcrespo808/btc-market-evaluator/releases/tag/v0.1.0)) |
| **Engine** | `0.1.0` (`ENGINE_VERSION` / `FEATURE_VERSION`) |
| **License** | MIT |
| **Stack** | TypeScript monorepo · pnpm · Turborepo · PostgreSQL · Fastify · Next.js |

---

## Table of contents

1. [What it does](#what-it-does)
2. [Current state (v0.1.0)](#current-state-v010)
3. [Repository layout](#repository-layout)
4. [Architecture](#architecture)
5. [Market engine](#market-engine)
6. [Decision framework](#decision-framework)
7. [Database](#database)
8. [API](#api)
9. [Web dashboard](#web-dashboard)
10. [Quick start](#quick-start)
11. [Environment](#environment)
12. [Development commands](#development-commands)
13. [Known gaps](#known-gaps)
14. [Documentation](#documentation)
15. [Disclaimer](#disclaimer)

---

## What it does

| Capability | Description |
|------------|-------------|
| **Collect** | Public Spot + USDⓈ-M perpetual `BTCUSDT` market data from Binance (no API keys) |
| **Compute** | Structure / Flow / Pressure / Temperature dimensions + data-quality scoring |
| **Propose** | Long, short, conditional, or **no-trade** with activation, entry, invalidation, targets, leverage guidance |
| **Explain** | Weighted supporting / contradicting evidence; Bull / Base / Bear scenario paths; if/then conditions |
| **Track** | Historical proposal outcomes (MFE/MAE, target/invalidation) without rewriting frozen proposals |
| **Present** | Dark analytical dashboard with live candles, state strip, and decision framework |

**Out of scope:** trade execution, exchange account access, calibrated profit probabilities, multi-exchange aggregation, social/on-chain signals.

---

## Current state (v0.1.0)

### Working end-to-end (live mode)

With `DEMO_MODE=false`, Postgres up, collector running, and migrations applied:

| Layer | Status |
|-------|--------|
| Postgres schema + migrations | Live |
| Collector REST polling (1m candles, OI, funding/premium, depth snapshots) | Live |
| Candle / funding / OI backfill scripts | Live |
| Feature → state → position → outcome engines | Live |
| Decision framework (scenarios, if/then, entry evaluation) | Live |
| Persistence of evaluations, proposals, evidence, outcomes | Live |
| API: ticker, candles, market-state, proposals, evidence | Live |
| Web: dashboard prices, chart, state strip, decision framework, evidence | Live |
| Chart overlays (entry / invalidation / targets when proposal has levels) | Live |

### Partial or still mocked

| Area | Status |
|------|--------|
| Collector WebSocket trade / liquidation loops | Not wired into live collector (REST poll only) |
| API instruments endpoints | Always demo fixture |
| API health collectors / data-quality | Stub / hardcoded |
| API outcomes summary aggregates | Always demo aggregates |
| API market levels / liquidations / flow | Always demo |
| WebSocket snapshot (`/api/v1/ws`) | Ticker can be live; state/proposal still demo fixtures |
| History page (`/history`) | Hardcoded records (not wired to `/proposals/history`) |
| Dashboard header status chips | Cosmetic (not driven by `/health`) |
| Root `openapi.json` | Stub (Swagger UI at `/documentation` is richer) |

### Typical live evaluation shape

Recent local runs near ~$65k BTC often look like:

- **Structural:** bull trend (HH/HL) with **conditional_long** tradeability
- **Proposal:** frequently `no_trade` / abstain when reward/risk or risk filters reject the setup
- **Scenarios:** three paths (Bull / Base / Bear) with a **favored** bias from structure + proposal
- **Confidence:** evidence coherence score (0–100), **not** a probability of profit

---

## Repository layout

```text
btc-market-evaluator/
├── apps/
│   ├── api/                 # Fastify REST + WebSocket (/api/v1)
│   ├── collector/           # Long-running Binance ingestion + engine scheduler
│   └── web/                 # Next.js App Router dashboard
├── packages/
│   ├── binance-connectors/  # Public Spot/Futures REST + WS clients
│   ├── config/              # Zod env validation + EngineThresholds
│   ├── database/            # Drizzle schema + SQL migrations
│   ├── market-engine/       # Feature / state / position / outcome / scenarios
│   ├── shared-types/        # Domain enums, ENGINE_VERSION
│   └── ui/                  # Shared analytical UI primitives
├── docs/                    # Deep-dive documentation
├── docker/                  # Service Dockerfiles
├── docker-compose.yml
├── .env.example
└── package.json             # pnpm + Turborepo root
```

| Package | Role |
|---------|------|
| `@bme/api` | Versioned HTTP API + WS |
| `@bme/collector` | Ingestion, backfill, evaluation scheduling, outcome updates |
| `@bme/web` | Dashboard UI |
| `@bme/market-engine` | Deterministic analysis library |
| `@bme/database` | Schema, migrations, decimal helpers |
| `@bme/binance-connectors` | Normalized Binance public clients |
| `@bme/config` | Environment + risk thresholds |
| `@bme/shared-types` | Shared Zod schemas / enums |
| `@bme/ui` | `Panel`, `Card`, `Badge`, `ScoreBar`, `StatusDot` |

---

## Architecture

```text
Binance public REST
        │
        ▼
┌───────────────────┐
│  apps/collector   │  poll candles / OI / funding / depth
│  (port 3002)      │  run evaluateMarket() on interval
└─────────┬─────────┘
          │ persist
          ▼
┌───────────────────┐
│    PostgreSQL     │  candles, features, evaluations,
│    (port 5432)    │  proposals, evidence, outcomes
└─────────┬─────────┘
          │ read
          ▼
┌───────────────────┐     ┌───────────────────┐
│    apps/api       │────▶│    apps/web       │
│    (port 3001)    │     │    (port 3000)    │
└───────────────────┘     └───────────────────┘
```

**Runtime rules**

- **Collector** must be a long-running process (VM / container). Do not put Binance ingestion inside serverless request handlers.
- **API / Web** may be request-oriented or serverless; they read persisted evaluations and never recompute frozen history.
- Every evaluation stores `engineVersion`. Outcome tracking never rewrites the original proposal with a newer engine.

**Live collector path today:** REST polling in `apps/collector`. The `@bme/binance-connectors` package also exposes WS clients used by backfill and reserved for fuller streaming later.

---

## Market engine

Package: `packages/market-engine`  
Docs: [docs/market-engine.md](docs/market-engine.md), [docs/setup-rules.md](docs/setup-rules.md), [docs/risk-model.md](docs/risk-model.md)

```text
MarketInputs
    → computeFeatures()      ATR, RV, RSI, EMA, VWAP, swings, aggression,
                             funding percentile, OI change, basis, data quality
    → computeMarketState()   Structure / Flow / Pressure / Temperature
                             regimes + tradeability
    → evaluatePosition()     setup detection + risk filters → proposal
    → buildDecisionFramework()  if/then + entry eval + Bull/Base/Bear paths
    → updateOutcome()        MFE/MAE / targets / invalidation (append-only)
```

### Setup families

| Setup | Intent |
|-------|--------|
| `trend_pullback` | Pullback into EMA within HH/HL or LH/LL |
| `breakout_acceptance` | Close accepted beyond recent range |
| `failed_breakout` | Breakout rejection / reclaim |
| `liquidity_sweep` | Sweep of recent extreme then reclaim |
| `liquidation_exhaustion` | Exhaustion candle midpoint reclaim/reject |
| `no_trade` | Default when filters reject or no setup |

### Risk controls (highlights)

From `EngineThresholds` in `@bme/config`:

- Minimum reward/risk ≈ **1.5**
- Max analytical leverage guidance **5x** (`avoid_leverage` · `1x` · `2x` · `3x` · `5x`)
- Proposal TTL **4h**
- Temperature risk multipliers; crowded positioning and extreme temperature force abstention
- Invalidation distance must be defensible (not tiny, not absurd)

---

## Decision framework

Unified analysis object produced by `buildDecisionFramework()` and persisted on `market_state_evaluations.scenarios`:

| Block | Contents |
|-------|----------|
| **Position proposal** | Direction, setup, entry zone, invalidation, targets, leverage, abstention reason |
| **Entry / position evaluation** | `active` · `watching` · `abstain`, activation text, R:R, risk class, distance to invalidation |
| **If / then conditions** | Actionable rules derived from activation, invalidation, targets, and favored scenario |
| **Scenario paths** | Bull / Base / Bear with trigger, path, invalidation, levels, `favored` / `base` / `counter` hint |
| **Evidence ledger** | Weighted supports + contradicts from the proposal |

The web dashboard renders these in one **Decision framework** panel. The market chart draws entry / invalidation / target overlays when numeric levels exist.

---

## Database

- **ORM / migrations:** Drizzle (`packages/database`)
- **SQL:** `packages/database/migrations/0001_initial.sql`
- **Money columns:** `numeric(36,18)` with decimal helpers (avoid float drift)

### Important tables

| Table | Purpose |
|-------|---------|
| `instruments` | BTCUSDT spot + futures |
| `candles` | OHLCV by interval |
| `funding_rates` / `open_interest_snapshots` / `derivatives_snapshots` | Derivatives inputs |
| `order_book_features` | Compact book snapshots |
| `feature_snapshots` | Engine feature outputs |
| `market_state_evaluations` | Regimes, dimension JSON, **scenarios JSON**, confidence |
| `position_proposals` | Direction, activation, entry/invalidation/targets |
| `evaluation_evidence` | Supporting / contradicting signals |
| `evaluation_outcomes` | Outcome tracking (never mutates original proposal fields) |
| `collector_health` | Collector heartbeats |

```bash
pnpm db:generate   # drizzle-kit generate
pnpm db:migrate    # apply migrations/*.sql
pnpm db:studio     # drizzle studio
```

---

## API

Base: **`http://localhost:3001/api/v1`**  
Swagger UI: **`http://localhost:3001/documentation`**  
Liveness: `/live`, `/ready`

Responses wrap payloads as `{ data, demo }`.

### Route matrix (v0.1.0)

| Route | Live DB mode | Notes |
|-------|--------------|-------|
| `GET /market/ticker` | Yes | From candles + derivatives |
| `GET /market/candles` | Yes | Spot/futures, interval + limit |
| `GET /market/derivatives` | Yes | Latest snapshots |
| `GET /market-state/current` | Yes | Latest evaluation (+ scenarios) |
| `GET /market-state/history` · `/:id` | Yes | |
| `GET /proposals/current` | Yes | Joined with evaluation |
| `GET /proposals/history` · `/:id` | Yes | |
| `GET /proposals/:id/evidence` | Yes | |
| `GET /proposals/:id/outcome` | Yes | |
| `GET /health` | Partial | DB probe; collectors often `"unknown"` |
| `GET /health/collectors` | Stub | Fixture |
| `GET /health/data-quality` | Stub | Hardcoded score |
| `GET /instruments` · `/instruments/BTCUSDT` | Stub | Demo instrument |
| `GET /outcomes/summary` · `/by-setup` · `/by-regime` | Stub | Demo aggregates |
| `GET /market/levels` · `/liquidations` · `/flow` | Stub | Demo |
| `WS /api/v1/ws` | Partial | Live ticker possible; state/proposal demo |

Set `DEMO_MODE=true` to serve fixtures without Binance or a populated DB.

---

## Web dashboard

App: `apps/web` (Next.js 15 App Router) · default **http://localhost:3000**

| Page | Path | Behavior |
|------|------|----------|
| **Dashboard** | `/` | Live evaluation via API when `NEXT_PUBLIC_DEMO_MODE=false` and `NEXT_PUBLIC_API_URL` set |
| **Evaluation detail** | `/evaluations/[id]` | Frozen proposal view (original engine output preserved) |
| **History** | `/history` | Still mocked UI (not wired to API history yet) |

### Dashboard sections

1. Instrument header (spot / futures / mark / basis)
2. Market-state strip (structural, tactical, positioning, flow, volatility, tradeability, confidence, risk)
3. Market map chart (live candles + optional proposal overlays)
4. Dimension cards (Structure / Flow / Pressure / Temperature)
5. **Decision framework** (proposal · entry eval · if/then · scenarios)
6. Evidence ledger

Demo banner appears when `NEXT_PUBLIC_DEMO_MODE=true`.

---

## Quick start

**Requirements:** Node ≥ 20, pnpm 9, Docker (for Postgres).

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres
pnpm db:migrate
pnpm dev
```

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:3001 |
| API docs | http://localhost:3001/documentation |
| Collector | http://localhost:3002 (`/live`, `/ready`) |
| Postgres | `localhost:5432` · user/db `bme` / `btc_market_evaluator` |

**All containers:**

```bash
docker compose up --build
```

**Optional backfill** (after migrate, with live env):

```bash
pnpm backfill:candles
pnpm backfill:funding
pnpm backfill:open-interest
```

Backfill progress is resumable via a local `.bme-backfill-state.json` (gitignored).

---

## Environment

Copy [`.env.example`](.env.example). Validated by `@bme/config`.

| Variable | Default (example) | Purpose |
|----------|-------------------|---------|
| `DEMO_MODE` | `false` | API/collector fixtures vs live DB |
| `DATABASE_URL` | `postgresql://bme:bme@localhost:5432/btc_market_evaluator` | Required when not in demo |
| `DIRECT_URL` | same | Migrations / drizzle |
| `API_PORT` | `3001` | |
| `COLLECTOR_PORT` | `3002` | |
| `EVALUATION_INTERVAL_MS` | `60000` | Engine cadence |
| `OPEN_INTEREST_POLL_INTERVAL_MS` | `60000` | |
| `ORDER_BOOK_SNAPSHOT_INTERVAL_MS` | `2000` | |
| `BINANCE_*_REST_URL` / `*_WS_URL` | Public Binance endpoints | No API keys |
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001` | Web → API |
| `NEXT_PUBLIC_WS_URL` | `ws://localhost:3001` | Web WS |
| `NEXT_PUBLIC_DEMO_MODE` | `false` | Web demo banner + skip live load |

No Binance API keys are required for core functionality.

---

## Development commands

| Command | Purpose |
|---------|---------|
| `pnpm dev` | Start api + collector + web (Turbo parallel) |
| `pnpm build` | Build all packages/apps |
| `pnpm typecheck` | Strict TypeScript across workspace |
| `pnpm test` | Unit / package tests (Vitest) |
| `pnpm test:e2e` | Playwright (web; typically demo mode) |
| `pnpm lint` | Lint via Turbo |
| `pnpm db:migrate` | Apply SQL migrations |
| `pnpm db:generate` | Generate migrations from schema |
| `pnpm backfill:candles` | Historical candle backfill |
| `pnpm backfill:funding` | Funding history backfill |
| `pnpm backfill:open-interest` | OI history backfill |
| `pnpm reconcile:candles` | Candle reconciliation |

Filter a single package:

```bash
pnpm --filter @bme/market-engine test
pnpm --filter @bme/api start
pnpm --filter @bme/collector start
pnpm --filter @bme/web dev
```

---

## Known gaps

Tracked in more detail in [docs/roadmap.md](docs/roadmap.md) and [docs/limitations.md](docs/limitations.md).

1. **Streaming:** live collector is REST-poll; WS trades/liquidations not fully integrated.
2. **API stubs in live mode:** instruments, some health endpoints, outcomes aggregates, levels/liquidations/flow.
3. **Web history** not yet bound to `/proposals/history` + outcomes.
4. **WS push** still mixes demo state/proposal with live ticker.
5. **OpenAPI root stub** vs richer Fastify Swagger at `/documentation`.
6. Deferred product work: calibrated probabilities, multi-exchange, Redis, more setup families, richer flow microstructure.

---

## Documentation

| Doc | Topic |
|-----|-------|
| [Architecture](docs/architecture.md) | Component roles and deployment split |
| [Data model](docs/data-model.md) | Schema concepts |
| [Binance connectors](docs/binance-connectors.md) | Public REST/WS clients |
| [Market engine](docs/market-engine.md) | Feature / state / position pipeline |
| [Setup rules](docs/setup-rules.md) | Setup detection rules |
| [Risk model](docs/risk-model.md) | Invalidation, R:R, leverage |
| [Outcome tracking](docs/outcome-tracking.md) | MFE/MAE and frozen proposals |
| [API](docs/api.md) | HTTP/WS surface |
| [Deployment](docs/deployment.md) | Runtime guidance |
| [Limitations](docs/limitations.md) | Analytical caveats |
| [Roadmap](docs/roadmap.md) | Planned work |
| [Contributing](CONTRIBUTING.md) | Contribution guide |
| [Security](SECURITY.md) | Security policy |

---

## License

MIT — see [LICENSE](LICENSE).

---

## Disclaimer

Past evaluations do not predict future results. Confidence scores reflect **evidence coherence**, not calibrated probabilities of profit. Order-book liquidity can disappear. One-exchange (Binance) data does not represent the entire Bitcoin market. This tool is analytical only — use at your own risk.
