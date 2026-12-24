// PostgreSQL test for plan item B0: the energy priority grid and plasma by orbit and star, on a real planet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_resource_mechanics');

if (!database) {
  test('PostgreSQL resource mechanics suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot, setEnergyPriority } = await import('../src/game.js');
  const { plasmaLocationMultiplier } = await import('../src/economy.js');

  test.after(() => database.drop(pool));

  const setLevel = (planetId, key, level) => pool.query(
    `INSERT INTO buildings(planet_id,building_key,level) VALUES($1,$2,$3)
      ON CONFLICT(planet_id,building_key) DO UPDATE SET level=EXCLUDED.level`, [planetId, key, level]
  );

  test('a short grid partially powers the lowest-priority building, and priority changes who gets full output', async () => {
    const player = await createPlayer(pool, { prefix: 'grid' });
    // Energy core 2 gives 44; level-5 Deep Bore and Nanite Hive together draw 65.8845, so the last in priority gets partial power.
    await pool.query("DELETE FROM buildings WHERE planet_id=$1 AND building_key='star_siphon'", [player.planetId]);
    await setLevel(player.planetId, 'deep_bore', 5);
    await setLevel(player.planetId, 'nanite_hive', 5);

    let planet = (await getEmpireSnapshot(player.userId)).planets[0];
    assert.equal(planet.production.energyProduction, 44);
    assert.equal(planet.production.energyDemand, 65.8845);
    assert.deepEqual(planet.production.stoppedBuildings, []);
    assert.deepEqual(planet.production.partialBuildings, ['nanite_hive']);
    assert.ok(planet.production.ratesPerHour.nanite > 0);
    assert.ok(planet.production.ratesPerHour.metal > 0);
    assert.ok(Math.abs(Number(planet.energy_balance) - (-21.8845)) < 1e-9);

    const result = await setEnergyPriority(player.userId, player.planetId, ['nanite_hive']);
    assert.deepEqual(result.production.energyPriority, ['nanite_hive', 'deep_bore', 'star_siphon', 'memory_core']);
    assert.deepEqual(result.production.stoppedBuildings, []);
    assert.deepEqual(result.production.partialBuildings, ['deep_bore']);
    const stored = await pool.query('SELECT energy_priority FROM planets WHERE id=$1', [player.planetId]);
    assert.deepEqual(stored.rows[0].energy_priority, ['nanite_hive', 'deep_bore', 'star_siphon', 'memory_core']);

    planet = (await getEmpireSnapshot(player.userId)).planets[0];
    assert.deepEqual(planet.production.stoppedBuildings, []);
    assert.deepEqual(planet.production.partialBuildings, ['deep_bore']);
    assert.ok(planet.production.ratesPerHour.metal > 0);
    assert.ok(planet.production.ratesPerHour.nanite > 0);
  });

  test('energy priority rejects unknown, repeated or foreign input', async () => {
    const owner = await createPlayer(pool, { prefix: 'gown' });
    const other = await createPlayer(pool, { prefix: 'goth' });
    for (const order of ['deep_bore', ['codex'], ['deep_bore', 'deep_bore'], [1], ['deep_bore', 'nanite_hive', 'star_siphon', 'memory_core', 'deep_bore']]) {
      await assert.rejects(() => setEnergyPriority(owner.userId, owner.planetId, order), (error) => error.code === 'INVALID_ENERGY_PRIORITY', JSON.stringify(order));
    }
    await assert.rejects(() => setEnergyPriority(other.userId, owner.planetId, []), (error) => error.code === 'PLANET_NOT_FOUND');
  });

  test('plasma yield follows the planet slot and the star class of its system', async () => {
    const player = await createPlayer(pool, { prefix: 'plas' });
    const row = (await pool.query(
      `SELECT p.temperature_c, COALESCE(g.star_class, 'G') AS star_class FROM planets p
        LEFT JOIN galaxy_systems g ON g.system_x=p.system_x AND g.system_y=p.system_y WHERE p.id=$1`, [player.planetId]
    )).rows[0];
    const planet = (await getEmpireSnapshot(player.userId)).planets[0];
    assert.equal(planet.production.plasmaMultiplier, plasmaLocationMultiplier(row.temperature_c, row.star_class));
  });
}
