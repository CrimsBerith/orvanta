// PostgreSQL test for plan item Y3: the science path. A new station holds one faint signal; a scan spends data and
// finds another anomaly; an experiment spends data, waits for a protocol choice and resolves from a hidden server
// seed; its finding goes into the galaxy atlas under the first finder's name and opens a discovery chain, gives a
// pirate nest weakness or gives a side technology plan. Side technologies trade one stat for another.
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
  const { startBuilding } = await import('../src/game.js');
  const { startPirateRaid } = await import('../src/pirate-raids.js');
  const { listChains } = await import('../src/discovery-chains-db.js');
  const { addAnomaly, chooseProtocol, getScienceBoard, setSideTech, startExperiment, startScan } = await import('../src/science.js');
  const { PHENOMENON_BY_KEY, SCAN_DATA_COST, ANOMALY_CLASSES, experimentResult } = await import('../src/science-engine.js');

  test.after(() => database.drop(pool));

  const cycle = () => runWorkerCycle('science-worker', { logger: quietLogger });
  // Kept under the starting storage, because the worker checks that no planet holds more than it can store.
  const fund = (player, data = 2000) => setResources(pool, player.planetId, { metal: 9000, nanite: 7000, plasma: 5000, data });
  const dataOf = async (player) => Number((await pool.query('SELECT data FROM planets WHERE id=$1', [player.planetId])).rows[0].data);
  const seedFor = (anomalyClass, phenomenonKey) => {
    for (let seed = 1; seed < 20000; seed += 1) {
      if (experimentResult({ anomalyClass, protocol: 'steady', seed }).phenomenon === phenomenonKey) return seed;
    }
    throw new Error(`no seed for ${phenomenonKey}`);
  };
  const finishStage = async (experimentId) => {
    await pool.query("UPDATE science_experiments SET stage_completes_at=now()-interval '1 second' WHERE id=$1", [experimentId]);
    await cycle();
  };
  /** Runs the home signal through a full steady experiment that is forced to chart the given phenomenon. */
  const chart = async (player, phenomenonKey) => {
    const board = await getScienceBoard(player.userId);
    const anomaly = board.anomalies.find((entry) => entry.status === 'stored' && entry.anomaly_class === PHENOMENON_BY_KEY[phenomenonKey].anomalyClass);
    const started = await startExperiment(player.userId, { originPlanetId: player.planetId, anomalyId: anomaly.id }, idemKey('exp'));
    const id = started.experiment.id;
    await pool.query('UPDATE science_experiments SET seed=$2 WHERE id=$1', [id, seedFor(anomaly.anomaly_class, phenomenonKey)]);
    await finishStage(id);
    await chooseProtocol(player.userId, id, { protocol: 'steady' });
    await finishStage(id);
    return (await getScienceBoard(player.userId)).experiments.find((entry) => entry.id === id);
  };

  test('a new station holds one faint signal and the board never shows a seed', async () => {
    const player = await createPlayer(pool, { prefix: 'sc1' });
    const board = await getScienceBoard(player.userId);
    assert.equal(board.anomalies.length, 1);
    assert.equal(board.anomalies[0].anomaly_class, 'faint');
    assert.equal(board.anomalies[0].source, 'home_signal');
    assert.equal(board.atlas.length, 12);
    assert.ok(board.atlas.every((entry) => entry.name === null || entry.charted || entry.firstFoundBy));
    assert.equal(board.title.key, 'surveyor');
    assert.equal(board.weaknessCharges, 0);
    assert.ok(board.sideTechs.every((tech) => !tech.unlocked && !tech.active));
    const again = await getScienceBoard(player.userId);
    assert.equal(again.anomalies.length, 1, 'the home signal is given once');
  });

  test('a scan spends data, refuses a second scan and finds an anomaly through the worker', async () => {
    const player = await createPlayer(pool, { prefix: 'sc2' });
    await fund(player, 500);
    const key = idemKey('scan');
    const scan = await startScan(player.userId, { originPlanetId: player.planetId }, key);
    assert.equal(scan.replayed, false);
    assert.equal(await dataOf(player), 500 - SCAN_DATA_COST);
    assert.equal((await startScan(player.userId, { originPlanetId: player.planetId }, key)).replayed, true);
    await assert.rejects(startScan(player.userId, { originPlanetId: player.planetId }, idemKey('scan2')), { code: 'SCAN_RUNNING' });
    await pool.query("UPDATE science_scans SET completes_at=now()-interval '1 second' WHERE id=$1", [scan.scan.id]);
    await cycle();
    const board = await getScienceBoard(player.userId);
    assert.equal(board.anomalies.length, 2);
    assert.ok(board.anomalies.some((entry) => entry.source === 'scan'));
    const note = await pool.query("SELECT count(*)::int AS count FROM player_notifications WHERE user_id=$1 AND notification_type='science_scan_done'", [player.userId]);
    assert.equal(note.rows[0].count, 1);
  });

  test('an experiment waits for a protocol, resolves from the seed and charts the atlas under the first finder', async () => {
    const first = await createPlayer(pool, { prefix: 'sc3a' });
    const second = await createPlayer(pool, { prefix: 'sc3b' });
    await fund(first);
    await fund(second);
    const board = await getScienceBoard(first.userId);
    const started = await startExperiment(first.userId, { originPlanetId: first.planetId, anomalyId: board.anomalies[0].id }, idemKey('e'));
    assert.equal(started.experiment.phase, 'calibrating');
    assert.equal(await dataOf(first), 2000 - ANOMALY_CLASSES.faint.dataCost);
    assert.equal(JSON.stringify(await getScienceBoard(first.userId)).includes('"seed"'), false, 'the seed never leaves the server');
    await assert.rejects(chooseProtocol(first.userId, started.experiment.id, { protocol: 'steady' }), { code: 'EXPERIMENT_NOT_DECIDING' });
    await pool.query('DELETE FROM science_experiments WHERE id=$1', [started.experiment.id]);
    await pool.query("UPDATE science_anomalies SET status='stored' WHERE empire_id=$1", [first.empireId]);

    const done = await chart(first, 'glass_choir');
    assert.equal(done.phase, 'complete');
    assert.equal(done.result.phenomenon, 'glass_choir');
    assert.equal(done.result.newEntry, true);
    assert.equal(done.result.firstFinder, true);
    assert.equal(done.result.reward.kind, 'chain');
    assert.ok(done.result.empirePoints > 0);
    const xp = await pool.query("SELECT count(*)::int AS count FROM empire_xp_events WHERE empire_id=$1 AND path='science' AND source_type='experiment'", [first.empireId]);
    assert.equal(xp.rows[0].count, 1);

    const late = await chart(second, 'glass_choir');
    assert.equal(late.result.firstFinder, false, 'only one empire is the first finder');
    const atlas = (await getScienceBoard(second.userId)).atlas.find((entry) => entry.key === 'glass_choir');
    assert.equal(atlas.charted, true);
    assert.equal(atlas.firstFoundBy.empireName, (await pool.query('SELECT name FROM empires WHERE id=$1', [first.empireId])).rows[0].name);
    const unseen = (await getScienceBoard(second.userId)).atlas.find((entry) => entry.key === 'braided_rift');
    assert.equal(unseen.name, null, 'an uncharted phenomenon keeps its name hidden');
  });

  test('a chain finding opens the science discovery chain', async () => {
    const player = await createPlayer(pool, { prefix: 'sc4' });
    await fund(player);
    assert.equal((await listChains(player.userId)).chains.find((chain) => chain.key === 'hollow_star').unlocked, false);
    await chart(player, 'glass_choir');
    assert.equal((await listChains(player.userId)).chains.find((chain) => chain.key === 'hollow_star').unlocked, true);
  });

  test('a plan finding unlocks a side technology that trades build time for cost', async () => {
    const plain = await createPlayer(pool, { prefix: 'sc5a' });
    const player = await createPlayer(pool, { prefix: 'sc5b' });
    await fund(plain);
    await fund(player);
    await assert.rejects(setSideTech(player.userId, 'patient_foundry', { active: true }), { code: 'SIDE_TECH_LOCKED' });
    await assert.rejects(setSideTech(player.userId, 'warp_cheat', { active: true }), { code: 'SIDE_TECH_NOT_FOUND' });
    const done = await chart(player, 'still_tide');
    assert.equal(done.result.reward.kind, 'plan');
    await assert.rejects(setSideTech(player.userId, 'patient_foundry', { active: 'yes' }), { code: 'INVALID_SIDE_TECH_STATE' });
    const on = await setSideTech(player.userId, 'patient_foundry', { active: true });
    assert.deepEqual(on.active, ['patient_foundry']);
    const cheap = await startBuilding(player.userId, player.planetId, 'deep_bore');
    const base = await startBuilding(plain.userId, plain.planetId, 'deep_bore');
    assert.ok(cheap.costs.metal < base.costs.metal, 'Patient Foundry lowers the cost');
    assert.ok(cheap.durationSeconds >= base.durationSeconds, 'and never shortens the build');
    const off = await setSideTech(player.userId, 'patient_foundry', { active: false });
    assert.deepEqual(off.active, []);
  });

  test('a weakness finding lets one raid fight a weakened nest, and only while charges last', async () => {
    const player = await createPlayer(pool, { prefix: 'sc6' });
    await fund(player);
    await setShips(pool, player, { bastion: 24 });
    const done = await chart(player, 'amber_wake');
    assert.equal(done.result.reward.kind, 'weakness');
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

  test('the station refuses what it cannot do', async () => {
    const player = await createPlayer(pool, { prefix: 'sc7' });
    await setResources(pool, player.planetId, { metal: 0, nanite: 0, plasma: 0, data: 10 });
    const board = await getScienceBoard(player.userId);
    const anomalyId = board.anomalies[0].id;
    await assert.rejects(startExperiment(player.userId, { originPlanetId: player.planetId, anomalyId }, idemKey('poor')), { code: 'INSUFFICIENT_DATA' });
    await assert.rejects(startScan(player.userId, { originPlanetId: player.planetId }, idemKey('poor-scan')), { code: 'INSUFFICIENT_DATA' });
    await assert.rejects(startExperiment(player.userId, { originPlanetId: player.planetId, anomalyId: 'nope' }, idemKey('bad')), { code: 'INVALID_ANOMALY' });
    await fund(player);
    const key = idemKey('exp');
    await startExperiment(player.userId, { originPlanetId: player.planetId, anomalyId }, key);
    const extra = await addAnomaly(pool, { empireId: player.empireId, anomalyClass: 'stable', source: 'expedition', sourceId: 'm1' });
    assert.ok(extra, 'an expedition can bring an anomaly home');
    assert.equal(await addAnomaly(pool, { empireId: player.empireId, anomalyClass: 'stable', source: 'expedition', sourceId: 'm1' }), null, 'once per mission');
    await assert.rejects(startExperiment(player.userId, { originPlanetId: player.planetId, anomalyId: extra.id }, key), { code: 'IDEMPOTENCY_CONFLICT' });
    await assert.rejects(startExperiment(player.userId, { originPlanetId: player.planetId, anomalyId: extra.id }, idemKey('two')), { code: 'EXPERIMENT_RUNNING' });
    await addAnomaly(pool, { empireId: player.empireId, anomalyClass: 'faint', source: 'expedition', sourceId: 'm2' });
    await addAnomaly(pool, { empireId: player.empireId, anomalyClass: 'faint', source: 'expedition', sourceId: 'm3' });
    await assert.rejects(startScan(player.userId, { originPlanetId: player.planetId }, idemKey('full')), { code: 'STATION_FULL' });
  });
}
