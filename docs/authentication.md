# Authentication

## Provider

**Supabase Auth** issues HS256 JWTs. The API verifies `Authorization: Bearer <access_token>` with `SUPABASE_JWT_SECRET` (`jose` / `jwtVerify`). The web app uses `@supabase/supabase-js` / SSR helpers with the **anon** key only.

## Endpoints that require auth

All of:

- `/api/v1/trades*`
- `/api/v1/trade-evaluations*`
- `/api/v1/notifications*`
- `/api/v1/notification-preferences*`
- `/api/v1/push-subscriptions*`

Public market, proposal, outcome, health, and instrument routes do **not** require a user.

WebSocket private channels (`trade_evaluation.updated`, `trade_alert.created`) require a verified user (`?token=`, auth message, or demo user id).

## Ownership

`user_id` on trade intents and notifications must match the JWT `sub`. Cross-user access returns **404** (no existence leak).

## RLS

Enable Supabase Row Level Security on user-owned tables so direct PostgREST access cannot bypass the API. The collector uses a trusted database role to evaluate and notify across users.

## Demo escape hatch

When `DEMO_MODE=true` only, header `x-demo-user-id: <uuid>` authenticates as that user for e2e tests. Disabled in live mode. Demo scenario private events use a fixed demo user id advertised by `GET /api/v1/demo/scenarios`.

## Secrets

| Secret | Where |
|--------|-------|
| `SUPABASE_JWT_SECRET` | API only |
| `SUPABASE_SERVICE_ROLE_KEY` | Ops / migrations if needed — never browser |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser (RLS-constrained) |
| Binance private API keys | **Not used** |
