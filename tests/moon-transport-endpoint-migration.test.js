import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../migrations/046_moon_transport_terminal_endpoint_resolution.sql', import.meta.url), 'utf8');
const source = await readFile(new URL('../src/moon-game.js', import.meta.url), 'utf8');

test('same-planet transport endpoints are permitted only after a mission is terminal', () => {
  assert.match(migration, /status NOT IN \('outbound','returning'\)/);
  assert.match(migration, /moon_transport_missions_distinct_active_endpoints/);
  assert.match(source, /MOON_DESTROYED_PARENT_ENDPOINT/);
  assert.match(source, /carriersReturnedToParent/);
  assert.match(source, /INSERT INTO moon_transport_claims/);
  for (const index of [
    'moon_transport_phalanx_origin_idx',
    'moon_transport_phalanx_target_idx',
    'moon_destruction_phalanx_origin_idx',
    'moon_destruction_phalanx_target_idx'
  ]) {
    assert.ok(migration.includes(index), `missing Phalanx lookup index: ${index}`);
  }
});

test('moon deletion redirects every retained transport before the foreign key cascade', () => {
  const start = source.indexOf('async function redirectMoonTraffic');
  const end = source.indexOf('export async function processDueMoonDestruction', start);
  const redirect = source.slice(start, end);
  assert.match(redirect, /SELECT \* FROM moon_transport_missions[\s\S]*FOR UPDATE/);
  assert.match(redirect, /origin_planet_id=\$2,origin_moon_id=NULL/);
  assert.match(redirect, /target_planet_id=\$2,target_moon_id=NULL/);
  assert.match(redirect, /status=CASE WHEN status IN \('outbound','returning'\) THEN 'completed'/);
});
