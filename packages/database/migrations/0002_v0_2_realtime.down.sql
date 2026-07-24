-- Rollback documentation for 0002_v0_2_realtime.sql
-- NOT auto-applied by migrate.ts (*.down.sql is excluded).
-- Apply manually only when intentionally rolling back v0.2 schema.

DROP POLICY IF EXISTS push_subscriptions_own ON push_subscriptions;
DROP POLICY IF EXISTS notification_preferences_own ON notification_preferences;
DROP POLICY IF EXISTS trade_notifications_own ON trade_notifications;
DROP POLICY IF EXISTS trade_evaluation_transitions_own ON trade_evaluation_transitions;
DROP POLICY IF EXISTS trade_evaluation_evidence_own ON trade_evaluation_evidence;
DROP POLICY IF EXISTS trade_evaluations_own ON trade_evaluations;
DROP POLICY IF EXISTS trade_intents_own ON trade_intents;

DROP TABLE IF EXISTS push_subscriptions;
DROP TABLE IF EXISTS notification_preferences;
DROP TABLE IF EXISTS trade_notifications;
DROP TABLE IF EXISTS trade_evaluation_transitions;
DROP TABLE IF EXISTS trade_evaluation_evidence;
DROP TABLE IF EXISTS trade_evaluations;
DROP TABLE IF EXISTS trade_intents;

ALTER TABLE market_state_evaluations DROP COLUMN IF EXISTS market_snapshot_id;

ALTER TABLE order_book_features DROP COLUMN IF EXISTS book_degradation;
ALTER TABLE order_book_features DROP COLUMN IF EXISTS rapid_wall_cancellation;
ALTER TABLE order_book_features DROP COLUMN IF EXISTS liquidity_removed;
ALTER TABLE order_book_features DROP COLUMN IF EXISTS liquidity_added;
ALTER TABLE order_book_features DROP COLUMN IF EXISTS book_slope;

ALTER TABLE trade_flow_buckets DROP COLUMN IF EXISTS sell_notional;
ALTER TABLE trade_flow_buckets DROP COLUMN IF EXISTS buy_notional;

DROP TABLE IF EXISTS liquidation_buckets;
DROP TABLE IF EXISTS market_snapshots;

-- Also remove from schema_migrations if you applied the up migration:
-- DELETE FROM schema_migrations WHERE id = '0002_v0_2_realtime.sql';
