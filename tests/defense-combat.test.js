import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFENSE_STRUCTURES } from '../src/defense-catalog.js';
import { simulateBattle } from '../src/combat-engine.js';

test('static planetary defenses participate in deterministic combat and report structure losses', () => {
  const input = {
    attackerShips: { fighter: 8, frigate: 2 },
    defenderShips: { scout: 2 },
    defenderStructures: { missile_battery: 4, shield_generator: 1 },
    seed: 458821
  };
  const first = simulateBattle(input);
  const second = simulateBattle(input);
  assert.deepEqual(first, second);
  for (const key of Object.keys(input.defenderStructures)) {
    assert.equal((first.defenderStructuresSurvivors[key] || 0) + (first.defenderStructureLosses[key] || 0), input.defenderStructures[key]);
  }
  assert.ok(first.defenderStructureLosses.missile_battery >= 0);
  assert.ok(first.defenderStructuresSurvivors.shield_generator >= 0);
  assert.equal(DEFENSE_STRUCTURES.shield_generator.attack, 0);
});

test('a shield generator can absorb damage without contributing outgoing attack', () => {
  const without = simulateBattle({ attackerShips: { scout: 1 }, defenderShips: {}, seed: 91 });
  const withShield = simulateBattle({ attackerShips: { scout: 1 }, defenderShips: {}, defenderStructures: { shield_generator: 1 }, seed: 91 });
  assert.equal(without.outcome, 'attacker_won');
  assert.ok(withShield.rounds >= without.rounds);
  assert.equal(withShield.defenderStructureLosses.shield_generator, 0);
});
