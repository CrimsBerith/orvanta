import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api = await readFile(new URL('../docs/API.md', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const moonGame = await readFile(new URL('../src/moon-game.js', import.meta.url), 'utf8');

test('API reference documents every Moon, transport and Moon Destruction route', () => {
  for (const route of [
    'GET /api/moons/:moonId',
    'POST /api/moons/:moonId/buildings',
    'POST /api/moons/:moonId/ships',
    'POST /api/moons/:moonId/defenses',
    'POST /api/moons/:moonId/phalanx-scans',
    'POST /api/moons/:moonId/jump-gate',
    'POST /api/moon-transports',
    'POST /api/moon-transport-claims/:claimId/claim',
    'GET /api/moon-destruction/targets',
    'POST /api/moon-destruction',
    'GET /api/moon-destruction/missions'
  ]) {
    assert.ok(api.includes(route), `API reference is missing ${route}`);
  }
});

test('documented moon API preserves ownership, visibility and secret-field boundaries', () => {
  assert.match(api, /same empire/);
  assert.match(api, /never cargo/);
  assert.match(api, /seed remains server-side/);
  assert.match(server, /path === '\/api\/moon-transports'/);
  assert.match(server, /path === '\/api\/moon-destruction'/);
  assert.match(moonGame, /attackerFleetDestroyed: Boolean\(outcome\.attackerFleetDestroyed\)/);
  assert.doesNotMatch(api, /mission\.seed|seed:\s*mission/i);
});
