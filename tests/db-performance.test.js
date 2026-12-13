// PostgreSQL test for plan item F3: the single power score function agrees with its own definition,
// ships in flight still count, and the aggregated rankings query returns the same numbers as direct sums.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_perf');

if (!database) {
  test('PostgreSQL performance suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { empirePowerScore, launchAttack } = await import('../src/combat.js');
  const { getRankings } = await import('../src/social.js');

  test.after(() => database.drop(pool));

  const directSums = async (player) => (await pool.query(
    `SELECT e.prestige_points::bigint AS prestige,
            (SELECT count(*) FROM planets p WHERE p.empire_id=e.id)::int AS colonies,
            (SELECT COALESCE(sum(b.level),0) FROM buildings b JOIN planets p ON p.id=b.planet_id WHERE p.empire_id=e.id)::int AS buildings,
            (SELECT COALESCE(sum(t.level),0) FROM technologies t WHERE t.empire_id=e.id)::int AS research,
            (SELECT COALESCE(sum(si.quantity),0) FROM ship_inventory si WHERE si.empire_id=e.id)::int AS ships
       FROM empires e WHERE e.id=$1`, [player.empireId]
  )).rows[0];

  const veteran = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await pool.query("UPDATE empires SET pvp_protection_until=now()-interval '20 days', prestige_points=40 WHERE id=$1", [player.empireId]);
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 4000, data: 500 });
    await setShips(pool, player, { lance: 6, spark: 4 });
    return player;
  };

  test('empire_power_score matches prestige, buildings, research and ships, and counts a fleet in flight', async () => {
    const attacker = await veteran('pf1a');
    const defender = await veteran('pf1d');
    const sums = await directSums(attacker);
    const expected = Math.max(1, Number(sums.prestige) + sums.buildings * 100 + sums.research * 150 + sums.ships * 5);
    assert.equal(Number(await empirePowerScore(pool, attacker.empireId)), expected);

    await launchAttack(attacker.userId, { originPlanetId: attacker.planetId, targetPlanetId: defender.planetId, ships: { lance: 2 } }, idemKey('pf'));
    assert.equal((await directSums(attacker)).ships, sums.ships - 2, 'two ships left the hangar');
    assert.equal(Number(await empirePowerScore(pool, attacker.empireId)), expected, 'ships in flight still count');
  });

  test('rankings report the same colony, building and research totals as direct sums', async () => {
    const strong = await veteran('pf2s');
    const weak = await createPlayer(pool, { prefix: 'pf2w' });
    await pool.query("UPDATE buildings SET level=level+3 WHERE planet_id=$1", [strong.planetId]);
    const { rankings } = await getRankings('industry', 100);
    for (const player of [strong, weak]) {
      const row = rankings.find((entry) => entry.empire_id === player.empireId);
      assert.ok(row, 'player is ranked');
      const sums = await directSums(player);
      assert.equal(row.colony_count, sums.colonies);
      assert.equal(row.building_levels, sums.buildings);
      assert.equal(row.research_levels, sums.research);
      assert.equal(Number(row.score), Number(sums.prestige) + sums.colonies * 250 + sums.buildings * 20 + sums.research * 50);
    }
    const rank = (player) => rankings.find((entry) => entry.empire_id === player.empireId).rank;
    assert.ok(rank(strong) < rank(weak), 'more building levels rank higher in industry');
  });
}
