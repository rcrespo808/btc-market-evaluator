# Signal Registry

Versioned signal definitions live in `packages/market-engine/src/signal-registry.ts`.

## Implemented (v0.2) — Binance-native

Categories covered by `BINANCE_SIGNAL_DEFINITIONS`:

- **Structure** — swing structure, EMA trend, breakout acceptance, VWAP distance
- **Flow** — spot/futures aggression, spot/futures CVD, divergence interpretations
- **Liquidations** — velocity, imbalance, cascade / exhaustion proxies
- **Positioning** — funding, open interest change, basis
- **Book** — depth imbalance, spread, wall persistence, degradation (supporting evidence only)
- **Temperature / quality** — volatility and data-quality gates

Each definition includes `requiredInputs`, horizons, update frequency, maximum age, minimum history, and normalization style.

## Future adapters (listed, not implemented)

`FUTURE_SIGNAL_ADAPTERS`:

| Id | Intent |
|----|--------|
| `coinbase` | Spot BTC-USD trades/book for cross-exchange confirmation |
| `kraken` | Spot/perpetual venue divergence |
| `deribit` | Options IV, skew, put/call |
| `onchain` | Mempool fees, exchange netflows, UTXO age |
| `fred` | Macro series (rates, USD, liquidity proxies) |
| `cftc` | COT leveraged fund / dealer positioning |
| `etf` | Spot Bitcoin ETF flows and premium/discount |

These adapters are documented so the registry can expand without redesigning categories. They are **not** wired in v0.2 — see [docs/roadmap.md](roadmap.md).
