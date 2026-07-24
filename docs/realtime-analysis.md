# Realtime Analysis

v0.2 turns the collector into an event-driven pipeline and pushes updates to the web over WebSockets.

## Pipeline

1. Binance WS/REST → `@bme/binance-connectors` normalizers
2. `EventEnvelope` on the in-process `EventBus`
3. `RollingState` + flow / liquidation aggregators
4. Persist buckets and compact features
5. Debounced / throttled `evaluateMarket` and `evaluateActiveTrades`
6. Insert immutable evaluation rows + `market_snapshots`
7. `pg_notify` → API `RealtimeHub` → client WebSocket

## Spot vs futures flow

| Signal | Meaning |
|--------|---------|
| Spot aggression / CVD | Cash-market buy/sell pressure |
| Futures aggression / CVD | Perpetual-market pressure (includes leverage / hedging) |
| `spot_led` | Spot moves first; futures lag or follow |
| `futures_led` | Futures push price without spot confirmation (often fragile) |
| `confirmed` | Spot and futures agree |
| `divergent` | Conflicting pressure |
| `long_liquidation` / `short_covering` | Liquidation-driven interpretations |

Futures-led spikes without spot confirmation are treated cautiously (e.g. false breakout demos). Spot-led reclaims with later futures confirmation strengthen bullish structure readings.

## Stale data

`EngineThresholds.maxDataAgeMs` defines freshness budgets for trades, books, candles, OI, funding, and mark price. When streams exceed those budgets:

- Data-quality score/state degrade (`degraded` → `poor` → `unusable`)
- Market tradeability may become `insufficient_data`
- Actionable notifications are suppressed
- WS clients receive `data_quality.updated` and should show degraded UI

Never invent missing ticks to fill gaps.

## Demo playback

With `DEMO_MODE=true`, `POST /api/v1/demo/scenarios/:id/play` drives the hub with timed `RealtimeMessage` sequences (spot-led reclaim, liquidation cascade, trade lifecycle, poor data quality, etc.). Nothing is written to production tables. The web owns the visible “Demo” label; the API only sets `demo: true` on envelopes.
