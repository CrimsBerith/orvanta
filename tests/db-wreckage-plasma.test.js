// PostgreSQL test for plan item A2: wreckage keeps plasma and a salvage fleet brings it home.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_wreck_plasma');

if (!database) {
  test('PostgreSQL wreckage plasma suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { createWreckageField, listNearbyWreckage, startSalvageMission, processDueSalvageMissions } = await import('../src/wreckage.js');

  test.after(() => database.drop(pool));

  test('a field that holds only plasma is created, reserved and salvaged into the homeworld', async () => {
    const player = await createPlayer(pool, { prefix: 'wplasma' });
    const home = await planetRow(pool, player.planetId);
    await setResources(pool, player.planetId, { plasma: 200 });
    await setShips(pool, player, { wayfarer: 1 });

    const field = await withTransaction((client) => createWreckageField(client, {
      sourceType: 'expedition', sourceId: randomUUID(), systemX: home.system_x, systemY: home.system_y, plasma: 150
    }));
    assert.ok(field, 'a plasma-only field is created');
    assert.equal(Number(field.plasma_remaining), 150);

    const nearby = await listNearbyWreckage(player.userId);
    const listed = nearby.find((row) => row.id === field.id);
    assert.ok(listed, 'the plasma-only field shows up nearby');
    assert.equal(Number(listed.available_total), 150);

    const started = await startSalvageMission(player.userId,
      { originPlanetId: player.planetId, wreckageId: field.id, ships: { wayfarer: 1 } }, idemKey('salvage-plasma'));
    assert.equal(Number(started.mission.reserved_plasma), 150);
    const reservedField = (await pool.query('SELECT plasma_remaining,reserved_plasma FROM wreckage_fields WHERE id=$1', [field.id])).rows[0];
    assert.deepEqual([Number(reservedField.plasma_remaining), Number(reservedField.reserved_plasma)], [0, 150]);

    const before = Number((await planetRow(pool, player.planetId)).plasma);
    await pool.query('UPDATE wreckage_salvage_missions SET completes_at=now() WHERE id=$1', [started.mission.id]);
    await pool.query('UPDATE planets SET last_economy_at=now() WHERE id=$1', [player.planetId]);
    await withTransaction((client) => processDueSalvageMissions(client));

    const after = await planetRow(pool, player.planetId);
    assert.ok(Number(after.plasma) >= before + 150, 'the recovered plasma reached the homeworld');
    const done = (await pool.query('SELECT status,reserved_plasma FROM wreckage_fields WHERE id=$1', [field.id])).rows[0];
    assert.equal(done.status, 'depleted');
    assert.equal(Number(done.reserved_plasma), 0);
  });
}
