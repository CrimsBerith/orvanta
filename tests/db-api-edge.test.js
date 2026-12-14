// PostgreSQL integration tests for the API edge: a rate limit shared by API instances, IDs checked
// before they reach the database, and readiness details hidden from public callers in production.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_edge');

if (!database) {
  test('PostgreSQL API edge suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { consumeRateLimit } = await import('../src/rate-limit.js');
  const { startBuilding, startResearch, startShipJob, startExpedition } = await import('../src/game.js');
  const { purchaseStoreProduct } = await import('../src/store.js');
  const { acceptPlayerTradeOffer, createPlayerTradeOffer } = await import('../src/social.js');
  const root = fileURLToPath(new URL('..', import.meta.url));
  const origin = 'https://orvanta.example.test';
  const servers = [];
  test.after(async () => {
    for (const child of servers) child.kill('SIGTERM');
    await database.drop(pool);
  });

  function freePort() {
    return new Promise((resolve, reject) => {
      const probe = createServer();
      probe.once('error', reject);
      probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)); });
    });
  }

  async function startApi() {
    const port = await freePort();
    const child = spawn(process.execPath, ['src/server.js'], {
      cwd: root,
      env: {
        ...process.env, NODE_ENV: 'production', PORT: String(port), APP_ORIGIN: origin, COOKIE_SECURE: 'true',
        PAYMENT_MODE: 'disabled', RUN_WORKER_IN_API: 'false', HEALTH_DETAILS_TOKEN: 'ops-secret-token'
      },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    servers.push(child);
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API did not start: ${output}`)), 15_000);
      const onData = (chunk) => { output += chunk; if (output.includes('listening on port')) { clearTimeout(timer); resolve(); } };
      child.stdout.on('data', onData);
      child.stderr.on('data', (chunk) => { output += chunk; });
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${output}`)); });
    });
    return `http://127.0.0.1:${port}`;
  }

  async function failedLogin(baseUrl, email) {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ email, password: 'not-the-password' })
    });
    return { status: response.status, body: await response.json(), retryAfter: response.headers.get('retry-after') };
  }

  test('a rate limit allows exactly max requests per window, also under parallel load', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 25 }, () => consumeRateLimit(pool, { subject: 'user:parallel', key: 'test', max: 10, windowMs: 60_000 }))
    );
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 10);
    for (const rejected of results.filter((result) => result.status === 'rejected')) {
      assert.equal(rejected.reason.code, 'RATE_LIMITED');
      assert.ok(rejected.reason.details.retryAfterSeconds >= 1);
    }
    // Another subject or key has its own budget.
    await consumeRateLimit(pool, { subject: 'user:other', key: 'test', max: 10, windowMs: 60_000 });
    await consumeRateLimit(pool, { subject: 'user:parallel', key: 'other-route', max: 10, windowMs: 60_000 });
  });

  test('two database pools (two API instances) share one budget, and an ended window starts over', async () => {
    const second = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
    try {
      const limit = { subject: 'ip:203.0.113.9', key: 'shared', max: 4, windowMs: 60_000 };
      for (const db of [pool, second, pool, second]) await consumeRateLimit(db, limit);
      await assert.rejects(consumeRateLimit(second, limit), { code: 'RATE_LIMITED' });
      await assert.rejects(consumeRateLimit(pool, limit), { code: 'RATE_LIMITED' });
      await pool.query("UPDATE api_rate_limits SET window_ends_at=now()-interval '1 second'");
      const fresh = await consumeRateLimit(second, limit);
      assert.equal(fresh.hits, 1);
      const stored = await pool.query('SELECT bucket FROM api_rate_limits');
      assert.ok(stored.rows.every((row) => /^[0-9a-f]{64}$/.test(row.bucket)));
    } finally {
      await second.end();
    }
  });

  test('malformed IDs are rejected before PostgreSQL sees them', async () => {
    const player = await createPlayer(pool, { prefix: 'id' });
    const bad = 'not-a-uuid';
    await assert.rejects(startBuilding(player.userId, bad, 'metal_mine'), { status: 400, code: 'INVALID_FIELD' });
    await assert.rejects(startResearch(player.userId, bad, 'energy'), { status: 400, code: 'INVALID_FIELD' });
    await assert.rejects(startShipJob(player.userId, '----', 'spark', 1), { status: 400, code: 'INVALID_FIELD' });
    await assert.rejects(startExpedition(player.userId, bad, 'resource_survey', 'SECTOR-07'), { status: 400, code: 'INVALID_FIELD' });
    await assert.rejects(acceptPlayerTradeOffer(player.userId, bad, player.planetId, idemKey('a')), { status: 400, code: 'INVALID_FIELD' });
    await assert.rejects(createPlayerTradeOffer(player.userId, { planetId: bad, giveResource: 'metal', giveAmount: 1, wantResource: 'nanite', wantAmount: 1 }, idemKey('o')), { status: 400, code: 'INVALID_FIELD' });
    const { STORE_PRODUCTS } = await import('../src/catalog.js');
    const resourceProduct = Object.keys(STORE_PRODUCTS).find((id) => STORE_PRODUCTS[id].effect.type === 'resources');
    await assert.rejects(purchaseStoreProduct(player.userId, { productId: resourceProduct, planetId: bad, idempotencyKey: idemKey('s') }), { status: 400, code: 'INVALID_FIELD' });
  });

  test('two API processes share the login limit, and public readiness hides operator details', async () => {
    const first = await startApi();
    const second = await startApi();
    const email = (attempt) => `nobody-${Date.now()}-${attempt}@example.test`;
    // The per-address login limit is 12 a minute; spread the attempts over both instances. Each try uses another
    // email so the per-account lockout (10 failures per email and address) stays out of the way.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const result = await failedLogin(attempt % 2 ? second : first, email(attempt));
      assert.equal(result.status, 401, JSON.stringify(result.body));
    }
    for (const baseUrl of [first, second]) {
      const limited = await failedLogin(baseUrl, email(99));
      assert.equal(limited.status, 429);
      assert.equal(limited.body.error, 'RATE_LIMITED');
      assert.ok(Number(limited.retryAfter) >= 1);
    }

    const publicReady = await fetch(`${first}/api/health/ready`);
    const publicBody = await publicReady.json();
    assert.deepEqual(Object.keys(publicBody).sort((a, b) => a.localeCompare(b)), ['schemaCurrent', 'service', 'status', 'version', 'workerFresh']);
    const wrongToken = await (await fetch(`${first}/api/health/ready`, { headers: { 'x-health-token': 'wrong' } })).json();
    assert.equal(wrongToken.paymentMode, undefined);
    const operator = await (await fetch(`${first}/api/health/ready`, { headers: { 'x-health-token': 'ops-secret-token' } })).json();
    assert.equal(operator.paymentMode, 'disabled');
    assert.equal(operator.npcMode, 'scripted');
    assert.equal(operator.schemaCurrent, true);
  });
}
