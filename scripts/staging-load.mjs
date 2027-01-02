// Staging load test. SCENARIO=read (default) hits read APIs with one account.
// SCENARIO=mixed spreads virtual users over several accounts, mixes in real writes
// (building, research, trade offer and cancel), samples how late due jobs resolve,
// and can check database invariants afterwards when INVARIANT_DATABASE_URL is set.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';

const baseUrl = String(process.env.BASE_URL || '').replace(/\/$/, '');
if (!baseUrl) throw new Error('BASE_URL is required.');
if (process.env.ORVANTA_STAGING_LOAD_CONFIRM !== 'YES') throw new Error('Set ORVANTA_STAGING_LOAD_CONFIRM=YES and target an isolated staging environment.');
const parsed = new URL(baseUrl);
if (parsed.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw new Error('Remote load tests require HTTPS.');
const scenario = process.env.SCENARIO === 'mixed' ? 'mixed' : 'read';
const vus = Math.max(1, Math.min(250, Number(process.env.VUS || 10)));
const durationSeconds = Math.max(5, Math.min(3600, Number(process.env.DURATION_SECONDS || 30)));
const maxErrorRate = Number(process.env.MAX_ERROR_RATE || 0.01);
const maxP95Ms = Number(process.env.MAX_P95_MS || 1500);
const maxReadP95Ms = Number(process.env.MAX_READ_P95_MS || 750);
const maxWriteP95Ms = Number(process.env.MAX_WRITE_P95_MS || 1500);
const maxJobLagSeconds = Number(process.env.MAX_JOB_LAG_SECONDS || 30);
const accountCount = scenario === 'mixed' ? Math.max(2, Math.min(vus, Number(process.env.ACCOUNTS || 5))) : 1;
const benchmarkAddress = (index) => `198.18.${Math.floor(index / 250)}.${(index % 250) + 1}`;
const writeShare = Math.max(0, Math.min(1, Number(process.env.WRITE_SHARE || 0.2)));
// Pause between one virtual user's requests, like a player reading the screen. 0 means back to back.
const thinkMs = Math.max(0, Math.min(30_000, Number(process.env.THINK_MS || 0)));
// Sign-up is limited per address. For a large local run, each account can come from its own address in the
// 198.18.0.0/15 benchmark range. The API only honours that header when TRUSTED_PROXY_IPS lists the loopback
// address, so this is refused for any remote target.
const spreadClientIps = process.env.LOAD_SPREAD_CLIENT_IPS === 'YES';
if (spreadClientIps && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw new Error('LOAD_SPREAD_CLIENT_IPS is only for a local API.');
const setupConcurrency = spreadClientIps ? Math.max(1, Math.min(16, Number(process.env.SETUP_CONCURRENCY || 8))) : 1;
const runId = randomBytes(5).toString('hex');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(path, { method = 'GET', body, cookie, headers = {}, timeoutMs = 10_000 } = {}) {
  const started = performance.now();
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      accept: 'application/json', ...(cookie ? { cookie } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}), ...(method === 'GET' ? {} : { origin: baseUrl }), ...headers
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, elapsed: performance.now() - started, path, json, headers: response.headers };
}

/** Register one disposable account and give it an empire. Waits out the sign-up rate limit if it is hit. */
async function createAccount(index) {
  const user = {
    email: `load-${runId}-${index}@example.test`,
    username: `load${runId}${index}`,
    password: `Orvanta-Load-${randomBytes(18).toString('base64url')}!`
  };
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: baseUrl, ...(spreadClientIps ? { 'x-forwarded-for': benchmarkAddress(index) } : {}) },
      body: JSON.stringify(user), signal: AbortSignal.timeout(15_000)
    });
    if (response.status === 429) {
      await response.arrayBuffer();
      await sleep(Math.max(1, Number(response.headers.get('retry-after') || 10)) * 1000);
      continue;
    }
    if (response.status !== 201) {
      const detail = (await response.text()).slice(0, 300);
      assert.fail(`load test account registration failed with ${response.status}: ${detail}`);
    }
    const cookieList = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [response.headers.get('set-cookie') || ''];
    const setCookie = cookieList.find((value) => value.startsWith('orvanta_session='));
    assert.ok(setCookie, 'registration did not set a session cookie');
    const cookie = setCookie.split(';', 1)[0];
    const empire = await request('/api/empire', { method: 'POST', cookie, body: { name: `Load ${runId} ${index}`, planetType: 'terran' }, timeoutMs: 15_000 });
    assert.equal(empire.status, 201, `load test empire creation failed with ${empire.status}`);
    const snapshot = await request('/api/empire', { cookie });
    return { ...user, cookie, planetId: snapshot.json?.planets?.[0]?.id };
  }
  throw new Error('load test account registration stayed rate limited');
}

const readRoutes = [
  '/api/me', '/api/empire', '/api/social/me', '/api/galaxy/nearby?radius=12',
  '/api/galaxy/npcs', '/api/npc/contracts', '/api/sectors',
  '/api/universe/current', '/api/rankings?category=empire&limit=10'
];

