import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const api = await readFile(new URL('../docs/API.md', import.meta.url), 'utf8');
const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
const moonGame = await readFile(new URL('../src/moon-game.js', import.meta.url), 'utf8');
const migration = await readFile(new URL('../migrations/047_moon_action_idempotency.sql', import.meta.url), 'utf8');
const empireUi = await readFile(new URL('../public/js/empire.js', import.meta.url), 'utf8');
const retention = await readFile(new URL('../src/retention.js', import.meta.url), 'utf8');
const i18n = await readFile(new URL('../public/js/i18n.js', import.meta.url), 'utf8');

test('idempotency error copy describes action and payload conflicts', () => {
  assert.match(i18n, /'err\.IDEMPOTENCY_CONFLICT':"This Idempotency-Key was already used for a different action or payload\."/);
  assert.match(i18n, /'err\.IDEMPOTENCY_KEY_REQUIRED':"Provide a valid Idempotency-Key header \(8–120 characters\)\."/);
  assert.match(i18n, /'err\.IDEMPOTENCY_KEY_REQUIRED':"Geçerli bir Idempotency-Key başlığı sağlayın \(8–120 karakter\)\."/);
});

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


test('mutating moon routes require durable idempotency and the UI retries with the same key', () => {
  for (const route of [
    'startMoonBuilding(user.id, moonBuildingMatch[1], body.buildingKey, req.headers[\'idempotency-key\'])',
    'startMoonShipJob(user.id, moonShipMatch[1], body.shipKey, body.quantity, req.headers[\'idempotency-key\'])',
    'startMoonDefenseJob(user.id, moonDefenseMatch[1], body.defenseKey, body.quantity, req.headers[\'idempotency-key\'])',
    'scanMoonPhalanx(user.id, phalanxMatch[1], body.targetPlanetId, req.headers[\'idempotency-key\'])',
    'transferShipsThroughJumpGate(user.id, jumpGateMatch[1], body.destinationMoonId, body.ships, req.headers[\'idempotency-key\'])',
    'startMoonTransport(user.id, await readJson(req), req.headers[\'idempotency-key\'])',
    'claimMoonTransportOverflow(user.id, moonClaimMatch[1], body.planetId, req.headers[\'idempotency-key\'])',
    'launchMoonDestruction(user.id, await readJson(req), req.headers[\'idempotency-key\'])'
  ]) assert.ok(server.includes(route), 'server must pass idempotency header: ' + route);
  assert.match(moonGame, /CREATE TABLE IF NOT EXISTS moon_action_idempotency|INSERT INTO moon_action_idempotency/);
  assert.match(moonGame, /ON CONFLICT\(user_id,idempotency_key\) DO NOTHING/);
  assert.match(moonGame, /IDEMPOTENCY_CONFLICT/);
  assert.match(migration, /UNIQUE \(user_id, idempotency_key\)/);
  assert.match(empireUi, /idempotent:true/);
  assert.match(retention, /table: 'moon_action_idempotency'.*90 days/);
  assert.match(retention, /table: 'moon_phalanx_scans'.*90 days/);
});
