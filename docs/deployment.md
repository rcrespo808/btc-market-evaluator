# Deployment

## Local

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres
pnpm db:migrate
pnpm dev
```

## Docker Compose

```bash
docker compose up --build
```

## Production sketch

1. Provision managed PostgreSQL
2. Set `DATABASE_URL` / `DIRECT_URL`
3. Run migrations: `pnpm db:migrate`
4. Deploy **collector** as a persistent service (`DEMO_MODE=false`)
5. Deploy **api** (container or Node host; Vercel-compatible)
6. Deploy **web** (Vercel or container) with `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL`
7. Never expose database credentials to the browser

## Collector readiness

Requires active streams, recent valid events, DB connectivity, acceptable clock drift, synchronized order book.
