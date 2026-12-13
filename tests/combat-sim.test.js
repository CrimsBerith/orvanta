import test from 'node:test';
import assert from 'node:assert/strict';
import { SHIPS } from '../src/catalog.js';
import {
  MATRIX_SHIPS, ROLE_TRIANGLE, COUNTER_WIN_RATE,
  shipValue, fleetForBudget, simulatePairing, runCombatMatrix, formatCombatReport
} from '../src/combat-sim.js';

test('matrix covers every combat ship in the catalog', () => {
  assert.deepEqual([...MATRIX_SHIPS].sort(), Object.keys(SHIPS).filter((key) => !SHIPS[key].civilian).sort());
  for (const [stronger, weaker] of ROLE_TRIANGLE) {
    assert.ok(MATRIX_SHIPS.includes(stronger));
    assert.ok(MATRIX_SHIPS.includes(weaker));
  }
});

test('ship value uses the KE weights and fleets stay within budget', () => {
  assert.equal(shipValue('spark'), 300 + 180 * 1.5 + 80 * 2);
  for (const key of MATRIX_SHIPS) {
    const fleet = fleetForBudget(key, 26_000);
    const value = fleet[key] * shipValue(key);
    assert.ok(value <= 26_000, `${key} over budget`);
    assert.ok(26_000 - value < shipValue(key), `${key} leaves a whole ship unspent`);
  }
  assert.throws(() => fleetForBudget('bastion', 10), /buys no bastion/);
  assert.throws(() => shipValue('battleship'), /Unknown ship type/);
});

test('pairings are deterministic for a seed and rates add up', () => {
  const a = simulatePairing('falcon', 'lance', { trials: 20, seed: 4 });
  const b = simulatePairing('falcon', 'lance', { trials: 20, seed: 4 });
  assert.deepEqual(a, b);
  assert.equal(Math.round((a.winRate + a.lossRate + a.drawRate) * 1000), 1000);
  assert.ok(a.averageRounds >= 1 && a.averageRounds <= 6);
});

test('full 5x5 matrix runs and reports the role triangle', () => {
  const report = runCombatMatrix({ trials: 25 });
  assert.equal(Object.keys(report.cells).length, 5);
  for (const attacker of MATRIX_SHIPS) {
    assert.equal(Object.keys(report.cells[attacker]).length, 5);
    for (const defender of MATRIX_SHIPS) {
      const cell = report.cells[attacker][defender];
      assert.ok(cell.winRate >= 0 && cell.winRate <= 1);
    }
  }
  assert.equal(report.triangle.length, 3);
  for (const row of report.triangle) assert.equal(row.pass, row.winRate >= COUNTER_WIN_RATE);
  // Support ships must never beat a dedicated warship for the same spend.
  for (const warship of ['falcon', 'lance', 'bastion']) {
    assert.ok(report.cells.spark[warship].winRate < COUNTER_WIN_RATE);
    assert.ok(report.cells.wayfarer[warship].winRate < COUNTER_WIN_RATE);
  }
  const text = formatCombatReport(report);
  assert.match(text, /## Attacker win rate/);
  assert.match(text, /falcon > lance/);
  assert.throws(() => runCombatMatrix({ trials: 0 }), /trials/);
});
