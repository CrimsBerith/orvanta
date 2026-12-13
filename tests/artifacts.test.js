// Plan item D3: artifacts found at the end of discovery chains, up to three equipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARTIFACTS, ARTIFACT_BONUS_TYPES, ARTIFACT_BY_KEY, MAX_ARTIFACT_BONUS, MAX_EQUIPPED_ARTIFACTS,
  artifactBonuses, artifactsView, increaseByBonus, reduceByBonus
} from '../src/artifacts.js';
import { DISCOVERY_CHAINS } from '../src/discovery-chains.js';

test('every discovery chain finds one artifact with a known, small bonus', () => {
  assert.equal(MAX_EQUIPPED_ARTIFACTS, 3);
  assert.equal(ARTIFACTS.length, DISCOVERY_CHAINS.length);
  assert.equal(new Set(ARTIFACTS.map((artifact) => artifact.key)).size, ARTIFACTS.length, 'artifact keys are unique');
  for (const artifact of ARTIFACTS) {
    assert.ok(ARTIFACT_BONUS_TYPES.includes(artifact.bonus.type), `${artifact.key} has a known bonus type`);
    assert.ok(artifact.bonus.value > 0 && artifact.bonus.value <= 0.1, `${artifact.key} stays a small bonus`);
    assert.ok(artifact.effect.length > 0 && artifact.name.length > 0);
    assert.equal(ARTIFACT_BY_KEY[artifact.key].chainKey, artifact.chainKey);
  }
});

test('bonuses add up by type, ignore unknown or repeated keys and never pass the cap', () => {
  const none = artifactBonuses([]);
  assert.deepEqual(Object.keys(none).sort((a, b) => a.localeCompare(b)), [...ARTIFACT_BONUS_TYPES].sort((a, b) => a.localeCompare(b)));
  assert.ok(Object.values(none).every((value) => value === 0));
  const some = artifactBonuses(['foundry_core', 'echo_lens', 'echo_lens', 'not_an_artifact']);
  assert.equal(some.building_time, 0.05);
  assert.equal(some.expedition_time, 0.05, 'a repeated key counts once');
  assert.equal(some.market_price, 0);
  assert.ok(Object.values(artifactBonuses(ARTIFACTS.map((a) => a.key))).every((value) => value <= MAX_ARTIFACT_BONUS));
});

test('timers and costs shrink by the share and never reach zero; rewards grow and round down', () => {
  assert.equal(reduceByBonus(1000, 0.05), 950);
  assert.equal(reduceByBonus(101, 0.05), 96, 'rounded up');
  assert.equal(reduceByBonus(1, 0.1), 1, 'a one-second timer stays one second');
  assert.equal(reduceByBonus(80, 0), 80);
  assert.equal(reduceByBonus(0, 0.1), 0);
  assert.equal(reduceByBonus(100, 0.9), 50, 'capped at half');
  assert.deepEqual(increaseByBonus({ metal: 1000, nanite: 15, data: 0 }, 0.05), { metal: 1050, nanite: 15, data: 0 });
  assert.deepEqual(increaseByBonus({ metal: 7 }, 0), { metal: 7 });
});

test('the view lists every artifact, marks found and equipped, and sums only the equipped ones', () => {
  const view = artifactsView([
    { artifact_key: 'foundry_core', equipped_at: new Date(), completed_at: new Date() },
    { artifact_key: 'atlas_shard', equipped_at: null, completed_at: new Date() }
  ]);
  assert.equal(view.maxEquipped, 3);
  assert.equal(view.equippedCount, 1);
  assert.equal(view.artifacts.length, ARTIFACTS.length);
  const byKey = Object.fromEntries(view.artifacts.map((artifact) => [artifact.key, artifact]));
  assert.equal(byKey.foundry_core.equipped, true);
  assert.equal(byKey.atlas_shard.found, true);
  assert.equal(byKey.atlas_shard.equipped, false);
  assert.equal(byKey.echo_lens.found, false);
  assert.equal(view.bonuses.building_time, 0.05);
  assert.equal(view.bonuses.expedition_reward, 0, 'a found but unequipped artifact gives nothing');
});
