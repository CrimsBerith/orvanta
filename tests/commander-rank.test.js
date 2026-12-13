// Plan item E5: the commander rank is a title that opens fleet template slots and gives no combat strength.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BATTLE_POINTS, COMMANDER_RANKS, commanderRank, TEMPLATE_NAME_MAX } from '../src/commander-rank.js';
import { simulateBattle } from '../src/combat-engine.js';

const COMBAT_STATS = ['attack', 'hull', 'shield', 'speed', 'bonus', 'damage', 'attackBonus', 'counters', 'cargo', 'fuel'];

test('ranks climb with combat points and each one opens one more template slot', () => {
  assert.equal(BATTLE_POINTS, 22);
  assert.deepEqual(COMMANDER_RANKS.map((rank) => rank.key), ['ensign', 'lieutenant', 'commander', 'captain', 'commodore', 'admiral']);
  COMMANDER_RANKS.forEach((rank, index) => {
    assert.equal(rank.templateSlots, index + 1);
    if (index) assert.ok(rank.points > COMMANDER_RANKS[index - 1].points);
  });
  assert.equal(commanderRank(0).key, 'ensign');
  assert.equal(commanderRank(-50).points, 0);
  assert.equal(commanderRank(COMMANDER_RANKS[1].points - 1).key, 'ensign');
  assert.equal(commanderRank(COMMANDER_RANKS[1].points).key, 'lieutenant');
  assert.deepEqual(commanderRank(0).next, { key: 'lieutenant', title: 'Lieutenant', points: 110 });
  const top = commanderRank(1e9);
  assert.equal(top.key, 'admiral');
  assert.equal(top.next, null);
  assert.equal(TEMPLATE_NAME_MAX, 32);
});

test('a rank carries no combat stat', () => {
  for (const rank of [...COMMANDER_RANKS, commanderRank(0), commanderRank(1e9)]) {
    for (const stat of COMBAT_STATS) assert.equal(Object.hasOwn(rank, stat), false, `${rank.key} has ${stat}`);
  }
});

test('the battle engine and the battle resolver never read the rank or the templates', () => {
  for (const file of ['src/combat-engine.js', 'src/combat.js', 'src/battle-aftermath.js', 'src/pirate-nests.js']) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /commander-rank|fleet-templates|commanderRank|templateSlots/, file);
  }
});

test('an Admiral and an Ensign with the same fleet fight the same battle', () => {
  for (let seed = 1; seed <= 25; seed += 1) {
    const fight = { attackerShips: { falcon: 4, lance: 2 }, defenderShips: { bastion: 2, falcon: 1 }, seed };
    const ensign = simulateBattle({ ...fight, commanderRank: commanderRank(0) });
    const admiral = simulateBattle({ ...fight, commanderRank: commanderRank(1e9) });
    assert.deepEqual(admiral, ensign);
  }
});
