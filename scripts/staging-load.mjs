import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';

const baseUrl = String(process.env.BASE_URL || '').replace(/\/$/, '');
if (!baseUrl) throw new Error('BASE_URL is required.');
if (process.env.ORVANTA_STAGING_LOAD_CONFIRM !== 'YES') throw new Error('Set ORVANTA_STAGING_LOAD_CONFIRM=YES and target an isolated staging environment.');
const parsed = new URL(baseUrl);
if (parsed.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(parsed.hostname)) throw new Error('Remote load tests require HTTPS.');
const vus = Math.max(1, Math.min(100, Number(process.env.VUS || 10)));
const durationSeconds = Math.max(5, Math.min(3600, Number(process.env.DURATION_SECONDS || 30)));
const maxErrorRate = Number(process.env.MAX_ERROR_RATE || 0.01);
const maxP95Ms = Number(process.env.MAX_P95_MS || 1500);
const runId = randomBytes(5).toString('hex');
const user = {
  email: `load-${runId}@example.test`,
  username: `load${runId}`,
  password: `Orvanta-Load-${randomBytes(18).toString('base64url')}!`
};

async function call(path, options = {}) {
  const started = performance.now();
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), cookie: sessionCookie, accept: 'application/json' },
    signal: AbortSignal.timeout(10_000)
  });
  const elapsed = performance.now() - started;
  await response.arrayBuffer();
  return { status: response.status, elapsed, path };
}

const registrationResponse = await fetch(`${baseUrl}/api/auth/register`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: baseUrl },
  body: JSON.stringify(user),
  signal: AbortSignal.timeout(15_000)
});
assert.equal(registrationResponse.status, 201, `load test account registration failed with ${registrationResponse.status}`);
const cookieList = typeof registrationResponse.headers.getSetCookie === 'function' ? registrationResponse.headers.getSetCookie() : [registrationResponse.headers.get('set-cookie') || ''];
const setCookie = cookieList.find((value) => value.startsWith('orvanta_session='));
assert.ok(setCookie, 'registration did not set a session cookie');
const sessionCookie = setCookie.split(';', 1)[0];
const empireResponse = await fetch(`${baseUrl}/api/empire`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', origin: baseUrl, cookie: sessionCookie },
  body: JSON.stringify({ name: `Load Test ${runId}`, planetType: 'terran' }),
  signal: AbortSignal.timeout(15_000)
});
assert.equal(empireResponse.status, 201, `load test empire creation failed with ${empireResponse.status}`);

const routes = [
  '/api/me', '/api/empire', '/api/social/me', '/api/galaxy/nearby?radius=12',
  '/api/galaxy/npcs', '/api/npc/contracts', '/api/sectors',
  '/api/seasons/current', '/api/rankings?category=empire&limit=10'
];
const results = [];
const deadline = Date.now() + durationSeconds * 1000;
let requestIndex = 0;

await Promise.all(Array.from({ length: vus }, async (_, vu) => {
  while (Date.now() < deadline) {
    const path = routes[(requestIndex++ + vu) % routes.length];
    try {
      results.push(await call(path));
    } catch (error) {
      results.push({ status: 0, elapsed: 10_000, path, error: error.message });
    }
  }
}));

const durations = results.map((item) => item.elapsed).sort((a, b) => a - b);
const failures = results.filter((item) => item.status < 200 || item.status >= 400);
const percentile = (p) => durations.length ? durations[Math.min(durations.length - 1, Math.ceil(p * durations.length) - 1)] : 0;
const summary = {
  status: 'MEASURED',
  baseUrl,
  disposableUsername: user.username,
  virtualUsers: vus,
  durationSeconds,
  totalRequests: results.length,
  requestsPerSecond: Number((results.length / durationSeconds).toFixed(2)),
  errorCount: failures.length,
  errorRate: Number((failures.length / Math.max(1, results.length)).toFixed(4)),
  latencyMs: { p50: Number(percentile(0.50).toFixed(1)), p95: Number(percentile(0.95).toFixed(1)), p99: Number(percentile(0.99).toFixed(1)), max: Number((durations.at(-1) || 0).toFixed(1)) },
  failures: failures.slice(0, 20)
};
console.log(JSON.stringify(summary, null, 2));
if (process.env.REPORT_PATH) {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(process.env.REPORT_PATH, `${JSON.stringify(summary, null, 2)}\n`, { mode: 0o600 });
}
if (summary.errorRate > maxErrorRate || summary.latencyMs.p95 > maxP95Ms) {
  console.error(`LOAD TEST FAIL: allowed errorRate <= ${maxErrorRate}; p95 <= ${maxP95Ms} ms.`);
  process.exitCode = 1;
} else {
  console.log(`LOAD TEST PASS: errorRate <= ${maxErrorRate}; p95 <= ${maxP95Ms} ms.`);
}
