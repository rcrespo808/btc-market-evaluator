# Binance Connectors

Public market data only. **No user API keys. No order placement.**

## Spot

- REST: klines, depth, exchangeInfo, serverTime, aggTrades
- WS: kline, aggTrade, bookTicker, depth

## Futures (USDⓈ-M)

- REST: klines, premiumIndex, fundingRate, openInterest, openInterestHist
- WS: kline, aggTrade, markPrice, depth, forceOrder (liquidations)

## Resilience

- Automatic reconnect + exponential backoff
- Heartbeat / pong handling
- Stream resubscription
- Duplicate protection
- Late-event detection
- Clock-drift monitoring vs server time
- Circuit breaker
- Graceful shutdown
- Structured logs + health metrics

## Local order book

Implements Binance’s documented snapshot + diff synchronization. Gaps trigger resync. Order-book features are supporting evidence only — they never independently trigger proposals.

## Limits

Rate-limit guidance is configuration-driven and reconciled with `exchangeInfo` where available. Do not hardcode undocumented limits.
