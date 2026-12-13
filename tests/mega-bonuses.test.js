import test from 'node:test';
import assert from 'node:assert/strict';
import { applyMegaSpeedup } from '../src/mega-bonuses.js';

test('megastructure speedups use the catalogue values and keep the floor', () => {
  assert.equal(applyMegaSpeedup(1000, 'research_array', 30), 900);
  assert.equal(applyMegaSpeedup(1000, 'orbital_shipyard', 30), 900);
  assert.equal(applyMegaSpeedup(1000, 'galactic_gate', 60), 800);
  assert.equal(applyMegaSpeedup(31, 'research_array', 30), 30);
  assert.equal(applyMegaSpeedup(1000, 'unknown', 30), 1000);
});
