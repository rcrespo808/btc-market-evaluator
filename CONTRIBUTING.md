# Contributing

Thanks for contributing to BTC Market Evaluator.

## Principles

- Analytical instrument, not a signal casino
- Prefer `no_trade` over weak setups
- Never add trade execution or private Binance account access
- Keep engines deterministic and versioned
- Include contradictory evidence
- Tests for every calculation change

## Setup

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres
pnpm db:migrate
pnpm dev
```

## Pull requests

1. Branch from `main`
2. Keep PRs focused
3. Add/update Vitest coverage for engine changes
4. Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`
5. Do not commit secrets, `.env`, or production credentials

## Code style

- Strict TypeScript
- Small focused modules
- Pure functions for market math
- Thresholds in versioned config (`@bme/config` / engine versions table)
- Decimal-safe handling for persisted financial values

## Security

See [SECURITY.md](SECURITY.md). Never open issues containing live credentials.
