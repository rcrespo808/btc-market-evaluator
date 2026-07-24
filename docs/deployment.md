# Deployment

## Local (Docker Postgres)

```bash
pnpm install
cp .env.example .env
docker compose up -d postgres
pnpm db:migrate
pnpm dev
```

## Supabase (recommended for staging/production)

1. Restore or create a Supabase project (Postgres + Auth).
2. Set pooler `DATABASE_URL` and direct `DIRECT_URL` in `.env` (see `.env.example`).
3. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_JWT_SECRET` (and public `NEXT_PUBLIC_*` counterparts for the web app).
4. Never commit the **service role** key; use it only for trusted server/ops tasks.
5. Run migrations: `pnpm db:migrate` (prefer `DIRECT_URL` for DDL).
6. Enable Auth providers (email / magic link) in the Supabase dashboard.
7. Apply RLS policies for user-owned tables (`trade_intents`, notifications, push subscriptions).

## Docker Compose

```bash
docker compose up --build
```

## Production sketch

1. Provision Supabase Postgres (+ Auth)
2. Set `DATABASE_URL` / `DIRECT_URL` / Supabase Auth env vars
3. Generate VAPID keys for Web Push (`npx web-push generate-vapid-keys`) and set `VAPID_*` / `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
4. Run migrations: `pnpm db:migrate`
5. Deploy **collector** as a persistent service (`DEMO_MODE=false`)
6. Deploy **api** (container or Node host; Vercel-compatible) with JWT secret configured
7. Deploy **web** with `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_WS_URL`, Supabase public keys
8. Never expose database or service-role credentials to the browser
9. Keep `DEMO_MODE=false` in production so fixtures cannot mix with live data

## Key environment variables

| Variable | Purpose |
|----------|---------|
| `DEMO_MODE` | Fixtures + demo scenario playback (never in prod) |
| `DATABASE_URL` / `DIRECT_URL` | Supabase pooler / direct Postgres |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_JWT_SECRET` | Auth + JWT verify |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser Supabase client |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | Web Push |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Browser push subscribe |
| `BINANCE_*_REST_URL` / `*_WS_URL` | Public endpoints only (no API keys) |
| `API_PORT` / `COLLECTOR_PORT` | Service ports |
| `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_WS_URL` | Web → API |
| `NEXT_PUBLIC_DEMO_MODE` | Web demo banner (client label only) |

No private Binance API keys are required or accepted for core functionality.

## Collector readiness and metrics

Requires active streams, recent valid events, DB connectivity, acceptable clock drift, synchronized order books.

Observability:

- `GET http://collector:3002/live` — process alive
- `GET http://collector:3002/ready` — streams + DB ready
- `GET http://collector:3002/metrics` — counters (trades received, liquidations, book rebuilds, gaps, evaluations, notification dedupe, etc.)

See [docs/architecture.md](architecture.md) for the metrics list.

## Rollback

- Application: redeploy previous image / commit
- Schema: apply `0002_v0_2_realtime.down.sql` only with a backup; prefer forward-fix migrations in production
