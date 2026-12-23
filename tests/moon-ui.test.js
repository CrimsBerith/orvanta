import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const moonGame = await readFile(new URL('../src/moon-game.js', import.meta.url), 'utf8');
const empire = await readFile(new URL('../public/js/empire.js', import.meta.url), 'utf8');
const i18n = await readFile(new URL('../public/js/i18n.js', import.meta.url), 'utf8');

test('Moon Destruction history distinguishes moon and attacker fleet losses', () => {
  assert.match(moonGame, /attackerFleetDestroyed: Boolean\(outcome\.attackerFleetDestroyed\)/);
  assert.match(moonGame, /attackerFleetLossChance: Number\(outcome\.attackerFleetLossChance \|\| 0\)/);
  assert.match(empire, /m\.attackerFleetDestroyed&&m\.targetMoonDestroyed/);
  assert.match(empire, /m\.attackerFleetDestroyed\?/);
  for (const key of [
    'moon.destructionResultFleetLost',
    'moon.destructionResultBothLost',
    'moon.destructionBattleLost'
  ]) {
    assert.ok(i18n.includes(key), `missing translation: ${key}`);
  }
});

test('Moon Destruction reports are available in English and Turkish', () => {
  for (const key of [
    'moon.destructionResultFleetLost',
    'moon.destructionResultBothLost',
    'moon.destructionBattleLost'
  ]) {
    assert.equal((i18n.match(new RegExp(key.replaceAll('.', '\\.'), 'g')) || []).length, 2, `${key} must have both locales`);
  }
});


test('moon transport UI allows ship-only missions with zero resource cargo', () => {
  assert.match(empire, /const cargo=Object\.fromEntries/);
  assert.match(empire, /Object\.values\(cargo\)\.some\(value=>!Number\.isSafeInteger\(value\)\|\|value<0\)/);
  assert.doesNotMatch(empire, /Object\.values\(cargo\)\.every\(value=>value===0\)/);
  assert.match(empire, /api\('\/api\/moon-transports',\{method:'POST',idempotent:true/);
});
