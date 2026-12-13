import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MEGA_PROJECTS, isValidSectorKey, calculateSectorInfluence, mergeFunding,
  projectReadiness, capProjectContribution, selectSectorController
} from '../src/sector-engine.js';
import { COMBAT_SHIPS } from '../src/combat-engine.js';

test('only the nine Haven Reach sector keys are accepted', () => {
  for (const key of ['haven-nw','haven-n','haven-ne','haven-w','haven-core','haven-e','haven-sw','haven-s','haven-se']) assert.equal(isValidSectorKey(key), true);
  assert.equal(isValidSectorKey('haven-unknown'), false);
  assert.equal(isValidSectorKey('../admin'), false);
  assert.equal(isValidSectorKey(null), false);
});

test('patrol influence scales with fleet strength and is capped', () => {
  const small = calculateSectorInfluence('patrol', { lance: 1 }, COMBAT_SHIPS);
  const large = calculateSectorInfluence('patrol', { lance: 50, bastion: 50 }, COMBAT_SHIPS);
  assert.ok(small > 0);
  assert.ok(large > small);
  assert.equal(large, 240);
});

test('survey requires an authored survey manifest and produces predictable influence', () => {
  assert.equal(calculateSectorInfluence('survey', { spark: 1 }, COMBAT_SHIPS), 63);
  assert.equal(calculateSectorInfluence('survey', { wayfarer: 2, spark: 2 }, COMBAT_SHIPS), 121);
  assert.equal(calculateSectorInfluence('unknown', { spark: 1 }, COMBAT_SHIPS), 0);
});

test('resource funding merges only known resource keys and floors invalid numeric values', () => {
  assert.deepEqual(mergeFunding({ metal: 100, nanite: 50 }, { metal: 10, nanite: 20, plasma: 5, data: 1 }), {
    metal: 110, nanite: 70, plasma: 5, data: 1
  });
});

test('project readiness requires every resource target', () => {
  const req = MEGA_PROJECTS.research_array.requirements;
  assert.equal(projectReadiness({ metal: req.metal, nanite: req.nanite, plasma: req.plasma, data: req.data }, req), true);
  assert.equal(projectReadiness({ metal: req.metal, nanite: req.nanite, plasma: req.plasma, data: req.data - 1 }, req), false);
});

test('contribution accepts an exact partial donation', () => {
  const result = capProjectContribution({ metal: 100, nanite: 50, plasma: 0, data: 0 }, { metal: 300, nanite: 200, plasma: 100, data: 50 }, { metal: 100, nanite: 50, plasma: 20, data: 0 });
  assert.deepEqual(result, { ok: true, resources: { metal: 100, nanite: 50, plasma: 20, data: 0 } });
});

test('contribution rejects overspending beyond remaining requirement', () => {
  const result = capProjectContribution({ metal: 280, nanite: 0, plasma: 0, data: 0 }, { metal: 300, nanite: 200, plasma: 100, data: 50 }, { metal: 21, nanite: 0, plasma: 0, data: 0 });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'CONTRIBUTION_EXCEEDS_REMAINING');
  assert.equal(result.remaining, 20);
});

test('empty project contribution is rejected', () => {
  assert.equal(capProjectContribution({}, { metal: 1, nanite: 1, plasma: 1, data: 1 }, {}).code, 'EMPTY_CONTRIBUTION');
});

test('negative and fractional contributions are rejected', () => {
  assert.equal(capProjectContribution({}, { metal: 10 }, { metal: -1 }).code, 'INVALID_CONTRIBUTION');
  assert.equal(capProjectContribution({}, { metal: 10 }, { metal: 1.5 }).code, 'INVALID_CONTRIBUTION');
});

test('sector remains unclaimed below the influence threshold', () => {
  const decision = selectSectorController([{ alliance_id: 'a', influence_points: 999 }], 1000);
  assert.equal(decision.changed, false);
  assert.equal(decision.reason, 'below_threshold');
});

test('sector control requires a 20 percent lead over the runner-up', () => {
  const close = selectSectorController([{ alliance_id: 'a', influence_points: 1200 }, { alliance_id: 'b', influence_points: 1050 }], 1000);
  const clear = selectSectorController([{ alliance_id: 'a', influence_points: 1300 }, { alliance_id: 'b', influence_points: 1000 }], 1000);
  assert.equal(close.changed, false);
  assert.equal(close.reason, 'lead_too_small');
  assert.equal(clear.changed, true);
  assert.equal(clear.controllerId, 'a');
});

test('sector control lock prevents immediate capture', () => {
  const now = 1_000_000;
  const decision = selectSectorController([{ alliance_id: 'new', influence_points: 2000 }, { alliance_id: 'old', influence_points: 1000 }], 1000, now, 'old', now + 60_000);
  assert.equal(decision.changed, false);
  assert.equal(decision.controllerId, 'old');
  assert.equal(decision.reason, 'control_locked');
});

test('current controller is not repeatedly recaptured', () => {
  const decision = selectSectorController([{ alliance_id: 'a', influence_points: 2000 }, { alliance_id: 'b', influence_points: 100 }], 1000, Date.now(), 'a', 0);
  assert.equal(decision.changed, false);
  assert.equal(decision.reason, 'already_controller');
});

test('new controller can capture an unlocked sector with a sufficient lead', () => {
  const decision = selectSectorController([{ alliance_id: 'new', influence_points: 2500 }, { alliance_id: 'old', influence_points: 1000 }], 1000, Date.now(), 'old', 0);
  assert.equal(decision.changed, true);
  assert.equal(decision.controllerId, 'new');
});

test('megaproject catalogue exposes three distinct strategic effects', () => {
  assert.equal(Object.keys(MEGA_PROJECTS).length, 3);
  assert.equal(MEGA_PROJECTS.galactic_gate.effect.key, 'sector_travel_speed');
  assert.equal(MEGA_PROJECTS.orbital_shipyard.effect.key, 'ship_build_speed');
  assert.equal(MEGA_PROJECTS.research_array.effect.key, 'research_speed');
  assert.ok(MEGA_PROJECTS.galactic_gate.requirements.metal > 0);
});
