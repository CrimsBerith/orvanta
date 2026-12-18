import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeIp, parseTrustedProxies, resolveClientIp } from '../src/client-ip.js';
import { withSavepoint, createFailureCollector } from '../src/savepoint.js';
import { withoutSecretFields } from '../src/public-rows.js';
import { getRuntimeConfigErrors } from '../src/config.js';
import { isLoginLocked, LOGIN_MAX_FAILURES } from '../src/security.js';

const source = (path) => readFile(new URL(`../src/${path}`, import.meta.url), 'utf8');

function fakeClient({ failOn } = {}) {
  const queries = [];
  return {
    queries,
    async query(sql) {
      queries.push(sql);
      if (failOn && sql.includes(failOn)) throw new Error(`boom: ${failOn}`);
      return { rows: [], rowCount: 0 };
    }
  };
}

// 1. Returning fleets must not wipe ships that stayed home.
test('returning fleets add survivors to the origin inventory instead of overwriting it', async () => {
  const combat = await source('combat.js');
  const returning = combat.slice(combat.indexOf('async function resolveReturningMission'), combat.indexOf('export async function processDueFleetMissions'));
  assert.match(returning, /addShipsToInventory\(client, mission\.owner_empire_id, mission\.origin_planet_id/);
  assert.doesNotMatch(returning, /setShipInventory/);
  const add = combat.slice(combat.indexOf('async function addShipsToInventory'), combat.indexOf('async function refundCombatCharge'));
  assert.match(add, /quantity=ship_inventory\.quantity\+EXCLUDED\.quantity/);
});

// 2. One poison row must not block the world.
test('withSavepoint rolls back only the failing item and reports the error', async () => {
  const client = fakeClient({ failOn: 'bad item' });
  const good = await withSavepoint(client, async () => { await client.query('good item'); return 7; });
  const bad = await withSavepoint(client, async () => { await client.query('bad item'); });
  assert.deepEqual(good, { ok: true, value: 7 });
  assert.equal(bad.ok, false);
  assert.match(bad.error.message, /bad item/);
  assert.ok(client.queries.some((sql) => /^ROLLBACK TO SAVEPOINT orvanta_sp_\d+$/.test(sql)));
  assert.equal(client.queries.filter((sql) => sql.startsWith('ROLLBACK TO')).length, 1);
});

test('failure collector keeps processing after a failed item', async () => {
  const client = fakeClient({ failOn: 'item 2' });
  const errors = [];
  const guard = createFailureCollector({ error: (...args) => errors.push(args.join(' ')) });
  const processed = [];
  for (const id of [1, 2, 3]) {
    await guard.run(client, `item ${id}`, async () => { await client.query(`item ${id}`); processed.push(id); });
  }
  assert.deepEqual(processed, [1, 3]);
  assert.deepEqual(guard.failures.map((f) => f.scope), ['item 2']);
  assert.equal(errors.length, 1);
});

test('worker isolates every stage and every looped item, and records failures in its heartbeat', async () => {
  const worker = await source('worker.js');
  for (const stage of ['construction', 'research', 'ships', 'defense_jobs', 'alliance_defense', 'expeditions', 'planet_economy',
    'fleet_missions', 'npc_pve_missions', 'pirate_raids', 'trade_convoys', 'diplomacy', 'sector_operations', 'mega_projects']) {
    assert.match(worker, new RegExp(`name: '${stage}'`));
  }
  assert.doesNotMatch(worker, /name: 'seasons'/, 'the persistent universe must not run a season rotation stage');
  assert.match(worker, /await guard\.run\(client, `stage \$\{stage\.name\}`, \(\) => stage\.run\(client\)\)/);
  // Plan item O3: defenses and allied fleets are in place before attacks land.
  assert.ok(worker.indexOf("name: 'defense_jobs'") < worker.indexOf("name: 'fleet_missions'"));
  assert.ok(worker.indexOf("name: 'alliance_defense'") < worker.indexOf("name: 'fleet_missions'"));
  for (const scope of ['building_job', 'research_job', 'ship_job', 'expedition', 'planet_economy']) {
    assert.match(worker, new RegExp(`guard\\.run\\(client, \`${scope} `));
  }
  assert.match(worker, /last_error=EXCLUDED\.last_error/);
  const combat = await source('combat.js');
  assert.match(combat, /await runIsolated\(client, `fleet_mission \$\{mission\.id\}`, \(\) => \(\s*mission\.status === 'outbound'/);
  // Plan item Y3: the other looping stages isolate each item too.
  for (const [file, scope] of [['defense.js', 'defense_job'], ['npc-contracts.js', 'npc_pve_mission'], ['trade.js', 'trade_convoy'],
    ['diplomacy.js', 'diplomacy_envoy'], ['diplomacy.js', 'diplomacy_treaty'], ['alliance-defense.js', 'alliance_defense_arrival'],
    ['sectors.js', 'sector_operation'], ['sectors.js', 'mega_project']]) {
    assert.match(await source(file), new RegExp(`runIsolated\\(client, \`${scope} `), `${file} isolates ${scope}`);
  }
});

// 3. Seeds never leave the server.
test('mission responses never include the battle or expedition seed', async () => {
  const row = { id: 'm1', seed: 123456, request_hash: 'abc', status: 'outbound' };
  assert.deepEqual(withoutSecretFields(row), { id: 'm1', status: 'outbound' });
  assert.equal(row.seed, 123456, 'the original row is not mutated');
  const combat = await source('combat.js');
  assert.match(combat, /return \{ replayed: true, mission: withoutSecretFields\(previous\.rows\[0\]\) \}/);
  assert.match(combat, /return \{ replayed: false, mission: withoutSecretFields\(mission\),/);
  assert.match(combat, /return \{ mission: withoutSecretFields\(updated\.rows\[0\]\), returnSeconds/);
  const game = await source('game.js');
  assert.match(game, /expedition: withoutSecretFields\(expedition\.rows\[0\]\)/);
  const moonGame = await source('moon-game.js');
  assert.match(moonGame, /import \{ withoutSecretFields \} from '\.\/public-rows\.js'/);
  assert.match(moonGame, /mission: withoutSecretFields\(mission\.rows\[0\]\), distance, flightSeconds/);
  const contracts = await source('npc-contracts.js');
  assert.match(contracts, /replayed: true, mission: withoutSecretFields\(row\)/);
  assert.match(contracts, /replayed: false, mission: withoutSecretFields\(mission\.rows\[0\]\)/);
});

// 4. Production is settled before spending, granting or changing levels.
test('spending, grants and level changes settle the planet economy first', async () => {
  const game = await source('game.js');
  for (const fn of ['startBuilding', 'startResearch', 'startShipJob', 'startExpedition']) {
    const start = game.indexOf(`export async function ${fn}`);
    const body = game.slice(start, game.indexOf('\nexport async function', start + 10));
    const settleAt = body.indexOf('settlePlanetEconomy(client');
    assert.ok(settleAt > 0, `${fn} settles the planet`);
    const firstCheck = Math.min(...['canAfford(', 'settled.plasma'].map((needle) => body.indexOf(needle)).filter((i) => i >= 0));
    assert.ok(settleAt < firstCheck, `${fn} settles before checking affordability`);
  }
  const worker = await source('worker.js');
  const construction = worker.slice(worker.indexOf('async function processConstruction'), worker.indexOf('async function processResearch'));
  assert.ok(construction.indexOf('lockAndSettlePlanetUntil(client, job.planet_id, job.completes_at)') < construction.indexOf('INSERT INTO buildings'));
  const research = worker.slice(worker.indexOf('async function processResearch'), worker.indexOf('async function processShips'));
  assert.ok(research.indexOf("settlePlanetEconomy(client, planet, { until: job.completes_at })") < research.indexOf('INSERT INTO technologies'));
  assert.match(await source('store.js'), /settlePlanetEconomy\(client, planetResult\.rows\[0\]\)/);
});

// 5. Rate limits see the real client behind a trusted proxy; accounts lock after repeated failures.
test('client address ignores X-Forwarded-For unless the peer is a trusted proxy', () => {
  assert.equal(resolveClientIp('203.0.113.9', '198.51.100.1', []), '203.0.113.9');
  assert.equal(resolveClientIp('203.0.113.9', '198.51.100.1', ['10.0.0.2']), '203.0.113.9', 'untrusted peer cannot spoof');
  assert.equal(resolveClientIp('::ffff:10.0.0.2', '198.51.100.1', ['10.0.0.2']), '198.51.100.1');
  assert.equal(resolveClientIp('10.0.0.2', '6.6.6.6, 198.51.100.1, 10.0.0.3', ['10.0.0.2', '10.0.0.3']), '198.51.100.1', 'rightmost untrusted hop wins');
  assert.equal(resolveClientIp('10.0.0.2', 'not-an-ip', ['10.0.0.2']), '10.0.0.2');
  assert.equal(resolveClientIp('10.0.0.2', '', ['10.0.0.2']), '10.0.0.2');
  assert.equal(resolveClientIp(undefined, undefined, []), 'unknown');
  assert.equal(normalizeIp('[2001:db8::1]'), '2001:db8::1');
});

test('TRUSTED_PROXY_IPS is parsed and invalid entries fail config validation', () => {
  assert.deepEqual(parseTrustedProxies(' 10.0.0.2, ::1 ,bogus'), { valid: ['10.0.0.2', '::1'], invalid: ['bogus'] });
  const errors = getRuntimeConfigErrors({ nodeEnv: 'test', port: 3000, sessionTtlDays: 14, databaseUrl: '', invalidTrustedProxies: ['bogus'] });
  assert.ok(errors.some((error) => error.includes('TRUSTED_PROXY_IPS')));
});

test('login checks the account lock, records failures and resets on success', async () => {
  const now = new Date('2026-12-12T12:00:00Z');
  assert.equal(isLoginLocked({ login_locked_until: '2026-12-12T12:05:00Z' }, now), true);
  assert.equal(isLoginLocked({ login_locked_until: '2026-12-12T11:55:00Z' }, now), false);
  assert.equal(isLoginLocked({ login_locked_until: null }, now), false);
  assert.ok(LOGIN_MAX_FAILURES >= 5 && LOGIN_MAX_FAILURES <= 20);
  const server = await source('server.js');
  const login = server.slice(server.indexOf("path === '/api/auth/login'"), server.indexOf("path === '/api/auth/logout'"));
  assert.match(login, /resolveClientIp|rateLimit\(req, 'login', 12/);
  assert.match(login, /rateLimit\(req, 'login-account', \d+, [^)]*\{ scope: `account:\$\{email\}` \}\)/);
  assert.ok(login.indexOf('isLoginLocked(lock)') < login.indexOf('verifyPassword('), 'locked sign-ins are refused before the password is checked');
  // The lock is per (email, client address), and an unknown email fails, and is timed, like a wrong password (O4).
  assert.match(login, /loginLockState\(pool, email, ip\)/);
  assert.match(login, /await recordFailedLogin\(pool, email, ip\)/);
  assert.match(login, /clearFailedLogins\(client, email, ip\)/);
  assert.match(login, /verifyPassword\(password, account\?\.password_hash \|\| await dummyPasswordHash\(\)\)/);
  assert.doesNotMatch(server, /const ip = req\.socket\.remoteAddress/);
  const migration = await readFile(new URL('../migrations/012_login_lockout.sql', import.meta.url), 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS failed_login_count/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS login_locked_until/);
});
