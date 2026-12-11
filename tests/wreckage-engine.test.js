import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateWreckageFromLosses, distributeInteger, planSalvageReservation, splitSurvivorsAcrossSources } from '../src/wreckage-engine.js';

test('wreckage returns twenty percent of destroyed ship and defense material value', () => {
  const result = calculateWreckageFromLosses({
    shipLosses: { scout: 2, fighter: 1 },
    defenseLosses: { missile_battery: 1 }
  });
  assert.equal(result.metal, Math.floor((300 * 2 + 650 + 720) * 0.2));
  assert.equal(result.crystal, Math.floor((180 * 2 + 300 + 280) * 0.2));
});

test('salvage reservation prefers metal and never exceeds ship cargo capacity', () => {
  const result = planSalvageReservation({ availableMetal: 500, availableCrystal: 400, cargoCapacity: 650 });
  assert.deepEqual(result, { metal: 500, crystal: 150, total: 650 });
  assert.equal(planSalvageReservation({ availableMetal: 0, availableCrystal: 10, cargoCapacity: 0 }).total, 0);
});

test('integer distribution is deterministic and conserves all survivors', () => {
  const buckets = [{ id: 'alpha', weight: 10 }, { id: 'beta', weight: 20 }, { id: 'gamma', weight: 30 }];
  const first = distributeInteger(101, buckets);
  assert.deepEqual(first, distributeInteger(101, buckets));
  assert.equal(Object.values(first).reduce((sum, value) => sum + value, 0), 101);
});

test('allied support survivors are split among contributing owners without loss or duplication', () => {
  const split = splitSurvivorsAcrossSources({
    sourceManifests: [
      { id: 'local', ships: { fighter: 30, scout: 10 } },
      { id: 'ally-a', ships: { fighter: 20 } },
      { id: 'ally-b', ships: { fighter: 50, scout: 10 } }
    ],
    survivors: { fighter: 61, scout: 15 }
  });
  assert.equal(split.local.fighter + split['ally-a'].fighter + split['ally-b'].fighter, 61);
  assert.equal(split.local.scout + split['ally-b'].scout, 15);
  assert.equal(split['ally-a'].scout || 0, 0);
});