const writeActions = [
  (account) => request(`/api/planets/${account.planetId}/buildings`, { method: 'POST', cookie: account.cookie, body: { buildingKey: 'deep_bore' } }),
  (account) => request('/api/research', { method: 'POST', cookie: account.cookie, body: { planetId: account.planetId, technologyKey: 'alloy_science' } }),
  async (account) => {
    const offer = await request('/api/market/player-offers', {
      method: 'POST', cookie: account.cookie, headers: { 'idempotency-key': `load-${randomUUID()}` },
      body: { planetId: account.planetId, giveResource: 'metal', giveAmount: 10, wantResource: 'nanite', wantAmount: 10, expiresHours: 1 }
    });
    const offerId = offer.json?.offer?.id;
    if (offer.status >= 300 || !offerId) return offer;
    const cancel = await request(`/api/market/player-offers/${offerId}/cancel`, { method: 'POST', cookie: account.cookie });
    return { ...cancel, elapsed: offer.elapsed + cancel.elapsed, path: '/api/market/player-offers (+cancel)' };
  }
];

/** Seconds that the oldest due, still-active job in an empire snapshot has been waiting. */
function dueJobLagSeconds(snapshot) {
  if (!snapshot) return 0;
  const jobs = [snapshot.activeResearchJob, ...(snapshot.planets || []).map((planet) => planet.activeBuildingJob)].filter(Boolean);
  const now = Date.now();
  return jobs.reduce((worst, job) => Math.max(worst, (now - Date.parse(job.completes_at)) / 1000), 0);
}

const accounts = new Array(accountCount);
let nextAccount = 0;
const setupStarted = performance.now();
await Promise.all(Array.from({ length: setupConcurrency }, async () => {
  while (nextAccount < accountCount) {
    const index = nextAccount++;
    accounts[index] = await createAccount(index);
  }
}));
const setupSeconds = Number(((performance.now() - setupStarted) / 1000).toFixed(1));

const results = [];
let worstJobLagSeconds = 0;
const deadline = Date.now() + durationSeconds * 1000;
let requestIndex = 0;

/** One request by one virtual user, recorded in `results`. */
async function step(account, vu, writeIndex) {
  const isWrite = scenario === 'mixed' && randomInt(1_000_000) < writeShare * 1_000_000;
  const kind = isWrite ? 'write' : 'read';
  const path = readRoutes[(requestIndex++ + vu) % readRoutes.length];
  try {
    const result = isWrite ? await writeActions[writeIndex % writeActions.length](account) : await request(path, { cookie: account.cookie });
    if (!isWrite && path === '/api/empire') worstJobLagSeconds = Math.max(worstJobLagSeconds, dueJobLagSeconds(result.json));
    results.push({ kind, status: result.status, elapsed: result.elapsed, path: result.path, errorCode: result.json?.error || result.json?.code || null });
  } catch (error) {
    results.push({ kind, status: 0, elapsed: 10_000, path, error: error.message, errorCode: null });
  }
  return isWrite;
}

await Promise.all(Array.from({ length: vus }, async (_, vu) => {
  const account = accounts[vu % accounts.length];
  let writeIndex = vu;
  while (Date.now() < deadline) {
    if (await step(account, vu, writeIndex)) writeIndex += 1;
    if (thinkMs) await sleep(thinkMs / 2 + randomInt(Math.max(1, thinkMs)));
  }
}));

// After the load stops, every job that is already due must still resolve within the lag budget.
let drainSeconds = null;
if (scenario === 'mixed') {
  const drainStarted = Date.now();
  while (Date.now() - drainStarted < maxJobLagSeconds * 2000) {
    const snapshots = await Promise.all(accounts.map((account) => request('/api/empire', { cookie: account.cookie })));
    const lags = snapshots.map((snapshot) => dueJobLagSeconds(snapshot.json));
    worstJobLagSeconds = Math.max(worstJobLagSeconds, ...lags);
    if (lags.every((lag) => lag <= 0)) { drainSeconds = Number(((Date.now() - drainStarted) / 1000).toFixed(1)); break; }
    await sleep(1000);
  }
}

const invariantFailures = process.env.INVARIANT_DATABASE_URL ? await checkInvariants(process.env.INVARIANT_DATABASE_URL) : null;

