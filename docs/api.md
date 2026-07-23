# API

Base path: `/api/v1`

OpenAPI is served by the API (`/docs` when running) and attached to GitHub releases.

## Key endpoints

| Method | Path | Notes |
|--------|------|-------|
| GET | `/health` | Liveness summary |
| GET | `/health/collectors` | Collector stream health |
| GET | `/health/data-quality` | Quality score/state |
| GET | `/instruments` | Enabled instruments |
| GET | `/market-state/current` | Latest evaluation |
| GET | `/proposals/current` | Latest proposal or no_trade |
| GET | `/proposals/:id/evidence` | Supporting + contradicting |
| GET | `/outcomes/summary` | Aggregate outcomes |
| GET | `/market/candles` | Max 5000 points |
| WS | `/ws` | Live price, state, proposal, health |

Query params validated with Zod. Default page size 50, max 200.
