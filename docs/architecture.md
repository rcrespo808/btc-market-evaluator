# Architecture

## Overview

BTC Market Evaluator separates durable market-data collection from request-serving surfaces.

| Component | Role | Runtime |
|-----------|------|---------|
| `apps/collector` | Binance public WS/REST ingestion, feature/state/position/outcome scheduling | Long-running Node process |
| `apps/api` | Versioned HTTP + WebSocket API | Request-oriented (Vercel-capable) |
| `apps/web` | Analytical dashboard | Next.js App Router |
| `packages/binance-connectors` | Spot/futures clients, normalizer, local order book | Library |
| `packages/market-engine` | Deterministic feature/state/position/outcome engines | Library |
| `packages/database` | Drizzle schema + SQL migrations | Library |
| `packages/config` | Zod-validated environment + engine thresholds | Library |
| `packages/shared-types` | Domain enums and Zod schemas | Library |
| `packages/ui` | Shared dark analytical UI primitives | Library |

## Data flow

1. Connectors normalize Binance events into a common envelope.
2. Collector persists candles, flow, funding, OI, liquidations, order-book features.
3. Engines compute versioned snapshots and evaluations into PostgreSQL.
4. API serves current + historical views; WS pushes live deltas.
5. Web renders state, evidence, proposals, and outcomes without recomputing history.

## Deployment split

- **Collector**: always a persistent service (VM, container, Railway, Fly, etc.).
- **API / Web**: may be serverless; must not host the Binance collector inside request handlers.

## Engine versioning

Every evaluation stores `engineVersion`. Outcome tracking never rewrites the original proposal with a newer engine.
