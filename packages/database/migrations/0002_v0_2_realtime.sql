-- v0.2.0 realtime trade evaluator schema
-- Adds market snapshots, liquidation buckets, trade intents/evaluations, notifications.
-- Idempotent where practical (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS).

-- ---------------------------------------------------------------------------
-- market_snapshots
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS market_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluated_at timestamptz NOT NULL,
  spot_trade_data_at timestamptz,
  futures_trade_data_at timestamptz,
  spot_book_data_at timestamptz,
  futures_book_data_at timestamptz,
  candle_data_at timestamptz,
  open_interest_data_at timestamptz,
  funding_data_at timestamptz,
  mark_price_data_at timestamptz,
  data_quality_score integer,
  data_quality_state text,
  engine_version text,
  feature_version text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS market_snapshots_evaluated_at_idx
  ON market_snapshots (evaluated_at);
CREATE INDEX IF NOT EXISTS market_snapshots_created_at_idx
  ON market_snapshots (created_at);

-- ---------------------------------------------------------------------------
-- liquidation_buckets
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS liquidation_buckets (
  id serial PRIMARY KEY,
  instrument_id integer NOT NULL REFERENCES instruments(id),
  interval text NOT NULL,
  bucket_time timestamptz NOT NULL,
  long_liquidation_notional numeric(36,18) NOT NULL DEFAULT 0,
  short_liquidation_notional numeric(36,18) NOT NULL DEFAULT 0,
  liquidation_count integer NOT NULL DEFAULT 0,
  liquidation_velocity numeric(36,18),
  liquidation_acceleration numeric(36,18),
  rolling_percentile numeric(36,18),
  long_short_imbalance numeric(36,18),
  cascade_intensity numeric(36,18),
  distance_from_price numeric(36,18),
  price_recovery numeric(36,18),
  oi_reduction numeric(36,18),
  exhaustion_score numeric(36,18),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS liquidation_buckets_instrument_interval_bucket_uq
  ON liquidation_buckets (instrument_id, interval, bucket_time);
CREATE INDEX IF NOT EXISTS liquidation_buckets_bucket_time_idx
  ON liquidation_buckets (bucket_time);

-- ---------------------------------------------------------------------------
-- ALTER existing tables
-- ---------------------------------------------------------------------------
ALTER TABLE trade_flow_buckets
  ADD COLUMN IF NOT EXISTS buy_notional numeric(36,18) DEFAULT 0;
ALTER TABLE trade_flow_buckets
  ADD COLUMN IF NOT EXISTS sell_notional numeric(36,18) DEFAULT 0;

ALTER TABLE order_book_features
  ADD COLUMN IF NOT EXISTS book_slope numeric(36,18);
ALTER TABLE order_book_features
  ADD COLUMN IF NOT EXISTS liquidity_added numeric(36,18);
ALTER TABLE order_book_features
  ADD COLUMN IF NOT EXISTS liquidity_removed numeric(36,18);
ALTER TABLE order_book_features
  ADD COLUMN IF NOT EXISTS rapid_wall_cancellation numeric(36,18);
ALTER TABLE order_book_features
  ADD COLUMN IF NOT EXISTS book_degradation numeric(36,18);

ALTER TABLE market_state_evaluations
  ADD COLUMN IF NOT EXISTS market_snapshot_id uuid REFERENCES market_snapshots(id);
CREATE INDEX IF NOT EXISTS mse_market_snapshot_idx
  ON market_state_evaluations (market_snapshot_id);

-- ---------------------------------------------------------------------------
-- trade_intents
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trade_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  instrument text NOT NULL DEFAULT 'BTCUSDT',
  market_type text NOT NULL DEFAULT 'spot'
    CHECK (market_type IN ('spot', 'perpetual')),
  direction text NOT NULL,
  status text NOT NULL DEFAULT 'idea'
    CHECK (status IN ('idea', 'planned', 'entered')),
  lifecycle_state text NOT NULL DEFAULT 'draft',
  entry_type text,
  entry_price numeric(36,18),
  entry_min numeric(36,18),
  entry_max numeric(36,18),
  stop_price numeric(36,18),
  targets jsonb DEFAULT '[]'::jsonb,
  timeframe text,
  leverage numeric(36,18),
  position_notional numeric(36,18),
  collateral numeric(36,18),
  liquidation_price numeric(36,18),
  margin_mode text,
  actual_entry_price numeric(36,18),
  opened_at timestamptz,
  closed_at timestamptz,
  thesis text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_intents_user_id_idx ON trade_intents (user_id);
CREATE INDEX IF NOT EXISTS trade_intents_lifecycle_state_idx ON trade_intents (lifecycle_state);
CREATE INDEX IF NOT EXISTS trade_intents_created_at_idx ON trade_intents (created_at);

-- ---------------------------------------------------------------------------
-- trade_evaluations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trade_evaluations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_intent_id uuid NOT NULL REFERENCES trade_intents(id) ON DELETE CASCADE,
  market_snapshot_id uuid REFERENCES market_snapshots(id),
  evaluated_at timestamptz NOT NULL,
  engine_version text NOT NULL,
  verdict text NOT NULL,
  overall_score integer NOT NULL,
  structural_score integer,
  entry_score integer,
  stop_score integer,
  target_score integer,
  flow_score integer,
  positioning_score integer,
  timing_score integer,
  risk_score integer,
  activation_state text,
  expected_reward_risk numeric(36,18),
  invalidation_distance_atr numeric(36,18),
  liquidation_distance_atr numeric(36,18),
  recommended_action text,
  summary text,
  target_evaluations jsonb DEFAULT '[]'::jsonb,
  dimension_details jsonb DEFAULT '{}'::jsonb,
  previous_overall_score integer,
  previous_verdict text,
  triggering_event text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_evaluations_intent_evaluated_idx
  ON trade_evaluations (trade_intent_id, evaluated_at);
CREATE INDEX IF NOT EXISTS trade_evaluations_evaluated_at_idx
  ON trade_evaluations (evaluated_at);
CREATE INDEX IF NOT EXISTS trade_evaluations_market_snapshot_idx
  ON trade_evaluations (market_snapshot_id);

-- ---------------------------------------------------------------------------
-- trade_evaluation_evidence
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trade_evaluation_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_evaluation_id uuid NOT NULL REFERENCES trade_evaluations(id) ON DELETE CASCADE,
  category text NOT NULL,
  timeframe text,
  signal text NOT NULL,
  raw_value text,
  normalized_score numeric(36,18),
  weight numeric(36,18),
  contribution numeric(36,18),
  supports_trade boolean NOT NULL DEFAULT false,
  evidence_group text
    CHECK (evidence_group IS NULL OR evidence_group IN ('supports', 'weakens', 'invalidates', 'still_required')),
  explanation text,
  source_timestamp timestamptz,
  stale boolean NOT NULL DEFAULT false,
  quality_score numeric(36,18),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_evaluation_evidence_eval_idx
  ON trade_evaluation_evidence (trade_evaluation_id);

-- ---------------------------------------------------------------------------
-- trade_evaluation_transitions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trade_evaluation_transitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trade_intent_id uuid NOT NULL REFERENCES trade_intents(id) ON DELETE CASCADE,
  from_evaluation_id uuid REFERENCES trade_evaluations(id),
  to_evaluation_id uuid NOT NULL REFERENCES trade_evaluations(id),
  previous_overall_score integer,
  new_overall_score integer,
  previous_verdict text,
  new_verdict text,
  previous_lifecycle text,
  new_lifecycle text,
  changed_dimensions jsonb DEFAULT '[]'::jsonb,
  change_reasons jsonb DEFAULT '[]'::jsonb,
  triggering_event text,
  market_snapshot_id uuid REFERENCES market_snapshots(id),
  engine_version text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS trade_evaluation_transitions_intent_idx
  ON trade_evaluation_transitions (trade_intent_id, created_at);

-- ---------------------------------------------------------------------------
-- trade_notifications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS trade_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  trade_intent_id uuid NOT NULL REFERENCES trade_intents(id) ON DELETE CASCADE,
  trade_evaluation_id uuid REFERENCES trade_evaluations(id),
  type text NOT NULL,
  severity text NOT NULL DEFAULT 'info',
  title text NOT NULL,
  message text NOT NULL,
  previous_state text,
  current_state text,
  evidence_summary jsonb DEFAULT '{}'::jsonb,
  deduplication_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  acknowledged_at timestamptz,
  read_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS trade_notifications_user_dedup_active_uq
  ON trade_notifications (user_id, deduplication_key)
  WHERE acknowledged_at IS NULL AND deduplication_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS trade_notifications_user_read_created_idx
  ON trade_notifications (user_id, read_at, created_at);
CREATE INDEX IF NOT EXISTS trade_notifications_created_at_idx
  ON trade_notifications (created_at);

-- ---------------------------------------------------------------------------
-- notification_preferences
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  global_enabled boolean NOT NULL DEFAULT true,
  quiet_hours_start integer,
  quiet_hours_end integer,
  quiet_hours_tz text,
  per_type jsonb NOT NULL DEFAULT '{}'::jsonb,
  web_push_enabled boolean NOT NULL DEFAULT false,
  min_score_change integer NOT NULL DEFAULT 5,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS notification_preferences_user_uq
  ON notification_preferences (user_id);

-- ---------------------------------------------------------------------------
-- push_subscriptions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  endpoint text NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS push_subscriptions_endpoint_uq
  ON push_subscriptions (endpoint);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx
  ON push_subscriptions (user_id);

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
ALTER TABLE trade_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_evaluation_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_evaluation_transitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE trade_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

-- trade_intents: direct user_id ownership
DROP POLICY IF EXISTS trade_intents_own ON trade_intents;
CREATE POLICY trade_intents_own ON trade_intents
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- trade_evaluations: via trade_intents
DROP POLICY IF EXISTS trade_evaluations_own ON trade_evaluations;
CREATE POLICY trade_evaluations_own ON trade_evaluations
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM trade_intents ti
      WHERE ti.id = trade_intent_id AND ti.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM trade_intents ti
      WHERE ti.id = trade_intent_id AND ti.user_id = auth.uid()
    )
  );

