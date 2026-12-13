// PostgreSQL test for plan item C3: a new empire's first-ten-minutes guide shortens the timers it asks for,
// counts real finished work, pays each step once, and can be skipped. Older empires have no guide.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, setShips, planetRow } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_guide');

if (!database) {
  test('PostgreSQL first-ten-minutes guide suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot, startBuilding, startExpedition, startResearch } = await import('../src/game.js');
  const { startNpcContract } = await import('../src/npc-contracts.js');
  const { claimGuideStep, getGuide, skipGuide } = await import('../src/guide-progress.js');
  const { GUIDE_STEPS } = await import('../src/guide.js');

  test.after(() => database.drop(pool));

  const funded = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await setResources(pool, player.planetId, { metal: 4000, nanite: 3000, plasma: 2000, data: 1000 });
    return player;
  };
  const claimFails = (player, code) => assert.rejects(() => claimGuideStep(player.userId, player.planetId), (error) => error.code === code);

  test('a new empire starts on the first step, shown as the top card of its task board', async () => {
    const player = await createPlayer(pool, { prefix: 'gd1' });
    const board = (await getEmpireSnapshot(player.userId)).taskBoard;
    assert.equal(board.guide.status, 'open');
    assert.equal(board.guide.step, 0);
    assert.equal(board.guide.current.key, 'deep_bore');
    assert.equal(board.guide.current.ready, false);
    await pool.query('DELETE FROM empire_guide WHERE empire_id=$1', [player.empireId]);
    assert.equal(await getGuide(player.userId), null, 'an empire from before the guide sees none');
  });

  test('the whole guide: each step caps its timer, waits for real work, and pays its fixed reward once', async () => {
    const player = await funded('gd2');

    const build = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.equal(build.durationSeconds, 60, 'the guided Deep Bore takes one minute');
    await claimFails(player, 'GUIDE_STEP_NOT_DONE');
    await pool.query("UPDATE building_jobs SET status='completed',completes_at=now() WHERE id=$1", [build.job.id]);
    const before = await planetRow(pool, player.planetId);
    const first = await claimGuideStep(player.userId, player.planetId);
    assert.deepEqual(first.reward, { ...GUIDE_STEPS[0].reward });
    const after = await planetRow(pool, player.planetId);
    assert.ok(Number(after.metal) - Number(before.metal) >= GUIDE_STEPS[0].reward.metal, 'the reward lands on the planet');
    assert.equal(first.guide.current.key, 'first_expedition');

    const expedition = await startExpedition(player.userId, player.planetId, 'deep_space_exploration', 'GUIDE-1', 'spark', 1);
    assert.equal(expedition.durationSeconds, 60, 'the guided expedition takes one minute');
    await pool.query("UPDATE expeditions SET status='completed',resolved_at=now() WHERE id=$1", [expedition.expedition.id]);
    assert.equal((await claimGuideStep(player.userId, player.planetId)).guide.current.key, 'research_and_escort');

    const research = await startResearch(player.userId, player.planetId, 'alloy_science');
    assert.ok(research.durationSeconds <= 110, `research takes ${research.durationSeconds} s`);
    await setShips(pool, player, { spark: 2 });
    const escort = await startNpcContract(player.userId, 'asterion_convoy_escort', { originPlanetId: player.planetId, ships: { spark: 1 } }, `guide-${player.tag}-escort`);
    assert.ok(escort.durationSeconds <= 110, `the escort takes ${escort.durationSeconds} s`);
    await pool.query("UPDATE research_jobs SET status='completed',completes_at=now() WHERE id=$1", [research.job.id]);
    await assert.rejects(() => claimGuideStep(player.userId, player.planetId), (error) => error.code === 'GUIDE_STEP_NOT_DONE' && error.details.progress === 1 && error.details.target === 2);
    await pool.query("UPDATE npc_pve_missions SET status='completed',resolved_at=now() WHERE id=$1", [escort.mission.id]);
    assert.equal((await claimGuideStep(player.userId, player.planetId)).guide.current.key, 'path_taste');

    const recovery = await startNpcContract(player.userId, 'helion_lost_cargo', { originPlanetId: player.planetId, ships: { spark: 1 } }, `guide-${player.tag}-cargo`);
    assert.ok(recovery.durationSeconds <= 120, `the recovery takes ${recovery.durationSeconds} s`);
    await pool.query("UPDATE npc_pve_missions SET status='completed',resolved_at=now() WHERE id=$1", [recovery.mission.id]);
    const last = await claimGuideStep(player.userId, player.planetId);
    assert.equal(last.guide.status, 'done');
    assert.equal(last.guide.current, null);
    await claimFails(player, 'GUIDE_NOT_OPEN');

    const rewards = (await pool.query('SELECT rewards FROM empire_guide WHERE empire_id=$1', [player.empireId])).rows[0].rewards;
    assert.deepEqual(rewards.map((item) => item.step), GUIDE_STEPS.map((step) => step.key), 'each step paid exactly once');
    const later = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.ok(later.durationSeconds > 60, 'a finished guide shortens nothing');
  });

  test('skipping closes the guide for good and its timers go back to normal', async () => {
    const player = await funded('gd3');
    const skipped = await skipGuide(player.userId);
    assert.equal(skipped.guide.status, 'skipped');
    await assert.rejects(() => skipGuide(player.userId), (error) => error.code === 'GUIDE_NOT_OPEN');
    await claimFails(player, 'GUIDE_NOT_OPEN');
    const build = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.ok(build.durationSeconds > 60, `an unguided Deep Bore takes ${build.durationSeconds} s`);
  });

  test('a reward that does not fit in storage is refused and the step stays open; nobody else can claim it', async () => {
    const player = await funded('gd4');
    const other = await funded('gd5');
    const build = await startBuilding(player.userId, player.planetId, 'deep_bore');
    await pool.query("UPDATE building_jobs SET status='completed',completes_at=now() WHERE id=$1", [build.job.id]);
    await assert.rejects(() => claimGuideStep(player.userId, other.planetId), (error) => error.code === 'PLANET_NOT_FOUND');
    await pool.query('UPDATE planets SET metal=metal_capacity,last_economy_at=now() WHERE id=$1', [player.planetId]);
    await claimFails(player, 'STORAGE_CAPACITY');
    assert.equal((await getGuide(player.userId)).step, 0);
    assert.equal((await getGuide(other.userId)).current.ready, false, 'another empire\'s work never counts for you');
  });
}
