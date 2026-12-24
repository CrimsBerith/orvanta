// PostgreSQL test for plan item C1: Empire points are paid once per source, the level moves with them, and the
// unlocks (second build line, five queue slots, second colony right, daily battle cap) work in the real game paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, quietLogger, setResources } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_empire_level');

if (!database) {
  test('PostgreSQL Empire Level suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startBuilding, getEmpireSnapshot } = await import('../src/game.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { assertWorldInvariants } = await import('../src/invariants.js');
  const { awardEmpireXp, awardBattleXp, DAILY_BATTLE_AWARDS } = await import('../src/empire-progress.js');
  const { LEVEL_XP, empireLevelForXp } = await import('../src/empire-level.js');

  test.after(() => database.drop(pool));

  const funded = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await pool.query(
      `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,'astrophysics',1)
       ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level`,
      [player.empireId]
    );
    // Room for the stock, so the world stays valid: the empire snapshot reads planets and no longer clamps them.
    await pool.query('UPDATE planets SET metal_capacity=40000,nanite_capacity=30000,plasma_capacity=15000 WHERE id=$1', [player.planetId]);
    await setResources(pool, player.planetId, { metal: 40000, nanite: 30000, plasma: 15000, data: 500 });
    return player;
  };
  const setLevel = (player, level) => pool.query('UPDATE empires SET empire_xp=$2, empire_level=$3 WHERE id=$1', [player.empireId, LEVEL_XP[level - 1], level]);
  const empireRow = async (player) => (await pool.query('SELECT empire_xp,empire_level FROM empires WHERE id=$1', [player.empireId])).rows[0];

  test('a new empire starts at level 1 and the snapshot shows its progress and next unlock', async () => {
    const player = await funded('el1');
    const snapshot = await getEmpireSnapshot(player.userId);
    assert.equal(snapshot.empireProgress.level, 1);
    assert.equal(snapshot.empireProgress.xp, 0);
    assert.equal(snapshot.empireProgress.next.key, 'second_build_line');
    assert.equal(snapshot.planets[0].buildLines, 1);
    assert.equal(snapshot.planets[0].buildQueueSlots, 3);
    assert.equal(snapshot.colonyRights.total, 1);
  });

  test('points from one source are paid once, and the level follows the total', async () => {
    const player = await funded('el2');
    const first = await awardEmpireXp(pool, { empireId: player.empireId, path: 'build', sourceType: 'test', sourceId: 'same', points: 500 });
    assert.deepEqual(first, { points: 500, xp: 500, level: empireLevelForXp(500), leveledUp: true });
    assert.equal(await awardEmpireXp(pool, { empireId: player.empireId, path: 'build', sourceType: 'test', sourceId: 'same', points: 500 }), null);
    const row = await empireRow(player);
    assert.equal(Number(row.empire_xp), 500);
    assert.equal(Number(row.empire_level), empireLevelForXp(500));
    const snapshot = await getEmpireSnapshot(player.userId);
    assert.equal(snapshot.empireProgress.byPath.build, 500);
    assert.equal(snapshot.empireProgress.byPath.combat, 0);
  });

  test('from level 5 two buildings go up at once, and a job that needs another still waits for it', async () => {
    const player = await funded('el5');
    await setLevel(player, 5);
    const bore = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const hive = await startBuilding(player.userId, player.planetId, 'nanite_hive');
    const nextBore = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.equal(bore.job.status, 'active');
    assert.equal(hive.job.status, 'active', 'the second line starts the nanite hive at once');
    assert.equal(nextBore.job.status, 'queued', 'the next deep bore level waits for the one before it');
    assert.equal(new Date(nextBore.job.started_at).getTime(), new Date(bore.job.completes_at).getTime());
    const planet = (await getEmpireSnapshot(player.userId)).planets[0];
    assert.equal(planet.buildLines, 2);
    assert.equal(planet.buildQueue.filter((job) => job.status === 'active').length, 2);
    await assertWorldInvariants(pool);
  });

  test('from level 10 the queue holds five jobs and a sixth is refused', async () => {
    const player = await funded('el10');
    await setLevel(player, 10);
    for (const key of ['deep_bore', 'nanite_hive', 'star_siphon', 'deep_bore', 'nanite_hive']) await startBuilding(player.userId, player.planetId, key);
    await assert.rejects(() => startBuilding(player.userId, player.planetId, 'storage_sphere'), (error) => error.code === 'BUILD_QUEUE_FULL' && error.details?.slots === 5);
  });

  test('a finished building pays build points once and starts the next job when it ended', async () => {
    const player = await funded('elw');
    const first = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const second = await startBuilding(player.userId, player.planetId, 'nanite_hive');
    await pool.query("UPDATE building_jobs SET started_at=now()-interval '2 hours', completes_at=now()-interval '1 hour' WHERE id=$1", [first.job.id]);
    await runWorkerCycle('empire-level', { logger: quietLogger });
    await runWorkerCycle('empire-level', { logger: quietLogger });
    const awards = await pool.query("SELECT source_id,path,points FROM empire_xp_events WHERE empire_id=$1 AND source_type='building_job'", [player.empireId]);
    assert.ok(awards.rows.some((row) => row.source_id === first.job.id && row.path === 'build' && row.points > 0), 'the finished job paid build points');
    assert.equal(awards.rows.filter((row) => row.source_id === first.job.id).length, 1);
    const total = awards.rows.reduce((sum, row) => sum + Number(row.points), 0);
    assert.equal(Number((await empireRow(player)).empire_xp), total);
    const next = (await pool.query('SELECT status,started_at FROM building_jobs WHERE id=$1', [second.job.id])).rows[0];
    const done = (await pool.query('SELECT completes_at FROM building_jobs WHERE id=$1', [first.job.id])).rows[0];
    assert.equal(new Date(next.started_at).getTime(), new Date(done.completes_at).getTime());
    await assertWorldInvariants(pool);
  });

  test('level 7 gives a second colony right', async () => {
    const player = await funded('el7');
    await setLevel(player, 7);
    const snapshot = await getEmpireSnapshot(player.userId);
    assert.equal(snapshot.colonyRights.total, 2);
    assert.ok(snapshot.empireProgress.unlocked.includes('second_colony_right'));
  });

  test(`battles pay combat points ${DAILY_BATTLE_AWARDS} times a day, then nothing`, async () => {
    const player = await funded('elb');
    const results = [];
    for (let index = 0; index <= DAILY_BATTLE_AWARDS; index += 1) results.push(await awardBattleXp(pool, { empireId: player.empireId, sourceId: `battle-${index}` }));
    assert.equal(results.filter(Boolean).length, DAILY_BATTLE_AWARDS);
    assert.equal(results.at(-1), null);
    assert.equal(await awardBattleXp(pool, { empireId: player.empireId, sourceId: 'battle-0' }), null, 'the same battle never pays twice');
  });
}
