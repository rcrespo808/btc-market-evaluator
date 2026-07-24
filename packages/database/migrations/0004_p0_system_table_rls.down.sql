-- Rollback documentation for 0004_p0_system_table_rls.sql
-- NOT auto-applied by migrate.ts (*.down.sql is excluded).
-- Apply manually only when intentionally rolling back — this REOPENS public read/write
-- access to system market tables for anon/authenticated. Do not run in production.

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT unnest(ARRAY[
      'instruments',
      'candles',
      'raw_trades',
      'trade_flow_buckets',
      'funding_rates',
      'open_interest_snapshots',
      'liquidation_events',
      'derivatives_snapshots',
      'order_book_features',
      'market_levels',
      'feature_snapshots',
      'market_state_evaluations',
      'position_proposals',
      'evaluation_evidence',
      'evaluation_outcomes',
      'collector_health',
      'engine_versions',
      'market_snapshots',
      'liquidation_buckets'
    ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I DISABLE ROW LEVEL SECURITY', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO anon, authenticated', t);
  END LOOP;
END $$;

-- Also remove from schema_migrations if you applied the up migration:
-- DELETE FROM schema_migrations WHERE id = '0004_p0_system_table_rls.sql';