async function checkInvariants(connectionString) {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    const checks = {
      negative_resources: 'SELECT count(*)::int AS n FROM planets WHERE LEAST(metal,nanite,plasma,data)<0',
      negative_ships: 'SELECT count(*)::int AS n FROM ship_inventory WHERE quantity<0',
      wallet_ledger_mismatch: `SELECT count(*)::int AS n FROM wallets w
         LEFT JOIN (SELECT user_id,sum(delta)::bigint AS total FROM wallet_ledger GROUP BY user_id) l ON l.user_id=w.user_id
        WHERE w.balance<>COALESCE(l.total,0)`,
      overdue_jobs: {
        text: `SELECT (SELECT count(*) FROM building_jobs WHERE status='active' AND completes_at<now()-($1::integer * interval '1 second'))
           + (SELECT count(*) FROM research_jobs WHERE status='active' AND completes_at<now()-($1::integer * interval '1 second'))
           + (SELECT count(*) FROM ship_jobs WHERE status='active' AND completes_at<now()-($1::integer * interval '1 second'))::int AS n`,
        values: [maxJobLagSeconds]
      },
      open_offers_without_escrow: "SELECT count(*)::int AS n FROM player_trade_offers WHERE status='open' AND give_amount<=0"
    };
    const failures = {};
    for (const [name, sql] of Object.entries(checks)) {
      const count = Number((await client.query(sql)).rows[0].n);
      if (count > 0) failures[name] = count;
    }
    return failures;
  } finally {
    await client.end();
  }
}

const percentile = (values, p) => {
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(1)) : 0;
};
const latency = (items) => {
  const durations = items.map((item) => item.elapsed);
  return { count: items.length, p50: percentile(durations, 0.50), p95: percentile(durations, 0.95), p99: percentile(durations, 0.99), max: Number(durations.reduce((worst, value) => Math.max(worst, value), 0).toFixed(1)) };
};
// 409 and 429 are the game refusing a move (busy queue, short on resources, rate limit). They are counted, not failed.
const refused = results.filter((item) => item.status === 409 || item.status === 429);
const refusedByReason = {};
const refusedByRoute = {};
for (const item of refused) {
  const reason = `${item.status}:${item.errorCode || 'UNCLASSIFIED'}`;
  refusedByReason[reason] = (refusedByReason[reason] || 0) + 1;
  refusedByRoute[item.path] = (refusedByRoute[item.path] || 0) + 1;
}
const failures = results.filter((item) => item.status < 200 || (item.status >= 400 && item.status !== 409 && item.status !== 429));
const reads = results.filter((item) => item.kind === 'read');
const writes = results.filter((item) => item.kind === 'write');
const summary = {
  status: 'MEASURED',
  scenario,
  baseUrl,
  accounts: accounts.length > 10 ? accounts.length : accounts.map((account) => account.username),
  setupSeconds,
  thinkMs,
  virtualUsers: vus,
  durationSeconds,
  totalRequests: results.length,
  requestsPerSecond: Number((results.length / durationSeconds).toFixed(2)),
  errorCount: failures.length,
  errorRate: Number((failures.length / Math.max(1, results.length)).toFixed(4)),
  serverErrors: results.filter((item) => item.status >= 500).length,
  refusedCount: refused.length,
  refusedByReason,
  refusedByRoute,
  latencyMs: latency(results),
  readLatencyMs: latency(reads),
  writeLatencyMs: latency(writes),
  routeP95Ms: Object.fromEntries([...new Set(results.map((item) => item.path))].sort((a, b) => a.localeCompare(b))
    .map((path) => [path, latency(results.filter((item) => item.path === path)).p95])),
  worstJobLagSeconds: Number(worstJobLagSeconds.toFixed(1)),
  drainSeconds,
  invariantFailures,
  failures: failures.slice(0, 20)
};
console.log(JSON.stringify(summary, null, 2));
if (process.env.REPORT_PATH) {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(process.env.REPORT_PATH, `${JSON.stringify(summary, null, 2)}\n`, { mode: 0o600 });
}

const problems = [];
if (summary.errorRate > maxErrorRate) problems.push(`errorRate ${summary.errorRate} > ${maxErrorRate}`);
if (summary.latencyMs.p95 > maxP95Ms) problems.push(`p95 ${summary.latencyMs.p95} ms > ${maxP95Ms} ms`);
if (scenario === 'mixed') {
  if (summary.serverErrors > 0) problems.push(`${summary.serverErrors} server errors`);
  if (summary.readLatencyMs.p95 > maxReadP95Ms) problems.push(`read p95 ${summary.readLatencyMs.p95} ms > ${maxReadP95Ms} ms`);
  if (summary.writeLatencyMs.p95 > maxWriteP95Ms) problems.push(`write p95 ${summary.writeLatencyMs.p95} ms > ${maxWriteP95Ms} ms`);
  if (summary.worstJobLagSeconds > maxJobLagSeconds || drainSeconds === null) problems.push(`due jobs waited ${summary.worstJobLagSeconds} s (limit ${maxJobLagSeconds} s)`);
  if (invariantFailures && Object.keys(invariantFailures).length) problems.push(`invariants failed: ${JSON.stringify(invariantFailures)}`);
}
if (problems.length) {
  console.error(`LOAD TEST FAIL (${scenario}): ${problems.join('; ')}.`);
  process.exitCode = 1;
} else {
  console.log(`LOAD TEST PASS (${scenario}).`);
}
