// Static and unit checks for the phase 0 hygiene fixes: one version source, readiness that follows the
// newest migration, atomic migrations, compose migration step and the small review fixes.
import test from 'node:test';
import { clientFiles } from './helpers/client-source.js';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { VERSION } from '../src/version.js';
import { listMigrationVersions, unwrapTransaction } from '../src/migrations.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('the release version comes from package.json only', async () => {
  const pkg = JSON.parse(await read('package.json'));
  assert.equal(VERSION, pkg.version);
  for (const file of ['src/server.js', 'src/db.js', 'src/worker-runner.js', ...(await clientFiles())]) {
    assert.doesNotMatch(await read(file), /\d+\.\d+\.\d+-rc\.\d+/, `${file} must not hard-code a release version`);
  }
  assert.match(await read('src/server.js'), /renderIndexHtml\([\s\S]*?version: VERSION/);
  assert.match(await read('src/static-files.js'), /replaceAll\('__ORVANTA_VERSION__', version\)/);
});

test('migration versions are listed in apply order and readiness needs the newest one', async () => {
  const files = (await readdir(new URL('../migrations', import.meta.url))).filter((name) => name.endsWith('.sql')).sort();
  const versions = listMigrationVersions();
  assert.deepEqual(versions, files.map((name) => name.replace(/\.sql$/, '')));
  const server = await read('src/server.js');
  assert.doesNotMatch(server, /version='0\d\d_/);
});

test('migration files are unwrapped so the migrator owns the transaction', async () => {
  assert.equal(unwrapTransaction('BEGIN;\nCREATE TABLE a(id int);\nCOMMIT;\n').trim(), 'CREATE TABLE a(id int);');
  assert.equal(unwrapTransaction('SELECT 1;'), 'SELECT 1;');
  for (const version of listMigrationVersions()) {
    const body = unwrapTransaction(await read(`migrations/${version}.sql`));
    assert.doesNotMatch(body, /^\s*(BEGIN|COMMIT)\s*;/im, `${version} still carries its own BEGIN/COMMIT`);
  }
  const migrator = await read('src/migrate.js');
  assert.match(migrator, /query\('BEGIN'\)[\s\S]*unwrapTransaction\(sql\)[\s\S]*INSERT INTO schema_migrations[\s\S]*query\('COMMIT'\)/);
  assert.match(migrator, /query\('ROLLBACK'\)/);
});

test('compose migrates before the API and worker start, and containers run node directly', async () => {
  const compose = await read('docker-compose.yml');
  assert.match(compose, /^  migrate:\n[\s\S]*command: \["node", "src\/migrate\.js"\]/m);
  assert.equal(compose.match(/migrate:\n        condition: service_completed_successfully/g)?.length, 2);
  assert.match(compose, /command: \["node", "src\/server\.js"\]/);
  assert.match(compose, /command: \["node", "src\/worker-runner\.js"\]/);
  assert.match(await read('Dockerfile'), /^CMD \["node", "src\/server\.js"\]$/m);
});

test('small review fixes stay in place', async () => {
  assert.doesNotMatch(await read('src/galaxy.js'), /new Error\(/);
  assert.doesNotMatch(await read('src/npc-contracts.js'), /function relationStatus/);
  // Plan item D2: relation writes moved to src/npc-reputation-db.js, which still takes the shared rule.
  assert.match(await read('src/npc-reputation-db.js'), /import \{ relationStatus \} from '\.\/npc-policy\.js'/);
  assert.doesNotMatch(await read('src/npc-reputation-db.js'), /function relationStatus/);
  assert.doesNotMatch(await read('src/social.js'), /ensureNotBlocked/);
});
