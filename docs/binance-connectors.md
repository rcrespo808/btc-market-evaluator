# Binance Connectors

Public market data only. **No user API keys. No order placement. No private account endpoints.**

## Spot

- REST: klines, depth, exchangeInfo, serverTime, aggTrades
- WS: kline, aggTrade, bookTicker, depth

## Futures (USDⓈ-M)

- REST: klines, premiumIndex, fundingRate, openInterest, openInterestHist
- WS: kline, aggTrade, markPrice, depth, forceOrder (liquidations)

## Streams wired in the v0.2 collector

The long-running collector (`apps/collector`) uses `@bme/binance-connectors` WebSocket clients for:

| Stream | Market | Use |
|--------|--------|-----|
| `aggTrade` | Spot | Spot aggression, CVD, flow buckets |
| `aggTrade` | Futures | Futures aggression, CVD, divergence |
| `depth` + REST snapshot | Spot & futures | Local order book sync + compact features |
| `forceOrder` | Futures | Liquidation events + buckets |
| `markPrice` | Futures | Mark / funding hints |
| REST polls | Both | Candles, OI, funding/premium reconciliation |

Normalized events become `EventEnvelope` messages on the in-process event bus before aggregation and persistence.

## Resilience

- Automatic reconnect + exponential backoff with jitter
- Heartbeat / pong handling
- Stream resubscription
- Duplicate protection
- Late-event / out-of-order handling
- Clock-drift monitoring vs server time
- Sequence-gap detection → order-book rebuild
- Graceful shutdown
- Structured logs + health metrics (`GET /metrics` on the collector)

On reconnect: reconcile recent candles, rebuild books, mark affected windows degraded, resume aggregations. Missing events are never silently fabricated.

## Local order book

Implements Binance’s documented snapshot + diff synchronization for **spot BTCUSDT** and **futures BTCUSDT** separately. Gaps trigger resync. Order-book features are supporting evidence only — they never independently trigger proposals or trade alerts.

## Limits

Rate-limit guidance is configuration-driven and reconciled with `exchangeInfo` where available. Do not hardcode undocumented limits.