-- trade_evaluation_evidence: via trade_evaluations -> trade_intents
DROP POLICY IF EXISTS trade_evaluation_evidence_own ON trade_evaluation_evidence;
CREATE POLICY trade_evaluation_evidence_own ON trade_evaluation_evidence
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM trade_evaluations te
      JOIN trade_intents ti ON ti.id = te.trade_intent_id
      WHERE te.id = trade_evaluation_id AND ti.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM trade_evaluations te
      JOIN trade_intents ti ON ti.id = te.trade_intent_id
      WHERE te.id = trade_evaluation_id AND ti.user_id = auth.uid()
    )
  );

-- trade_evaluation_transitions: via trade_intents
DROP POLICY IF EXISTS trade_evaluation_transitions_own ON trade_evaluation_transitions;
CREATE POLICY trade_evaluation_transitions_own ON trade_evaluation_transitions
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM trade_intents ti
      WHERE ti.id = trade_intent_id AND ti.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM trade_intents ti
      WHERE ti.id = trade_intent_id AND ti.user_id = auth.uid()
    )
  );

-- trade_notifications: direct user_id ownership
DROP POLICY IF EXISTS trade_notifications_own ON trade_notifications;
CREATE POLICY trade_notifications_own ON trade_notifications
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- notification_preferences: direct user_id ownership
DROP POLICY IF EXISTS notification_preferences_own ON notification_preferences;
CREATE POLICY notification_preferences_own ON notification_preferences
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- push_subscriptions: direct user_id ownership
DROP POLICY IF EXISTS push_subscriptions_own ON push_subscriptions;
CREATE POLICY push_subscriptions_own ON push_subscriptions
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);
