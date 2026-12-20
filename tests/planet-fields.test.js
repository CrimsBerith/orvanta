import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SYSTEM_SLOTS, generatePlanetProfile, planetFieldsFromDiameter, terraformerFieldBonus,
  planetFieldCapacity, buildingFieldsUsed, validatePlanetBuildFields,
  astrophysicsSlotRange, canColonizeSlot, astrophysicsColonyRights,
  moonCreationChancePercent, moonDiameterFromDebris, moonFieldCapacity,
  moonDestructionChancePercent, deathStarLossChancePercent,
  sensorPhalanxRange, jumpGateCooldownSeconds
} from '../src/planet-fields.js';

test('a solar system has all 15 orbital positions', () => {
  assert.equal(SYSTEM_SLOTS, 15);
  for (let slot = 1; slot <= 15; slot += 1) {
    const profile = generatePlanetProfile(12000, 10020, slot);
    assert.equal(profile.slot, slot);
    assert.ok(profile.diameterKm > 0);
    assert.equal(profile.baseFields, planetFieldsFromDiameter(profile.diameterKm));
    const slotBand = {
      1: [96, 172], 2: [104, 176], 3: [112, 182], 4: [118, 208], 5: [133, 232],
      6: [146, 242], 7: [152, 248], 8: [156, 252], 9: [150, 246], 10: [142, 232],
      11: [136, 210], 12: [125, 186], 13: [114, 172], 14: [100, 168], 15: [90, 164]
    }[slot];
    assert.ok(profile.baseFields >= slotBand[0] && profile.baseFields <= slotBand[1], `slot ${slot} fields in published band`);
  }
});

test('OGame orbital slots specialise inner Nanite and middle Metal output', () => {
  const slots = [1, 2, 3, 4, 6, 7, 8, 9, 10, 15].map(slot => [slot, generatePlanetProfile(12000, 10020, slot).slotBonuses]);
  assert.deepEqual(slots[0][1], { metal: 1, nanite: 1.4 });
  assert.deepEqual(slots[1][1], { metal: 1, nanite: 1.3 });
  assert.deepEqual(slots[2][1], { metal: 1, nanite: 1.2 });
  assert.deepEqual(slots[4][1], { metal: 1.17, nanite: 1 });
  assert.deepEqual(slots[6][1], { metal: 1.35, nanite: 1 });
  assert.deepEqual(slots[9][1], { metal: 1, nanite: 1 });
});

test('planet sizes are deterministic and follow position-specific size and temperature bands', () => {
  const a = generatePlanetProfile(10001, 10002, 8);
  const b = generatePlanetProfile(10001, 10002, 8);
  const different = generatePlanetProfile(10001, 10002, 15);
  assert.deepEqual(a, b);
  assert.notEqual(a.diameterKm, different.diameterKm);
  assert.ok(a.baseFields >= 156 && a.baseFields <= 252);
  assert.ok(a.temperature >= 30 && a.temperature <= 70);
  assert.ok(different.temperature >= -130 && different.temperature <= -90);
});

test('planet field capacity follows diameter and Terraformer progression', () => {
  assert.equal(planetFieldsFromDiameter(15000), 225);
  assert.equal(terraformerFieldBonus(1), 5);
  assert.equal(terraformerFieldBonus(2), 11);
  assert.equal(terraformerFieldBonus(3), 16);
  assert.equal(planetFieldCapacity({ diameterKm: 15000, terraformerLevel: 2 }), 236);
  assert.equal(buildingFieldsUsed({ deep_bore: 3, nanite_hive: 4, terraformer: 2 }), 9);
});

