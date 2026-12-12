// PostgreSQL checks for the phase 0 hygiene fixes. They run only when ORVANTA_TEST_DATABASE_URL points at a
// server where the user may create databases; each run migrates a throwaway database and drops it afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const adminUrl = process.env.ORVANTA_TEST_DATABASE_URL;

if (!adminUrl) {
  test('PostgreSQL hygiene suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const dbName = `orvanta_hygiene_${process.pid}_${randomBytes(3).toString('hex')}`;
  const testUrl = new URL(adminUrl);
  testUrl.pathname = `/${dbName}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${dbName}`);
  const root = fileURLToPath(new URL('..', import.meta.url));
  const migrate = () => spawnSync(process.execPath, ['src/migrate.js'], {
    cwd: root, encoding: 'utf8', env: { ...process.env, DATABASE_URL: testUrl.href, NODE_ENV: 'test' }
  });
  const migrated = migrate();
  assert.equal(migrated.status, 0, migrated.stderr || migrated.stdout);

  process.env.DATABASE_URL = testUrl.href;
  process.env.NODE_ENV = 'test';
  const { pool } = await import('../src/db.js');
  const { createEmpire } = await import('../src/game.js');
  const { getNearbyGalaxy } = await import('../src/galaxy.js');
  const { startNpcContract, listNpcContractMissions, getNpcContractMission } = await import('../src/npc-contracts.js');
  const { listMigrationVersions } = await import('../src/migrations.js');

  test.after(async () => {
    await pool.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
    await admin.end();
  });

  let counter = 0;
  async function createUser() {
    counter += 1;
    const tag = `${randomBytes(3).toString('hex')}${counter}`;
    const user = await pool.query(
      "INSERT INTO users(email,username,password_hash) VALUES($1,$2,'unused') RETURNING id", [`h${tag}@example.test`, `h${tag}`]
    );
    return { userId: user.rows[0].id, tag };
  }

  test('every migration is recorded and a second run applies nothing', async () => {
    const applied = await pool.query('SELECT version FROM schema_migrations ORDER BY version');
    assert.deepEqual(applied.rows.map((row) => row.version), listMigrationVersions());
    const again = migrate();
    assert.equal(again.status, 0, again.stderr || again.stdout);
    assert.doesNotMatch(again.stdout, /Applied migration/);
  });

  test('a new empire still spawns when every starter system is full', async () => {
    await pool.query("UPDATE galaxy_systems SET region='starter-full-test' WHERE region='starter'");
    try {
      const empires = [];
      for (let index = 0; index < 3; index += 1) {
        const { userId, tag } = await createUser();
        empires.push(await createEmpire(userId, { name: `Fall${tag}`, planetType: 'terran' }));
      }
      for (const { planet } of empires) {
        assert.ok(planet.system_x >= 9990 && planet.system_x <= 10010);
        assert.ok(planet.system_y >= 9990 && planet.system_y <= 10010);
      }
      const crowded = await pool.query(
        'SELECT count(*)::int AS count FROM planets GROUP BY system_x,system_y,planet_slot HAVING count(*) > 1'
      );
      assert.equal(crowded.rowCount, 0);
    } finally {
      await pool.query("UPDATE galaxy_systems SET region='starter' WHERE region='starter-full-test'");
    }
  });

  test('the galaxy view asks for an empire with a 409, not a 500', async () => {
    const { userId } = await createUser();
    await assert.rejects(getNearbyGalaxy(userId), (error) => error.status === 409 && error.code === 'EMPIRE_REQUIRED');
  });

  test('NPC contract responses do not reveal the mission seed', async () => {
    const { userId, tag } = await createUser();
    const { planet } = await createEmpire(userId, { name: `Pve${tag}`, planetType: 'terran' });
    await pool.query('UPDATE planets SET isotope=1000 WHERE id=$1', [planet.id]);
    const started = await startNpcContract(userId, 'asterion_convoy_escort', { originPlanetId: planet.id, ships: { scout: 1 } }, `pve-${tag}`);
    assert.equal('seed' in started.mission, false);
    assert.equal('request_hash' in started.mission, false);
    const [listed] = await listNpcContractMissions(userId);
    assert.equal('seed' in listed, false);
    const single = await getNpcContractMission(userId, started.mission.id);
    assert.equal('seed' in single, false);
    const stored = await pool.query('SELECT seed FROM npc_pve_missions WHERE id=$1', [started.mission.id]);
    assert.notEqual(stored.rows[0].seed, null, 'the seed is still stored server-side');
  });
}
