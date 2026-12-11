import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const script = await readFile(new URL('../scripts/backup-restore-drill.sh', import.meta.url), 'utf8');
const sql = await readFile(new URL('../scripts/restore-invariants.sql', import.meta.url), 'utf8');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');

test('backup restore drill requires explicit staging and destructive-operation confirmation', () => {
  assert.match(script, /ORVANTA_SOURCE_IS_STAGING/);
  assert.match(script, /ORVANTA_BACKUP_RESTORE_CONFIRM/);
  assert.match(script, /source_db.*restore_db/s);
  assert.match(script, /source_db.*!=.*restore_db/s);
  assert.match(script, /pg_dump --format=custom/);
  assert.match(script, /pg_restore --clean --if-exists/);
  assert.match(script, /\{\s*printf 'PASS\\n'/);
  assert.match(script, /completed_at_utc=%s\\n/);
  assert.doesNotMatch(script, /\\\\\s*\n\s*\"\$source_db\"/);
});

test('restore drill runs post-restore invariants and writes a restricted backup', () => {
  assert.match(script, /chmod 700/);
  assert.match(script, /chmod 600/);
  assert.match(script, /restore-invariants\.sql/);
  assert.match(sql, /011_runtime_readiness/);
  assert.match(sql, /metal < 0 OR crystal < 0 OR isotope < 0 OR data < 0/);
  assert.match(sql, /wallets with negative balances/);
  assert.match(script, /for table in schema_migrations users empires planets wallets wallet_ledger/);
  assert.match(script, /source_count.*restored_count/s);
});

test('package exposes the operator backup restore drill command', () => {
  assert.equal(pkg.scripts['test:backup-restore'], 'bash scripts/backup-restore-drill.sh');
});


test('GitHub Actions runs the real PostgreSQL restore drill after staging smoke and load checks', () => {
  const smoke = workflow.indexOf('Two-account staging smoke journey');
  const load = workflow.indexOf('Short read-load baseline');
  const restore = workflow.indexOf('PostgreSQL backup, restore and data-parity drill');
  const image = workflow.indexOf('Build immutable application image');
  assert.ok(smoke >= 0 && load > smoke && restore > load && image > restore);
  assert.match(workflow, /postgres:16-alpine/);
  assert.match(workflow, /docker run --rm --network host/);
  assert.match(workflow, /for tool in pg_dump pg_restore psql createdb/);
  assert.match(workflow, /export PATH=\"\$client_bin:\$PATH\"/);
  assert.match(workflow, /createdb .*orvanta_restore/);
  assert.match(workflow, /ORVANTA_SOURCE_IS_STAGING: YES/);
  assert.match(workflow, /ORVANTA_BACKUP_RESTORE_CONFIRM: YES/);
  assert.match(workflow, /RESTORE_DATABASE_URL: postgres:\/\/.*orvanta_restore/);
  assert.match(workflow, /backup-restore-drill\.txt/);
});


test('backup restore drill refuses an unmarked source before invoking PostgreSQL tools', () => {
  assert.throws(() => execFileSync('bash', ['scripts/backup-restore-drill.sh'], {
    cwd: new URL('..', import.meta.url),
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: 'postgres://orvanta_test:password@127.0.0.1/orvanta_source',
      RESTORE_DATABASE_URL: 'postgres://orvanta_test:password@127.0.0.1/orvanta_restore',
      ORVANTA_SOURCE_IS_STAGING: 'NO',
      ORVANTA_BACKUP_RESTORE_CONFIRM: 'YES'
    },
    stdio: 'pipe'
  }), (error) => {
    assert.equal(error.status, 2);
    assert.match(error.stderr.toString(), /source is not explicitly marked staging/);
    return true;
  });
});

test('backup restore drill refuses identical source and restore database names', () => {
  assert.throws(() => execFileSync('bash', ['scripts/backup-restore-drill.sh'], {
    cwd: new URL('..', import.meta.url),
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: 'postgres://orvanta_test:password@127.0.0.1/orvanta_same',
      RESTORE_DATABASE_URL: 'postgres://orvanta_test:password@127.0.0.1/orvanta_same',
      ORVANTA_SOURCE_IS_STAGING: 'YES',
      ORVANTA_BACKUP_RESTORE_CONFIRM: 'YES'
    },
    stdio: 'pipe'
  }), (error) => {
    assert.equal(error.status, 2);
    assert.match(error.stderr.toString(), /source and restore database names must differ/);
    return true;
  });
});
