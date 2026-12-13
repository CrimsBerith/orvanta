import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateWreckageFromLosses, distributeInteger, planSalvageReservation, splitSurvivorsAcrossSources } from '../src/wreckage-engine.js';

test('wreckage returns twenty percent of destroyed ship and defense material value', () => {
  const result = calculateWreckageFromLosses({
    shipLosses: { spark: 2, lance: 1 },
    defenseLosses: { thorn_battery: 1 }
  });
  assert.equal(result.metal, Math.floor((300 * 2 + 650 + 720) * 0.2));
  assert.equal(result.nanite, Math.floor((180 * 2 + 300 + 280) * 0.2));
});

test('salvage reservation prefers metal and never exceeds ship cargo capacity', () => {
  const result = planSalvageReservation({ availableMetal: 500, availableNanite: 400, cargoCapacity: 650 });
  assert.deepEqual(result, { metal: 500, nanite: 150, total: 650 });
  assert.equal(planSalvageReservation({ availableMetal: 0, availableNanite: 10, cargoCapacity: 0 }).total, 0);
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
      { id: 'local', ships: { lance: 30, spark: 10 } },
      { id: 'ally-a', ships: { lance: 20 } },
      { id: 'ally-b', ships: { lance: 50, spark: 10 } }
    ],
    survivors: { lance: 61, spark: 15 }
  });
  assert.equal(split.local.lance + split['ally-a'].lance + split['ally-b'].lance, 61);
  assert.equal(split.local.spark + split['ally-b'].spark, 15);
  assert.equal(split['ally-a'].spark || 0, 0);
});
