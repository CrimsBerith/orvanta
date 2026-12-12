// Creates and migrates a throwaway PostgreSQL database for an integration suite, and points this process
// at it. Returns null when ORVANTA_TEST_DATABASE_URL is unset, so the caller can skip its suite.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export async function createThrowawayDatabase(prefix) {
  const adminUrl = process.env.ORVANTA_TEST_DATABASE_URL;
  if (!adminUrl) return null;
  const dbName = `${prefix}_${process.pid}_${randomBytes(3).toString('hex')}`;
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${dbName}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const migrate = () => spawnSync(process.execPath, ['src/migrate.js'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, DATABASE_URL: testUrl.href, NODE_ENV: 'test' }
  });
  const migrated = migrate();
  assert.equal(migrated.status, 0, migrated.stderr || migrated.stdout);
  process.env.DATABASE_URL = testUrl.href;
  process.env.NODE_ENV = 'test';
  return {
    migrate,
    async drop(pool) {
      await pool.end();
      await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.end();
    }
  };
}
