-- Initial schema for BTC Market Evaluator
-- Supabase-compatible plain SQL migration

CREATE TABLE IF NOT EXISTS instruments (
  id serial PRIMARY KEY,
  exchange text NOT NULL DEFAULT 'binance',
  symbol text NOT NULL,
  base_asset text NOT NULL,
  quote_asset text NOT NULL,
  market_type text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  price_precision integer NOT NULL DEFAULT 2,
  quantity_precision integer NOT NULL DEFAULT 5,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS instruments_exchange_symbol_market_uq
  ON instruments (exchange, symbol, market_type);

CREATE TABLE IF NOT EXISTS candles (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  interval text NOT NULL,
  open_time timestamptz NOT NULL,
  close_time timestamptz NOT NULL,
  open numeric(36,18) NOT NULL,
  high numeric(36,18) NOT NULL,
  low numeric(36,18) NOT NULL,
  close numeric(36,18) NOT NULL,
  base_volume numeric(36,18) NOT NULL,
  quote_volume numeric(36,18) NOT NULL,
  trade_count integer NOT NULL DEFAULT 0,
  taker_buy_base_volume numeric(36,18),
  taker_buy_quote_volume numeric(36,18),
  is_closed boolean NOT NULL DEFAULT false,
  source_version text NOT NULL DEFAULT '1',
  received_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS candles_instrument_interval_open_uq
  ON candles (instrument_id, interval, open_time);
CREATE INDEX IF NOT EXISTS candles_open_time_idx ON candles (open_time);
CREATE INDEX IF NOT EXISTS candles_instrument_interval_time_idx
  ON candles (instrument_id, interval, open_time);

CREATE TABLE IF NOT EXISTS raw_trades (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  aggregate_trade_id bigint NOT NULL,
  trade_time timestamptz NOT NULL,
  price numeric(36,18) NOT NULL,
  quantity numeric(36,18) NOT NULL,
  notional numeric(36,18) NOT NULL,
  buyer_maker boolean NOT NULL,
  aggressor_side text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  connection_id text NOT NULL,
  schema_version text NOT NULL DEFAULT '1'
);
CREATE UNIQUE INDEX IF NOT EXISTS raw_trades_instrument_agg_uq
  ON raw_trades (instrument_id, aggregate_trade_id);
CREATE INDEX IF NOT EXISTS raw_trades_trade_time_idx ON raw_trades (trade_time);

CREATE TABLE IF NOT EXISTS trade_flow_buckets (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  interval text NOT NULL,
  bucket_time timestamptz NOT NULL,
  open_price numeric(36,18),
  close_price numeric(36,18),
  buy_volume numeric(36,18) NOT NULL DEFAULT 0,
  sell_volume numeric(36,18) NOT NULL DEFAULT 0,
  delta numeric(36,18) NOT NULL DEFAULT 0,
  cumulative_delta numeric(36,18) NOT NULL DEFAULT 0,
  buy_trade_count integer NOT NULL DEFAULT 0,
  sell_trade_count integer NOT NULL DEFAULT 0,
  mean_trade_notional numeric(36,18),
  max_trade_notional numeric(36,18),
  large_buy_notional numeric(36,18) DEFAULT 0,
  large_sell_notional numeric(36,18) DEFAULT 0,
  trade_frequency numeric(36,18),
  trade_frequency_acceleration numeric(36,18),
  price_change numeric(36,18),
  price_impact_ratio numeric(36,18),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS trade_flow_instrument_interval_bucket_uq
  ON trade_flow_buckets (instrument_id, interval, bucket_time);
CREATE INDEX IF NOT EXISTS trade_flow_bucket_time_idx ON trade_flow_buckets (bucket_time);

CREATE TABLE IF NOT EXISTS funding_rates (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  funding_time timestamptz NOT NULL,
  funding_rate numeric(36,18) NOT NULL,
  mark_price numeric(36,18),
  next_funding_time timestamptz,
  funding_interval_hours integer DEFAULT 8,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS funding_rates_instrument_time_uq
  ON funding_rates (instrument_id, funding_time);
CREATE INDEX IF NOT EXISTS funding_rates_funding_time_idx ON funding_rates (funding_time);

CREATE TABLE IF NOT EXISTS open_interest_snapshots (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  observed_at timestamptz NOT NULL,
  open_interest numeric(36,18) NOT NULL,
  open_interest_notional numeric(36,18),
  last_price numeric(36,18),
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS oi_instrument_observed_uq
  ON open_interest_snapshots (instrument_id, observed_at);
CREATE INDEX IF NOT EXISTS oi_observed_at_idx ON open_interest_snapshots (observed_at);

CREATE TABLE IF NOT EXISTS liquidation_events (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  event_time timestamptz NOT NULL,
  side text NOT NULL,
  price numeric(36,18) NOT NULL,
  quantity numeric(36,18) NOT NULL,
  notional numeric(36,18) NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  connection_id text NOT NULL
);
CREATE INDEX IF NOT EXISTS liquidation_events_event_time_idx ON liquidation_events (event_time);

CREATE TABLE IF NOT EXISTS derivatives_snapshots (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  observed_at timestamptz NOT NULL,
  last_price numeric(36,18),
  mark_price numeric(36,18),
  index_price numeric(36,18),
  spot_price numeric(36,18),
  basis numeric(36,18),
  basis_bps numeric(36,18),
  open_interest numeric(36,18),
  open_interest_notional numeric(36,18),
  funding_rate numeric(36,18),
  next_funding_at timestamptz,
  long_liquidation_notional_1m numeric(36,18),
  short_liquidation_notional_1m numeric(36,18),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS derivatives_instrument_observed_uq
  ON derivatives_snapshots (instrument_id, observed_at);
CREATE INDEX IF NOT EXISTS derivatives_observed_at_idx ON derivatives_snapshots (observed_at);

CREATE TABLE IF NOT EXISTS order_book_features (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  observed_at timestamptz NOT NULL,
  best_bid numeric(36,18),
  best_ask numeric(36,18),
  spread numeric(36,18),
  spread_bps numeric(36,18),
  bid_depth_5_bps numeric(36,18),
  ask_depth_5_bps numeric(36,18),
  bid_depth_10_bps numeric(36,18),
  ask_depth_10_bps numeric(36,18),
  bid_depth_25_bps numeric(36,18),
  ask_depth_25_bps numeric(36,18),
  imbalance_5_bps numeric(36,18),
  imbalance_10_bps numeric(36,18),
  imbalance_25_bps numeric(36,18),
  nearest_large_bid numeric(36,18),
  nearest_large_ask numeric(36,18),
  bid_wall_persistence numeric(36,18),
  ask_wall_persistence numeric(36,18),
  book_pressure numeric(36,18),
  snapshot_quality numeric(36,18),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS ob_features_instrument_observed_uq
  ON order_book_features (instrument_id, observed_at);
CREATE INDEX IF NOT EXISTS ob_features_observed_at_idx ON order_book_features (observed_at);

CREATE TABLE IF NOT EXISTS market_levels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_id integer NOT NULL REFERENCES instruments(id),
  timeframe text NOT NULL,
  level_type text NOT NULL,
  price numeric(36,18) NOT NULL,
  strength numeric(36,18),
  touch_count integer NOT NULL DEFAULT 0,
  first_observed_at timestamptz NOT NULL,
  last_observed_at timestamptz NOT NULL,
  invalidated_at timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb,
  engine_version text NOT NULL
);

CREATE TABLE IF NOT EXISTS feature_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_id integer NOT NULL REFERENCES instruments(id),
  evaluated_at timestamptz NOT NULL,
  timeframe text NOT NULL,
  close numeric(36,18),
  atr numeric(36,18),
  atr_percentile numeric(36,18),
  realized_volatility numeric(36,18),
  realized_volatility_percentile numeric(36,18),
  rsi numeric(36,18),
  ema20 numeric(36,18),
  ema50 numeric(36,18),
  ema200 numeric(36,18),
  vwap numeric(36,18),
  volume_z_score numeric(36,18),
  delta numeric(36,18),
  delta_z_score numeric(36,18),
  cumulative_delta numeric(36,18),
  open_interest_change_percent numeric(36,18),
  open_interest_z_score numeric(36,18),
  funding_percentile numeric(36,18),
  basis_bps numeric(36,18),
  basis_percentile numeric(36,18),
  range_position numeric(36,18),
  body_to_range_ratio numeric(36,18),
  upper_wick_ratio numeric(36,18),
  lower_wick_ratio numeric(36,18),
  structure_state text,
  experimental_features jsonb DEFAULT '{}'::jsonb,
  feature_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS feature_snapshots_evaluated_at_idx ON feature_snapshots (evaluated_at);
CREATE INDEX IF NOT EXISTS feature_snapshots_instrument_tf_idx
  ON feature_snapshots (instrument_id, timeframe, evaluated_at);

CREATE TABLE IF NOT EXISTS market_state_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  instrument_id integer NOT NULL REFERENCES instruments(id),
  evaluated_at timestamptz NOT NULL,
  engine_version text NOT NULL,
  structural_regime text NOT NULL,
  tactical_condition text NOT NULL,
  positioning_state text NOT NULL,
  flow_state text NOT NULL,
  volatility_state text NOT NULL,
  liquidity_state text NOT NULL,
  tradeability text NOT NULL,
  structure_score integer NOT NULL,
  flow_score integer NOT NULL,
  pressure_score integer NOT NULL,
  temperature_score integer NOT NULL,
  confidence_score integer NOT NULL,
  confidence_band text NOT NULL,
  data_quality_score integer NOT NULL,
  summary text NOT NULL,
  dimensions jsonb DEFAULT '{}'::jsonb,
  scenarios jsonb DEFAULT '{}'::jsonb,
  trigger_reason text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mse_evaluated_at_idx ON market_state_evaluations (evaluated_at);
CREATE INDEX IF NOT EXISTS mse_instrument_evaluated_idx
  ON market_state_evaluations (instrument_id, evaluated_at);

CREATE TABLE IF NOT EXISTS position_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  market_state_evaluation_id uuid NOT NULL REFERENCES market_state_evaluations(id),
  direction text NOT NULL,
  status text NOT NULL,
  setup_type text NOT NULL,
  entry_type text,
  activation_condition text,
  entry_min numeric(36,18),
  entry_max numeric(36,18),
  invalidation_price numeric(36,18),
  invalidation_condition text,
  target1 numeric(36,18),
  target2 numeric(36,18),
  target3 numeric(36,18),
  expected_reward_risk numeric(36,18),
  maximum_suggested_leverage text NOT NULL,
  risk_classification text NOT NULL,
  confidence_score integer NOT NULL,
  confidence_band text NOT NULL,
  alternative_scenario text,
  abstention_reason text,
  time_horizon text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);
CREATE INDEX IF NOT EXISTS proposals_created_at_idx ON position_proposals (created_at);

CREATE TABLE IF NOT EXISTS evaluation_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid REFERENCES position_proposals(id),
  market_state_evaluation_id uuid NOT NULL REFERENCES market_state_evaluations(id),
  category text NOT NULL,
  timeframe text NOT NULL,
  signal text NOT NULL,
  raw_value text,
  normalized_score numeric(36,18),
  weight numeric(36,18),
  contribution numeric(36,18),
  supports_proposal boolean NOT NULL,
  explanation text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS evaluation_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid NOT NULL REFERENCES position_proposals(id),
  measured_at timestamptz NOT NULL,
  entry_touched boolean NOT NULL DEFAULT false,
  entry_touched_at timestamptz,
  invalidation_touched boolean NOT NULL DEFAULT false,
  invalidation_touched_at timestamptz,
  target1_touched boolean NOT NULL DEFAULT false,
  target1_touched_at timestamptz,
  target2_touched boolean NOT NULL DEFAULT false,
  target2_touched_at timestamptz,
  target3_touched boolean NOT NULL DEFAULT false,
  target3_touched_at timestamptz,
  maximum_favorable_excursion numeric(36,18),
  maximum_adverse_excursion numeric(36,18),
  outcome text NOT NULL,
  time_to_resolution_seconds integer,
  outcome_engine_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS collector_health (
  id serial PRIMARY KEY,
  connector text NOT NULL,
  stream text NOT NULL,
  status text NOT NULL,
  last_event_at timestamptz,
  last_successful_write_at timestamptz,
  reconnect_count integer NOT NULL DEFAULT 0,
  duplicate_count integer NOT NULL DEFAULT 0,
  late_event_count integer NOT NULL DEFAULT 0,
  gap_count integer NOT NULL DEFAULT 0,
  clock_drift_ms integer,
  error_message text,
  metadata jsonb DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS collector_health_connector_stream_uq
  ON collector_health (connector, stream);

CREATE TABLE IF NOT EXISTS engine_versions (
  id serial PRIMARY KEY,
  engine_name text NOT NULL,
  version text NOT NULL,
  configuration jsonb DEFAULT '{}'::jsonb,
  git_commit_sha text,
  activated_at timestamptz NOT NULL DEFAULT now(),
  retired_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed BTCUSDT instruments
INSERT INTO instruments (exchange, symbol, base_asset, quote_asset, market_type, price_precision, quantity_precision)
VALUES
  ('binance', 'BTCUSDT', 'BTC', 'USDT', 'spot', 2, 5),
  ('binance', 'BTCUSDT', 'BTC', 'USDT', 'futures', 1, 3)
ON CONFLICT DO NOTHING;

INSERT INTO engine_versions (engine_name, version, configuration)
VALUES
  ('feature', '0.1.0', '{"note":"initial feature engine"}'::jsonb),
  ('state', '0.1.0', '{"note":"initial state engine"}'::jsonb),
  ('position', '0.1.0', '{"note":"initial position evaluator","maxLeverage":5}'::jsonb),
  ('outcome', '0.1.0', '{"note":"initial outcome engine"}'::jsonb)
ON CONFLICT DO NOTHING;
