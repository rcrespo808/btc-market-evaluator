-- Ensure BTCUSDT spot and futures instruments exist (idempotent).
INSERT INTO instruments (
  exchange,
  symbol,
  base_asset,
  quote_asset,
  market_type,
  price_precision,
  quantity_precision
)
VALUES
  ('binance', 'BTCUSDT', 'BTC', 'USDT', 'spot', 2, 5),
  ('binance', 'BTCUSDT', 'BTC', 'USDT', 'futures', 1, 3)
ON CONFLICT (exchange, symbol, market_type) DO NOTHING;
