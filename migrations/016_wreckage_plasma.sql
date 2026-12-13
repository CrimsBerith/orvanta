BEGIN;

-- A2: wreckage now holds plasma too. Ships and defenses cost plasma, so a share of it is left in the
-- debris like metal and nanite. Existing fields keep their metal and nanite and start with no plasma.

ALTER TABLE wreckage_fields
  ADD COLUMN plasma_remaining BIGINT NOT NULL DEFAULT 0 CHECK (plasma_remaining >= 0),
  ADD COLUMN reserved_plasma BIGINT NOT NULL DEFAULT 0 CHECK (reserved_plasma >= 0);
ALTER TABLE wreckage_fields DROP CONSTRAINT wreckage_fields_check;
ALTER TABLE wreckage_fields ADD CONSTRAINT wreckage_fields_check
  CHECK (metal_remaining + nanite_remaining + plasma_remaining + reserved_metal + reserved_nanite + reserved_plasma > 0 OR status <> 'active');

ALTER TABLE wreckage_salvage_missions
  ADD COLUMN reserved_plasma BIGINT NOT NULL DEFAULT 0 CHECK (reserved_plasma >= 0);

ALTER TABLE wreckage_salvage_claims
  ADD COLUMN plasma BIGINT NOT NULL DEFAULT 0 CHECK (plasma >= 0);
ALTER TABLE wreckage_salvage_claims DROP CONSTRAINT wreckage_salvage_claims_open_nonempty;
ALTER TABLE wreckage_salvage_claims ADD CONSTRAINT wreckage_salvage_claims_open_nonempty
  CHECK (claimed_at IS NOT NULL OR metal + nanite + plasma > 0);

COMMIT;
