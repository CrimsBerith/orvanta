import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = process.cwd();
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('package exposes explicit staging and load verification commands', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['test:staging'], 'node scripts/staging-smoke.mjs');
  assert.equal(pkg.scripts['test:load'], 'node scripts/staging-load.mjs');
  assert.equal(pkg.scripts['wait:ready'], 'node scripts/wait-for-ready.mjs');
  assert.equal(pkg.version, read('VERSION').trim());
});

test('CI provisions PostgreSQL and runs migration, API, worker, smoke, load and image build', () => {
  const workflow = read('.github/workflows/ci.yml');
  for (const fragment of [
    'postgres:16-alpine', 'npm run verify', 'npm run db:migrate', 'npm start',
    'npm run worker', 'npm run wait:ready', 'npm run test:staging', 'npm run test:load',
    'docker build --pull'
  ]) assert.ok(workflow.includes(fragment), `CI workflow missing ${fragment}`);
  const actionRefs = [...workflow.matchAll(/^\s+uses:\s*([^\s#]+)/gm)].map((match) => match[1]);
  assert.ok(actionRefs.includes('actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02'));
  for (const actionRef of actionRefs) {
    assert.match(actionRef, /^actions\/[^@]+@[a-f0-9]{40}$/i, `GitHub Action is not pinned to a commit: ${actionRef}`);
  }
});

test('smoke harness has explicit consent, remote HTTPS guard and two-player idempotency/concurrency flows', () => {
  const smoke = read('scripts/staging-smoke.mjs');
  assert.ok(smoke.includes("ORVANTA_STAGING_SMOKE_CONFIRM !== 'YES'"));
  assert.ok(smoke.includes('createStagingTarget(baseUrl)'));
  assert.ok(smoke.includes('stagingTarget.apiUrl(path)'));
  assert.ok(smoke.includes('/api/auth/register'));
  assert.ok(smoke.includes('/api/npc/contracts/asterion_convoy_escort/launch'));
  assert.ok(smoke.includes('Promise.allSettled'));
  assert.ok(smoke.includes('exactly one concurrent acceptance should win'));
  assert.ok(smoke.includes('idempotent replay'));
});

test('load harness caps concurrency and duration and records useful latency/error metrics', () => {
  const load = read('scripts/staging-load.mjs');
  assert.ok(load.includes('Math.min(250'));
  assert.ok(load.includes('Math.min(3600'));
  assert.ok(load.includes('p50'));
  assert.ok(load.includes('p95'));
  assert.ok(load.includes('p99'));
  assert.ok(load.includes('errorRate'));
  assert.ok(load.includes('errorCode: result.json?.error || result.json?.code || null'));
  assert.ok(load.includes('refusedByReason'));
  assert.ok(load.includes('refusedByRoute'));
  assert.ok(load.includes("ORVANTA_STAGING_LOAD_CONFIRM !== 'YES'"));
  assert.ok(load.includes("'/api/universe/current'"), 'read baseline uses the supported universe endpoint');
  assert.ok(!load.includes("'/api/seasons/current'"), 'read baseline must not call the removed seasons endpoint');
});

test('container build is lockfile-driven and non-root', () => {
  const dockerfile = read('Dockerfile');
  assert.ok(dockerfile.includes('COPY package.json package-lock.json ./'));
  assert.ok(dockerfile.includes('npm ci --omit=dev'));
  assert.ok(dockerfile.includes('USER node'));
});

test('mixed load scenario gates server errors, read/write p95, due-job lag and invariants', () => {
  const load = read('scripts/staging-load.mjs');
  for (const marker of ["SCENARIO === 'mixed'", 'MAX_READ_P95_MS', 'MAX_WRITE_P95_MS', 'MAX_JOB_LAG_SECONDS', 'INVARIANT_DATABASE_URL', 'wallet_ledger_mismatch', 'serverErrors']) {
    assert.ok(load.includes(marker), `${marker} missing`);
  }
  const ci = read('.github/workflows/ci.yml');
  assert.ok(ci.includes('SCENARIO: mixed'));
});

test('CI captures SonarCloud check annotations in its evidence artifact', () => {
  const workflow = read(' .github/workflows/ci.yml'.trim());
  assert.ok(workflow.includes('checks: read'));
  assert.ok(workflow.includes('node scripts/collect-sonar-annotations.mjs'));
  assert.ok(workflow.includes('REPORT_PATH: artifacts/sonar-annotations.json'));
  assert.ok(workflow.includes('artifacts/'));
  const collector = read('scripts/collect-sonar-annotations.mjs');
  assert.ok(collector.includes("const CHECK_NAME = 'SonarCloud Code Analysis'"));
  assert.ok(collector.includes('authorization: `Bearer ${token}`'));
});

test('CI signs in as a canary player on an API started against the restored database', () => {
  const restore = read('scripts/restore-smoke.mjs');
  assert.ok(restore.includes("ORVANTA_RESTORE_SMOKE_CONFIRM !== 'YES'"));
  assert.ok(restore.includes("'/api/auth/login'"));
  const ci = read('.github/workflows/ci.yml');
  assert.ok(ci.includes('node scripts/restore-smoke.mjs seed'));
  assert.ok(ci.includes('node scripts/restore-smoke.mjs verify'));
  assert.ok(ci.indexOf('restore-smoke.mjs seed') < ci.indexOf('npm run test:backup-restore'));
});
