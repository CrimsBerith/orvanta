BEGIN;

-- Energy demand is fractional because each building's draw grows exponentially and the grid can
-- allocate partial power. Preserve those exact balances rather than coercing them into BIGINT.
ALTER TABLE planets
  ALTER COLUMN energy_balance TYPE NUMERIC(20,4)
  USING energy_balance::numeric;
ALTER TABLE planets
  ALTER COLUMN energy_balance SET DEFAULT 0;

COMMIT;
