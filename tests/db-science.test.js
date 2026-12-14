// PostgreSQL test for plan item Y3: the science path is research. A finished research level writes science points
// and charts one pirate nest weakness; research milestones open the science discovery chain and side-technology
// plans. Side technologies trade one stat for another.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_science');

if (!database) {
  test('PostgreSQL science suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { startBuilding, startResearch } = await import('../src/game.js');
  const { startPirateRaid } = await import('../src/pirate-raids.js');
  const { listChains } = await import('../src/discovery-chains-db.js');
  const { getScienceBoard, setSideTech } = await import('../src/science.js');
  const { MAX_WEAKNESS_CHARGES, SCIENCE_CHAIN_REQUIREMENT, SIDE_TECHS } = await import('../src/science-engine.js');

  test.after(() => database.drop(pool));

  const cycle = () => runWorkerCycle('science-worker', { logger: quietLogger });
  // Kept under the starting storage, because the worker checks that no planet holds more than it can store.
  const fund = (player) => setResources(pool, player.planetId, { metal: 9000, nanite: 7000, plasma: 5000, data: 2000 });
  const setTech = (player, key, level) => pool.query(
    `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,$2,$3)
     ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level`, [player.empireId, key, level]
  );
  /** Starts a research level and lets the worker finish it. */
  const finishResearch = async (player, key) => {
    await fund(player);
    const started = await startResearch(player.userId, player.planetId, key);
    await pool.query("UPDATE research_jobs SET completes_at=now()-interval '1 second' WHERE id=$1", [started.job.id]);
    await cycle();
    return started.job.id;
  };

  test('a new empire has no science yet, and the board shows only what research gives', async () => {
    const player = await createPlayer(pool, { prefix: 'sc1' });
    const board = await getScienceBoard(player.userId);
    assert.equal(board.title.key, 'surveyor');
    assert.equal(board.title.researchLevels, 0);
    assert.equal(board.weaknessCharges, 0);
    assert.equal(board.maxWeaknessCharges, MAX_WEAKNESS_CHARGES);
    assert.deepEqual(board.scienceChain, { key: 'hollow_star', requires: { ...SCIENCE_CHAIN_REQUIREMENT }, open: false });
    assert.deepEqual(board.sideTechs.map((tech) => [tech.key, tech.unlocked, tech.active]), Object.keys(SIDE_TECHS).map((key) => [key, false, false]));
    assert.equal(Object.keys(board).some((key) => /anomal|atlas|scan|experiment/i.test(key)), false, 'no anomaly station is left');
  });

  test('a finished research level writes science points and charts one nest weakness, up to the cap', async () => {
    const player = await createPlayer(pool, { prefix: 'sc2' });
    const jobId = await finishResearch(player, 'alloy_science');
    const xp = await pool.query('SELECT path,points FROM empire_xp_events WHERE empire_id=$1 AND source_type=$2 AND source_id=$3', [player.empireId, 'research_job', jobId]);
    assert.equal(xp.rowCount, 1);
    assert.equal(xp.rows[0].path, 'science');
    assert.ok(Number(xp.rows[0].points) > 0);
    const board = await getScienceBoard(player.userId);
    assert.equal(board.weaknessCharges, 1);
    assert.equal(board.title.researchLevels, 1);
    await pool.query('UPDATE empire_science SET weakness_charges=$2 WHERE empire_id=$1', [player.empireId, MAX_WEAKNESS_CHARGES]);
    await finishResearch(player, 'star_atlas');
    assert.equal((await getScienceBoard(player.userId)).weaknessCharges, MAX_WEAKNESS_CHARGES, 'never past the cap');
  });

  test('Star Atlas research opens the science discovery chain', async () => {
    const player = await createPlayer(pool, { prefix: 'sc3' });
    const hollow = async () => (await listChains(player.userId)).chains.find((chain) => chain.key === 'hollow_star');
    assert.equal((await hollow()).unlocked, false);
    assert.deepEqual((await hollow()).requiresResearch, { ...SCIENCE_CHAIN_REQUIREMENT });
    await setTech(player, SCIENCE_CHAIN_REQUIREMENT.technology, SCIENCE_CHAIN_REQUIREMENT.level - 1);
    assert.equal((await hollow()).unlocked, false);
    await setTech(player, SCIENCE_CHAIN_REQUIREMENT.technology, SCIENCE_CHAIN_REQUIREMENT.level);
    assert.equal((await hollow()).unlocked, true);
    assert.equal((await getScienceBoard(player.userId)).scienceChain.open, true);
  });

  test('research opens a side technology that trades build time for cost', async () => {
    const plain = await createPlayer(pool, { prefix: 'sc4a' });
    const player = await createPlayer(pool, { prefix: 'sc4b' });
    await fund(plain);
    await fund(player);
    await assert.rejects(setSideTech(player.userId, 'patient_foundry', { active: true }), { code: 'SIDE_TECH_LOCKED' });
    await assert.rejects(setSideTech(player.userId, 'warp_cheat', { active: true }), { code: 'SIDE_TECH_NOT_FOUND' });
    const needs = SIDE_TECHS.patient_foundry.requires;
    await setTech(player, needs.technology, needs.level);
    await assert.rejects(setSideTech(player.userId, 'patient_foundry', { active: 'yes' }), { code: 'INVALID_SIDE_TECH_STATE' });
    const on = await setSideTech(player.userId, 'patient_foundry', { active: true });
    assert.deepEqual(on.active, ['patient_foundry']);
    assert.equal(on.sideTechs.find((tech) => tech.key === 'patient_foundry').unlocked, true);
    const cheap = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const base = await startBuilding(plain.userId, plain.planetId, 'deep_bore');
    assert.ok(cheap.costs.metal < base.costs.metal, 'Patient Foundry lowers the cost');
    assert.ok(cheap.durationSeconds >= base.durationSeconds, 'and never shortens the build');
    const off = await setSideTech(player.userId, 'patient_foundry', { active: false });
    assert.deepEqual(off.active, []);
  });

  test('a charted weakness lets one raid fight a weakened nest, and only while charges last', async () => {
    const player = await createPlayer(pool, { prefix: 'sc5' });
    await finishResearch(player, 'alloy_science');
    await fund(player);
    await setShips(pool, player, { bastion: 24 });
    assert.equal((await getScienceBoard(player.userId)).weaknessCharges, 1);
    const raid = await startPirateRaid(player.userId, 1, { originPlanetId: player.planetId, ships: { bastion: 12 }, useWeakness: true }, idemKey('raid'));
    const row = (await pool.query('SELECT weakened FROM pirate_raids WHERE id=$1', [raid.raid.id])).rows[0];
    assert.equal(row.weakened, true);
    assert.equal((await getScienceBoard(player.userId)).weaknessCharges, 0);
    await assert.rejects(
      startPirateRaid(player.userId, 2, { originPlanetId: player.planetId, ships: { bastion: 12 }, useWeakness: true }, idemKey('raid2')),
      { code: 'NO_NEST_WEAKNESS' }
    );
  });

  test('the anomaly station and its tables are gone', async () => {
    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('science_anomalies','science_scans','science_experiments','science_atlas')"
    );
    assert.equal(tables.rowCount, 0);
    const columns = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name='empire_science' AND column_name IN ('home_signal_given','science_chain_open')"
    );
    assert.equal(columns.rowCount, 0);
  });
}
