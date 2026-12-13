// PostgreSQL test for plan item C4: after an absence, the empire snapshot carries one card with what happened
// while the player was away; it stays until read, and an active player never sees one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_return_report');

if (!database) {
  test('PostgreSQL return report suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { getEmpireSnapshot } = await import('../src/game.js');
  const { acknowledgeReturnReport } = await import('../src/return-report-db.js');

  test.after(() => database.drop(pool));

  const reportRow = async (player) => (await pool.query('SELECT * FROM empire_return_reports WHERE empire_id=$1', [player.empireId])).rows[0];
  const awayFor = (player, hours) => pool.query(
    "UPDATE empire_return_reports SET seen_at=now()-($2 * interval '1 hour'),last_visit_at=now()-($2 * interval '1 hour'),resources='{}'::jsonb WHERE empire_id=$1",
    [player.empireId, hours]
  );
  const finishBuilding = (player, minutesAgo) => pool.query(
    `INSERT INTO building_jobs(planet_id,building_key,target_level,costs,status,started_at,completes_at,duration_seconds,queue_position)
     VALUES($1,'deep_bore',2,'{}'::jsonb,'completed',now()-($2 * interval '1 minute')-interval '90 seconds',now()-($2 * interval '1 minute'),90,1)`,
    [player.planetId, minutesAgo]
  );

  test('an active player sees no card, and the report window follows each visit', async () => {
    const player = await createPlayer(pool, { prefix: 'rr1' });
    assert.equal((await getEmpireSnapshot(player.userId)).returnReport.show, false, 'the first visit only starts the record');
    const first = await reportRow(player);
    await finishBuilding(player, 0);
    assert.equal((await getEmpireSnapshot(player.userId)).returnReport.show, false, 'a visit minutes later is the same session');
    const second = await reportRow(player);
    assert.ok(new Date(second.seen_at) >= new Date(first.seen_at));
    assert.equal(second.pending, false);
  });

  test('after two hours away, finished work and the resource change land on one card until it is read', async () => {
    const player = await createPlayer(pool, { prefix: 'rr2' });
    await getEmpireSnapshot(player.userId);
    await awayFor(player, 2);
    await finishBuilding(player, 30);
    const report = (await getEmpireSnapshot(player.userId)).returnReport;
    assert.equal(report.show, true);
    assert.ok(report.awayMinutes >= 119);
    assert.ok(report.lines.some((line) => line.text === '1 building finished: Deep Bore 2.'));
    assert.ok(report.resources.metal > 0, 'the planets hold more than the empty record');
    assert.equal((await getEmpireSnapshot(player.userId)).returnReport.show, true, 'the card stays until it is read');

    await acknowledgeReturnReport(player.userId);
    const row = await reportRow(player);
    assert.equal(row.pending, false);
    assert.ok(Number(row.resources.metal) > 0, 'reading it records what the planets hold now');
    assert.equal((await getEmpireSnapshot(player.userId)).returnReport.show, false);
  });

  test('another empire\'s work never shows on your card', async () => {
    const player = await createPlayer(pool, { prefix: 'rr3' });
    const other = await createPlayer(pool, { prefix: 'rr4' });
    await getEmpireSnapshot(player.userId);
    await awayFor(player, 3);
    await finishBuilding(other, 10);
    const report = (await getEmpireSnapshot(player.userId)).returnReport;
    assert.ok(!report.lines.some((line) => line.text.includes('building')));
  });
}
