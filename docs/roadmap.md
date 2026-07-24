# Roadmap

## v0.1.0 (shipped)

- Monorepo foundation, collectors, engines, API, dashboard, demo mode

## v0.2.0 (current)

- Real-time Binance WS ingestion (spot/futures trades, depth, liquidations)
- Spot vs futures flow divergence
- Incremental market evaluation + market snapshots
- Authenticated user trade intents and trade-strength evaluation
- In-app + Web Push notifications with throttling/dedupe
- Supabase Auth + Postgres
- Deterministic demo scenario playback

## Deferred (from plan §47)

Explicitly deferred to future releases:

| Item | Notes |
|------|-------|
| Coinbase connector | Cross-exchange spot confirmation |
| Kraken connector | Venue divergence |
| Cross-exchange consensus | Multi-venue agreement layer |
| Deribit options | Options category signals |
| Implied volatility | Options-derived |
| Options skew | Options-derived |
| Bitcoin on-chain signals | Node / exchange flows / UTXO |
| Mempool signals | Fee pressure |
| FRED macro data | Rates / USD / liquidity proxies |
| CFTC positioning | COT reports |
| ETF flow data | Spot ETF flows / premium |
| Email notifications | Alternate alert channel |
| Telegram notifications | Alternate alert channel |
| Discord notifications | Alternate alert channel |
| Native mobile push | Beyond Web Push |
| Automated execution | Out of product scope |
| Private Binance account integration | Out of product scope |
| AI-generated discretionary calls | Out of product scope |
| Calibrated profit probabilities | Needs out-of-sample history |

Additional engineering deferrals:

- Partitioned ultra-high-volume trade tables at scale
- Redis caching layer (only if measured need)
- Kafka / Redis Streams / NATS as event transport (in-process bus is sufficient for v0.2)
- Additional setup families beyond the initial five
