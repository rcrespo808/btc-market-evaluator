# Limitations

- Binance data may contain outages or delays; stale streams degrade data quality and block actionable conclusions
- Displayed order-book liquidity can disappear or be spoofed
- Funding is not a reversal signal by itself
- Open-interest interpretations are hypotheses
- Liquidation streams may not represent every venue or every forced close
- One-exchange data does not represent the entire Bitcoin market
- Market confidence and trade-strength scores are **not** calibrated probabilities of profit
- Historical performance does not guarantee future performance
- The software does not execute trades
- The software is not personalized financial advice
- Binance historical retention limits apply; unavailable history is not fabricated
- Demo mode fixtures and scenario playback must never be mixed with production data (`DEMO_MODE=false` in prod)
- Cross-exchange, options, on-chain, macro, and social signals are **not** implemented (see roadmap)
- Email / Telegram / Discord / native mobile push channels are not implemented (in-app + Web Push only)
- Web Push requires correctly configured VAPID keys and user permission
- Auth depends on Supabase JWT verification; misconfigured secrets disable authenticated routes
