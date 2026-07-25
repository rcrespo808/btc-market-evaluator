-- P0 security hardening: close RLS exposure on system-owned market/engine tables
-- before production traffic hits Render + Supabase.
--
-- These tables are written exclusively by the collector/API via a trusted, direct
-- Postgres connection (DATABASE_URL, service/postgres role — bypasses RLS) and read
-- exclusively through the Fastify API (which enforces its own authorization). They
-- must never be reachable directly by the anon or authenticated PostgREST roles.
--
-- Strategy: ENABLE RLS with NO policies for anon/authenticated. Enabling RLS without
-- policies denies all access to every role except the table owner / roles with
-- BYPASSRLS (the direct DB connection used by the API and collector). We additionally
-- REVOKE the default table-level grants from anon/authenticated as defense-in-depth,
-- since RLS alone is sufficient but belt-and-suspenders costs nothing here.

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
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- REVOKE only when PostgREST roles exist (Supabase / auth shim). Skip quietly
    -- on bare Postgres so ENABLE RLS still applies.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
       AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
    END IF;
  END LOOP;
END $$;
