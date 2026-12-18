import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveMoonCreation } from '../src/moon-engine.js';

test('battle moon formation derives independent chance and size rolls from the battle seed', () => {
  const formed = resolveMoonCreation({ metalAndNaniteDebris: 100000, seed: '100' });
  assert.equal(formed.chancePercent, 1);
  assert.equal(formed.chanceRoll, 0);
  assert.equal(formed.sizeRoll, 1);
  assert.equal(formed.created, true);
  assert.ok(formed.diameterKm > 0);

  const missed = resolveMoonCreation({ metalAndNaniteDebris: 100000, seed: '199' });
  assert.equal(missed.chanceRoll, 99);
  assert.equal(missed.created, false);
  assert.equal(missed.diameterKm, null);
});

test('moon creation chance never runs below 100,000 ship debris and caps at 20 percent', () => {
  assert.deepEqual(
    resolveMoonCreation({ metalAndNaniteDebris: 99999, seed: '0' }),
    {
      eligibleDebris: 99999, chancePercent: 0, chanceRoll: 0, sizeRoll: 0,
      created: false, diameterKm: null
    }
  );
  assert.equal(resolveMoonCreation({ metalAndNaniteDebris: 20_000_000, seed: '19' }).chancePercent, 20);
});

test('one deterministic seed gives repeatable moon chance and diameter', () => {
  const input = { metalAndNaniteDebris: 2_000_000, seed: '123456789' };
  assert.deepEqual(resolveMoonCreation(input), resolveMoonCreation(input));
});
