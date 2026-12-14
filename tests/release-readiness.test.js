import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getRuntimeConfigErrors, validateRuntimeConfig } from '../src/config.js';

const validProduction = {
  nodeEnv: 'production', port: 3000, sessionTtlDays: 14,
  appOrigin: 'https://staging.orvanta.example',
  databaseUrl: 'postgres://orvanta:secret@db.internal:5432/orvanta',
  cookieSecure: true, runWorkerInApi: false,
  paymentMode: 'disabled', simulatedPayments: false
};

test('production config accepts HTTPS, secure cookies, separate worker and disabled payments', () => {
  assert.deepEqual(getRuntimeConfigErrors(validProduction), []);
  assert.equal(validateRuntimeConfig(validProduction), true);
});

test('production config rejects insecure origins, missing database and embedded worker', () => {
  const errors = getRuntimeConfigErrors({ ...validProduction, appOrigin: 'http://orvanta.example', databaseUrl: '', cookieSecure: false, runWorkerInApi: true });
  assert.ok(errors.some((item) => item.includes('DATABASE_URL')));
  assert.ok(errors.some((item) => item.includes('HTTPS')));
  assert.ok(errors.some((item) => item.includes('COOKIE_SECURE')));
  assert.ok(errors.some((item) => item.includes('separate worker')));
});

test('production config rejects APP_ORIGIN paths and query strings', () => {
  const errors = getRuntimeConfigErrors({ ...validProduction, appOrigin: 'https://staging.orvanta.example/game?x=1' });
  assert.ok(errors.some((item) => item.includes('no path, query or credentials')));
});

test('production config forbids simulated or unconfigured payments', () => {
  const errors = getRuntimeConfigErrors({ ...validProduction, paymentMode: 'simulated', simulatedPayments: true });
  assert.ok(errors.some((item) => item.includes('Simulated payments')));
  assert.ok(errors.some((item) => item.includes('Real payments remain disabled')));
});

test('worker uses a session advisory lock, commits each stage on its own and persists heartbeats', async () => {
  const worker = await readFile(new URL('../src/worker.js', import.meta.url), 'utf8');
  assert.match(worker, /pg_try_advisory_lock\(\$1,\$2\)/);
  assert.match(worker, /pg_advisory_unlock\(\$1,\$2\)/);
  assert.match(worker, /client\.release\(broken \? true : undefined\)/, 'a connection that may still hold the lock is closed');
  assert.match(worker, /await client\.query\('BEGIN'\);[\s\S]*?await client\.query\('COMMIT'\);/);
  assert.match(worker, /service_heartbeats/);
  assert.match(worker, /return \{ acquired: false \}/);
});

test('API does not embed worker in production and exposes liveness/readiness probes', async () => {
  const server = await readFile(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(server, /config\.runWorkerInApi \? startWorker\(\) : null/);
  assert.match(server, /\/api\/health\/live/);
  assert.match(server, /\/api\/health\/ready/);
  assert.match(server, /EXISTS\(SELECT 1 FROM schema_migrations WHERE version=\$1\)/);
  assert.match(server, /REQUIRED_MIGRATION = listMigrationVersions\(\)\.at\(-1\)/);
  assert.match(server, /ORIGIN_REQUIRED/);
  assert.match(server, /nonce-\$\{cspNonce\}/);
});

test('migrations are serialized by a PostgreSQL advisory lock', async () => {
  const migrator = await readFile(new URL('../src/migrate.js', import.meta.url), 'utf8');
  assert.match(migrator, /pg_advisory_lock/);
  assert.match(migrator, /pg_advisory_unlock/);
});

test('runtime readiness migration records worker heartbeats and required indexes', async () => {
  const migration = await readFile(new URL('../migrations/011_runtime_readiness.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS service_heartbeats/);
  assert.match(migration, /last_completed_at/);
  assert.match(migration, /wallet_ledger_type_created_idx/);
});

test('production container has a separate API and worker service with local-only database port', async () => {
  const compose = await readFile(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
  assert.match(compose, /^  api:/m);
  assert.match(compose, /^  worker:/m);
  assert.match(compose, /127\.0\.0\.1:5432:5432/);
  assert.match(compose, /RUN_WORKER_IN_API: "false"/);
  assert.match(dockerfile, /USER node/);
});
