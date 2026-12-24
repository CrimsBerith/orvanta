import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const economy = await readFile(new URL('../src/economy.js', import.meta.url), 'utf8');
const combat = await readFile(new URL('../src/combat-engine.js', import.meta.url), 'utf8');
const planetFields = await readFile(new URL('../src/planet-fields.js', import.meta.url), 'utf8');
const parity = await readFile(new URL('../docs/OGAME_PLANET_MOON_PARITY_TR.md', import.meta.url), 'utf8');

test('universe speed 10 is limited to economy timers; fleet travel and Jump Gates use 1x', () => {
  assert.match(economy, /export const UNIVERSE_SPEED = 10/);
  assert.match(economy, /durationFromCost\(costs, ratePerHour[\s\S]*UNIVERSE_SPEED/);
  assert.match(combat, /flightSeconds = Math\.max\(90, Math\.ceil\(90 \+ safeDistance \* 5400 \/ slowestSpeed\)\)/);
  assert.match(planetFields, /jumpGateCooldownSeconds\(level, fleetSpeed = 1\)/);
  assert.match(planetFields, /current universe's fixed 1× fleet speed/);
  assert.match(parity, /fleet travel and Jump Gate cooldowns at 1×/);
  assert.doesNotMatch(parity, /Universe fleet speed divides the cooldown/);
});
