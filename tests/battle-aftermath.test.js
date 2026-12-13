// Plan item E4: the defender keeps part of the wreckage, and the losing side gets a short summary.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFENDER_WRECKAGE_SHARE, counterTo, defeatLine, defeatSummary, mainShip, manifestPower, manifestValue, splitDefenderShare
} from '../src/battle-aftermath.js';
import { simulateBattle } from '../src/combat-engine.js';

test('the defender keeps 30% of unclaimed wreckage and nothing is lost in the split', () => {
  assert.equal(DEFENDER_WRECKAGE_SHARE, 0.3);
  const { defenderShare, field } = splitDefenderShare({ metal: 1001, nanite: 10, plasma: 0 });
  assert.deepEqual(defenderShare, { metal: 300, nanite: 3, plasma: 0 });
  assert.deepEqual(field, { metal: 701, nanite: 7, plasma: 0 });
  assert.deepEqual(splitDefenderShare({ metal: -5 }).defenderShare, { metal: 0, nanite: 0, plasma: 0 });
});

test('fleet value and strength read from the ship and defense catalogs', () => {
  assert.equal(manifestValue({ falcon: 2 }), 2 * (500 + 250 + 120));
  assert.equal(manifestValue({ thorn_battery: 1, unknown: 5 }), 720 + 280 + 50);
  assert.equal(manifestPower({ falcon: 1 }), 61 + (240 + 80) / 4);
  assert.equal(mainShip({ spark: 2, bastion: 1 }), 'bastion');
  assert.equal(mainShip({ spark: 10, bastion: 1 }), 'spark');
  assert.equal(mainShip({}), null);
  assert.equal(counterTo('lance'), 'falcon');
  assert.equal(counterTo('falcon'), 'bastion');
  assert.equal(counterTo('spark'), null);
});

test('a draw or mutual destruction has no loser and no summary', () => {
  assert.equal(defeatSummary({ outcome: 'draw' }), null);
  assert.equal(defeatSummary({ outcome: 'mutual_destruction' }), null);
  assert.equal(defeatLine(null), '');
});

test('an attacker that met a much larger defense is told it was outnumbered', () => {
  const summary = defeatSummary({
    outcome: 'defender_won', attackerShips: { lance: 2 }, defenderShips: { lance: 6 }, defenderStructures: { thorn_battery: 4 },
    attackerLosses: { lance: 2 }, defenderLosses: { lance: 0 }, defenderStructureLosses: {}
  });
  assert.equal(summary.side, 'attacker');
  assert.equal(summary.cause, 'outnumbered');
  assert.equal(summary.lostUnits, 2);
  assert.equal(summary.lostValue, manifestValue({ lance: 2 }));
  assert.ok(summary.strengthRatio >= 1.5);
  assert.match(summary.advice, /Scout first/);
  assert.equal(summary.plunderLost, undefined);
});

test('a loss to the ship that counters yours names the counter and the answer to it', () => {
  const summary = defeatSummary({
    outcome: 'defender_won', attackerShips: { lance: 4 }, defenderShips: { falcon: 4 },
    attackerLosses: { lance: 4 }, defenderLosses: { falcon: 1 }
  });
  assert.equal(summary.cause, 'countered');
  assert.equal(summary.yourShip, 'lance');
  assert.equal(summary.theirShip, 'falcon');
  assert.match(summary.advice, /Falcons hit your Lances 50% harder\. Bastions hit Falcons 50% harder\./);
});

test('a defender that lost hears what was plundered and what it kept from the wreckage', () => {
  const summary = defeatSummary({
    outcome: 'attacker_won', attackerShips: { bastion: 3 }, defenderShips: { spark: 2 }, defenderStructures: {},
    attackerLosses: {}, defenderLosses: { spark: 2 }, defenderStructureLosses: {},
    plunder: { metal: 100, nanite: 50, plasma: 0, data: 5 }, defenderShare: { metal: 30, nanite: 20, plasma: 7 }
  });
  assert.equal(summary.side, 'defender');
  assert.equal(summary.plunderLost, 155);
  assert.equal(summary.wreckageKept, 57);
  assert.match(summary.advice, /Defense structures/);
  assert.match(defeatLine(summary), /^You lost 2 units\. /);
});

test('every decisive simulated battle gives its loser a summary', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const attackerShips = { falcon: 1 + (seed % 5), lance: seed % 3 };
    const defenderShips = { bastion: 1 + (seed % 2), lance: seed % 4 };
    const battle = simulateBattle({ attackerShips, defenderShips, seed });
    const summary = defeatSummary({ outcome: battle.outcome, attackerShips, defenderShips, ...battle });
    if (battle.outcome === 'attacker_won' || battle.outcome === 'defender_won') {
      assert.ok(summary.advice.length > 10);
      assert.ok(['outnumbered', 'countered', 'close'].includes(summary.cause));
    } else {
      assert.equal(summary, null);
    }
  }
});
