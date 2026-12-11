-- Read-only post-restore assertions. Any failed invariant aborts the drill.
DO $$
DECLARE
  bad_count bigint;
BEGIN
  IF to_regclass('public.schema_migrations') IS NULL THEN
    RAISE EXCEPTION 'schema_migrations table is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version='011_runtime_readiness') THEN
    RAISE EXCEPTION 'Required migration 011_runtime_readiness is missing';
  END IF;
  IF to_regclass('public.planets') IS NOT NULL THEN
    SELECT count(*) INTO bad_count FROM planets
      WHERE metal < 0 OR crystal < 0 OR isotope < 0 OR data < 0;
    IF bad_count > 0 THEN RAISE EXCEPTION 'Found % planets with negative resources', bad_count; END IF;
  END IF;
  IF to_regclass('public.wallets') IS NOT NULL AND to_regclass('public.wallet_ledger') IS NOT NULL THEN
    SELECT count(*) INTO bad_count
      FROM wallets w
      WHERE w.balance < 0;
    IF bad_count > 0 THEN RAISE EXCEPTION 'Found % wallets with negative balances', bad_count; END IF;
  END IF;
  IF to_regclass('public.service_heartbeats') IS NULL THEN
    RAISE EXCEPTION 'service_heartbeats table is missing';
  END IF;
END $$;

SELECT 'restore_invariants_passed' AS result,
       (SELECT count(*) FROM schema_migrations) AS applied_migrations,
       (SELECT count(*) FROM users) AS restored_users,
       (SELECT count(*) FROM empires) AS restored_empires,
       (SELECT count(*) FROM planets) AS restored_planets;
