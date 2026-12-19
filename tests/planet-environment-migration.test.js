import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/044_planet_environments.sql', import.meta.url), 'utf8');

test('planet environment migration adds bounded deterministic columns without touching stock', () => {
  for (const column of ['gravity_milli_g','atmosphere_type','toxicity_index','usable_area_pct','metal_affinity_bp','nanite_affinity_bp','plasma_affinity_bp','data_affinity_bp']) {
    assert.match(migration, new RegExp('ADD COLUMN IF NOT EXISTS '+column));
  }
  assert.match(migration, /UPDATE planets p[\s\S]*SET gravity_milli_g=r\.gravity_milli_g[\s\S]*WHERE p\.id=r\.id/);
  assert.match(migration, /CASE b\.planet_type[\s\S]*'volcanic'[\s\S]*'oceanic'[\s\S]*'glacial'[\s\S]*'arid'[\s\S]*'exotic'/);
  assert.match(migration, /CHECK \(gravity_milli_g BETWEEN 500 AND 2000\)/);
  assert.match(migration, /CHECK \(toxicity_index BETWEEN 0 AND 100\)/);
  assert.match(migration, /CHECK \(usable_area_pct BETWEEN 20 AND 100\)/);
  assert.doesNotMatch(migration, /SET\s+(?:metal|nanite|plasma|data)\s*=/);
  assert.match(migration, /BEGIN;[\s\S]*COMMIT;/);
});
