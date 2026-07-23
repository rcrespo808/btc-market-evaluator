# BTC Market Evaluator

Bitcoin-only market analysis platform. Collects public Binance data, computes explainable market-state indicators, evaluates long / short / no-trade proposals, and presents results on an analytical dashboard.

> **This software does not execute trades, access exchange accounts, or provide personalized financial advice.**

## Features (v0.1.0)

- Spot + USDⓈ-M perpetual `BTCUSDT` public data collection
- Structure / Flow / Pressure / Temperature dimensions
- Deterministic, versioned market engines
- Long, short, conditional, and **no-trade** outcomes with evidence
- Structural invalidation and risk-aware leverage guidance (max 5x analytical)
- Historical evaluation outcome tracking
- Demo mode with recorded fixtures (no Binance required)

![Dashboard demo](docs/screenshots/dashboard-demo.png)

## Architecture

```text
Binance public REST/WS → Collector → PostgreSQL → Feature/State/Position/Outcome engines
                                                      ↓
                                              Fastify API + WS → Next.js dashboard
```

The collector is a **long-running** service. Web and API may deploy to serverless platforms; the collector must not.

## Quick start

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres
pnpm db:migrate
pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:3001
- Collector health: http://localhost:3002

Docker-only:

```bash
docker compose up --build
```

## Environment

See [`.env.example`](.env.example). Required for live mode: `DATABASE_URL`. No Binance API keys are needed for core functionality.

Set `DEMO_MODE=true` (default in example) to use fixtures without connecting to Binance.

## Development commands

| Command | Purpose |
|---------|---------|
| `pnpm dev` | Start all apps |
| `pnpm build` | Build all packages |
| `pnpm test` | Unit + integration tests |
| `pnpm typecheck` | Strict TypeScript |
| `pnpm db:migrate` | Apply SQL migrations |
| `pnpm backfill:candles` | Historical candle backfill |

## Documentation

- [Architecture](docs/architecture.md)
- [Data model](docs/data-model.md)
- [Binance connectors](docs/binance-connectors.md)
- [Market engine](docs/market-engine.md)
- [Setup rules](docs/setup-rules.md)
- [Risk model](docs/risk-model.md)
- [Outcome tracking](docs/outcome-tracking.md)
- [API](docs/api.md)
- [Deployment](docs/deployment.md)
- [Limitations](docs/limitations.md)

## License

MIT — see [LICENSE](LICENSE).

## Disclaimer

Past evaluations do not predict future results. Scores are not calibrated probabilities of profit. Order-book liquidity can disappear. One-exchange data does not represent the entire Bitcoin market. Use at your own risk.
