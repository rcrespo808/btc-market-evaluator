# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 0.2.x   | Yes |
| 0.1.x   | Security fixes on a best-effort basis |

## Reporting a vulnerability

Please report security issues privately via GitHub Security Advisories on this repository, or email the maintainers listed in the repository profile.

Do **not** open a public issue for vulnerabilities that could expose data or enable abuse of the public API.

Include:

- Description and impact
- Reproduction steps
- Affected commit / version
- Suggested remediation if known

We aim to acknowledge reports within 7 days.

## Scope notes (v0.2)

- Uses **public** Binance market data only
- Does **not** store or accept private Binance API keys, sub-accounts, or trading credentials
- Does **not** place orders or execute trades
- User identity via **Supabase Auth** (JWT verified by the API with `SUPABASE_JWT_SECRET`)
- Trade intents, evaluations, notifications, and push subscriptions are **user-owned**; API enforces ownership; enable **RLS** on Supabase for defense in depth
- Service-role and database credentials must never ship to the browser
- Input validation and rate limits on the API
- Secret scanning / Dependabot enabled
- Avoid logging PII, JWTs, or VAPID private keys
- `DEMO_MODE` and `x-demo-user-id` are development/test escape hatches — disable in production

## Secret scanning

Enable GitHub secret scanning and push protection on forks. Never commit `.env` files.
