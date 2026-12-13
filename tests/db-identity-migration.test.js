// Migration 015 renames resources, buildings, ships, defenses and technologies. This suite builds a
// database at migration 014, records what the seeded rows hold under the old names, runs the migrator
// and checks that every value arrives under its new name and nothing is lost.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { listMigrationVersions, migrationsDir, unwrapTransaction } from '../src/migrations.js';

const adminUrl = process.env.ORVANTA_TEST_DATABASE_URL;
const OLD_TO_NEW_BUILDINGS = {
  metal_extractor: 'deep_bore', crystal_synthesizer: 'nanite_hive', isotope_extractor: 'star_siphon',
  solar_array: 'energy_core', research_lab: 'codex', shipyard: 'slipway', data_archive: 'memory_core', orbital_dock: 'orbital_ring'
};
const OLD_TO_NEW_SHIPS = { scout: 'spark', interceptor: 'falcon', fighter: 'lance', frigate: 'bastion', explorer: 'wayfarer' };
const OLD_TO_NEW_RESOURCES = { metal: 'metal', crystal: 'nanite', isotope: 'plasma', data: 'data' };

const sumBy = (rows, key, map) => rows.reduce((acc, row) => {
  const name = map[row[key]] ?? row[key];
  acc[name] = (acc[name] || 0) + Number(row.total);
  return acc;
}, {});

if (!adminUrl) {
  test('identity migration suite needs ORVANTA_TEST_DATABASE_URL', { skip: true }, () => {});
} else {
  test('migration 015 converts existing data to the new names without loss', async () => {
    const dbName = `orv_identity_${process.pid}_${randomBytes(3).toString('hex')}`;
    const testUrl = new URL(adminUrl);
    testUrl.pathname = `/${dbName}`;
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${dbName}`);
    const client = new pg.Client({ connectionString: testUrl.href });
    try {
      await client.connect();
      await client.query('CREATE TABLE schema_migrations (version TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
      const versions = listMigrationVersions();
      assert.ok(versions.includes('015_orvanta_identity'));
      for (const version of versions.filter((v) => v < '015')) {
        const sql = await readFile(resolve(migrationsDir, `${version}.sql`), 'utf8');
        await client.query(unwrapTransaction(sql));
        await client.query('INSERT INTO schema_migrations(version) VALUES($1)', [version]);
      }

      const planet = (await client.query('SELECT id FROM planets ORDER BY id LIMIT 1')).rows[0];
      assert.ok(planet, 'migrations seed at least one planet');
      await client.query(
        `UPDATE planets SET metal=111, crystal=222, isotope=333, data=44, energy_balance=-5,
           production_remainders='{"metal":0.1,"crystal":0.2,"isotope":0.3,"data":0.4}'::jsonb WHERE id=$1`,
        [planet.id]
      );
      const buildingsBefore = sumBy((await client.query('SELECT building_key, sum(level)::int AS total FROM buildings GROUP BY 1')).rows, 'building_key', OLD_TO_NEW_BUILDINGS);
      const shipsBefore = sumBy((await client.query('SELECT ship_key, sum(quantity)::int AS total FROM ship_inventory GROUP BY 1')).rows, 'ship_key', OLD_TO_NEW_SHIPS);
      const offersBefore = sumBy((await client.query('SELECT give_resource, count(*)::int AS total FROM npc_market_offers GROUP BY 1')).rows, 'give_resource', OLD_TO_NEW_RESOURCES);
      await client.end();

      const migrated = spawnSync(process.execPath, ['src/migrate.js'], {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        encoding: 'utf8',
        env: { ...process.env, DATABASE_URL: testUrl.href, NODE_ENV: 'test' }
      });
      assert.equal(migrated.status, 0, migrated.stderr || migrated.stdout);

      const after = new pg.Client({ connectionString: testUrl.href });
      await after.connect();
      try {
        const row = (await after.query('SELECT metal, nanite, plasma, data, energy_balance, production_remainders FROM planets WHERE id=$1', [planet.id])).rows[0];
        assert.deepEqual(
          { metal: Number(row.metal), nanite: Number(row.nanite), plasma: Number(row.plasma), data: Number(row.data), energy: Number(row.energy_balance) },
          { metal: 111, nanite: 222, plasma: 333, data: 44, energy: -5 }
        );
        assert.deepEqual(row.production_remainders, { metal: 0.1, nanite: 0.2, plasma: 0.3, data: 0.4 });

        const buildingsAfter = sumBy((await after.query('SELECT building_key, sum(level)::int AS total FROM buildings GROUP BY 1')).rows, 'building_key', {});
        assert.deepEqual(buildingsAfter, buildingsBefore);
        const shipsAfter = sumBy((await after.query('SELECT ship_key, sum(quantity)::int AS total FROM ship_inventory GROUP BY 1')).rows, 'ship_key', {});
        assert.deepEqual(shipsAfter, shipsBefore);
        const offersAfter = sumBy((await after.query('SELECT give_resource, count(*)::int AS total FROM npc_market_offers GROUP BY 1')).rows, 'give_resource', {});
        assert.deepEqual(offersAfter, offersBefore);

        const oldColumns = await after.query(
          `SELECT table_name, column_name FROM information_schema.columns
            WHERE table_schema='public' AND column_name ~ '(crystal|isotope)'`
        );
        assert.deepEqual(oldColumns.rows, []);
        const oldKeys = await after.query(
          `SELECT 'buildings' AS tbl FROM buildings WHERE building_key = ANY($1)
           UNION ALL SELECT 'ships' FROM ship_inventory WHERE ship_key = ANY($2)`,
          [Object.keys(OLD_TO_NEW_BUILDINGS), Object.keys(OLD_TO_NEW_SHIPS)]
        );
        assert.equal(oldKeys.rowCount, 0);
        const behavior = await after.query(`SELECT count(*)::int AS n FROM npc_profiles WHERE behavior_config::text ~ '"(fighter|frigate|interceptor|scout|shipyard|solar_array|metal_extractor|crystal|isotope)"'`);
        assert.equal(behavior.rows[0].n, 0);
        await assert.rejects(
          after.query(`UPDATE npc_market_offers SET give_resource='crystal' WHERE id=(SELECT id FROM npc_market_offers LIMIT 1)`),
          /check constraint/
        );
      } finally {
        await after.end();
      }
    } finally {
      await client.end().catch(() => {});
      await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.end();
    }
  });
}