test('planet build queue cannot reserve more fields than exist and Terraformer unlocks fields only on completion', () => {
  const blocked = validatePlanetBuildFields({
    diameterKm: 10000, levels: { deep_bore: 99, nanite_hive: 1 }, queue: [],
    buildingKey: 'star_siphon', targetLevel: 1
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'planet_fields_full');

  const terraformerFirst = validatePlanetBuildFields({
    diameterKm: 10000, levels: { deep_bore: 9 }, queue: [
      { building_key: 'terraformer', target_level: 1 }
    ], buildingKey: 'nanite_hive', targetLevel: 1
  });
  assert.equal(terraformerFirst.ok, true);
  assert.equal(terraformerFirst.capacity, 105);
  assert.equal(terraformerFirst.used, 10);
});

test('Astrophysics controls both available orbital positions and colony count', () => {
  assert.deepEqual(astrophysicsSlotRange(0), { min: null, max: null });
  assert.deepEqual(astrophysicsSlotRange(1), { min: 4, max: 12 });
  assert.deepEqual(astrophysicsSlotRange(4), { min: 3, max: 13 });
  assert.deepEqual(astrophysicsSlotRange(6), { min: 2, max: 14 });
  assert.deepEqual(astrophysicsSlotRange(8), { min: 1, max: 15 });
  assert.equal(canColonizeSlot(2, 1), false);
  assert.equal(canColonizeSlot(2, 6), true);
  assert.equal(canColonizeSlot(15, 8), true);
  assert.equal(astrophysicsColonyRights(0), 0);
  assert.equal(astrophysicsColonyRights(1), 1);
  assert.equal(astrophysicsColonyRights(3), 2);
  assert.equal(astrophysicsColonyRights(9), 5);
});

test('moon creation uses debris in 100,000-unit steps with a 20% cap', () => {
  assert.equal(moonCreationChancePercent(99999), 0);
  assert.equal(moonCreationChancePercent(100000), 1);
  assert.equal(moonCreationChancePercent(199999), 1);
  assert.equal(moonCreationChancePercent(2000000), 20);
  assert.equal(moonCreationChancePercent(5000000), 20);
});

test('moon diameter is a debris-sensitive 11-value roll', () => {
  assert.equal(moonDiameterFromDebris(99999, 5), 0);
  assert.equal(moonDiameterFromDebris(100000, 0), 3605);
  assert.equal(moonDiameterFromDebris(100000, 10), 4795);
  assert.equal(moonDiameterFromDebris(2000000, 0), 8366);
  assert.equal(moonDiameterFromDebris(2000000, 10), 8944);
});

test('moon fields are opened only by Lunar Base and are not capped by moon diameter', () => {
  assert.equal(moonFieldCapacity(8000, 0), 1);
  assert.equal(moonFieldCapacity(8000, 1), 4);
  assert.equal(moonFieldCapacity(8000, 5), 16);
  assert.equal(moonFieldCapacity(8000, 30), 91);
  assert.equal(moonFieldCapacity(5000, 30), 91);
});

test('moon destruction, Sensor Phalanx and Jump Gate formulas are bounded', () => {
  assert.ok(moonDestructionChancePercent(8000, 1) > 10);
  assert.equal(moonDestructionChancePercent(8000, 4), moonDestructionChancePercent(8000, 1) * 2);
  assert.equal(deathStarLossChancePercent(8000), Math.sqrt(8000) / 2);
  assert.equal(sensorPhalanxRange(0), 0);
  assert.equal(sensorPhalanxRange(1), 0, 'level one scans the same solar system only');
  assert.equal(sensorPhalanxRange(2), 3);
  assert.equal(sensorPhalanxRange(5), 24);
  assert.equal(sensorPhalanxRange(8), 63);
  assert.equal(jumpGateCooldownSeconds(1), 3600);
  assert.equal(jumpGateCooldownSeconds(5), 2160);
  assert.equal(jumpGateCooldownSeconds(10), 1020);
  assert.equal(jumpGateCooldownSeconds(15), 600);
  assert.equal(jumpGateCooldownSeconds(5, 2), 1080);
  assert.equal(jumpGateCooldownSeconds(100), 600);
});
test('planet environments are deterministic, type-aware and bounded', async () => {
  const { generatePlanetEnvironment, planetEnvironmentFactors, resourceAffinityMultiplier } = await import('../src/planet-fields.js');
  const first = generatePlanetEnvironment(10001, 10002, 8, { planetType: 'terran' });
  const repeated = generatePlanetEnvironment(10001, 10002, 8, { planetType: 'terran' });
  const otherType = generatePlanetEnvironment(10001, 10002, 8, { planetType: 'volcanic' });
  assert.deepEqual(first, repeated);
  assert.notDeepEqual(first, otherType);
  assert.ok(first.gravityMilliG >= 700 && first.gravityMilliG <= 1300);
  assert.ok(first.toxicityIndex >= 0 && first.toxicityIndex <= 100);
  assert.ok(first.usableAreaPercent >= 40 && first.usableAreaPercent <= 90);
  assert.ok(['breathable', 'thin', 'dense'].includes(first.atmosphereType));
  for (const value of Object.values(first.resourceAffinityBp)) assert.ok(value >= 9700 && value <= 10300);
  assert.ok(['corrosive', 'dense', 'thin'].includes(otherType.atmosphereType));
  assert.deepEqual(planetEnvironmentFactors(null), { habitabilityMultiplier: 1, populationGrowthMultiplier: 1 });
  assert.ok(planetEnvironmentFactors({ gravityMilliG: 1300, atmosphereType: 'corrosive', toxicityIndex: 80, usableAreaPercent: 40 }).habitabilityMultiplier < 1);
  assert.equal(resourceAffinityMultiplier(null, 'metal'), 1);
  assert.equal(resourceAffinityMultiplier({ resourceAffinityBp: { metal: 10300 } }, 'metal'), 1.03);
  assert.equal(resourceAffinityMultiplier({ resourceAffinityBp: { metal: 9700 } }, 'metal'), 0.97);
  const ocean = generatePlanetProfile(10001, 10002, 8, { planetType: 'oceanic' });
  assert.ok(['breathable', 'dense', 'thin'].includes(ocean.environment.atmosphereType));
});
