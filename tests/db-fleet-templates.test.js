// PostgreSQL test for plan item E5: fleet templates are saved per empire, a same-name save replaces the
// template, and the commander rank sets how many an empire may keep.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_fleet_templates');

if (!database) {
  test('PostgreSQL fleet template suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { deleteFleetTemplate, listFleetTemplates, saveFleetTemplate } = await import('../src/fleet-templates.js');
  const { COMMANDER_RANKS } = await import('../src/commander-rank.js');

  test.after(() => database.drop(pool));

  const code = async (promise) => { try { await promise; return null; } catch (error) { return error.code; } };

  test('an Ensign keeps one template, replaces it by name, and a Lieutenant gets a second slot', async () => {
    const player = await createPlayer(pool, { prefix: 'ft1' });
    const start = await listFleetTemplates(player.userId);
    assert.equal(start.rank.key, 'ensign');
    assert.deepEqual(start.templates, []);

    const saved = await saveFleetTemplate(player.userId, { name: 'Raiders', ships: { falcon: 4, lance: 0 } });
    assert.equal(saved.templates.length, 1);
    assert.deepEqual(saved.templates[0].ships, { falcon: 4 });
    const replaced = await saveFleetTemplate(player.userId, { name: 'Raiders', ships: { bastion: 2 } });
    assert.equal(replaced.templates.length, 1);
    assert.deepEqual(replaced.templates[0].ships, { bastion: 2 });
    assert.equal(await code(saveFleetTemplate(player.userId, { name: 'Siege', ships: { lance: 3 } })), 'TEMPLATE_SLOTS_FULL');

    await pool.query(
      "INSERT INTO empire_xp_events(empire_id,path,source_type,source_id,points) VALUES($1,'combat','battle','ft1-test',$2)",
      [player.empireId, COMMANDER_RANKS[1].points]
    );
    const promoted = await saveFleetTemplate(player.userId, { name: 'Siege', ships: { lance: 3 } });
    assert.equal(promoted.rank.key, 'lieutenant');
    assert.deepEqual(promoted.templates.map((template) => template.name), ['Raiders', 'Siege']);

    const removed = await deleteFleetTemplate(player.userId, promoted.templates[0].id);
    assert.deepEqual(removed.templates.map((template) => template.name), ['Siege']);
  });

  test('templates are checked like a fleet and belong to one empire', async () => {
    const owner = await createPlayer(pool, { prefix: 'ft2o' });
    const other = await createPlayer(pool, { prefix: 'ft2x' });
    assert.equal(await code(saveFleetTemplate(owner.userId, { name: 'Bad', ships: { seed_ark: 1 } })), 'CIVILIAN_SHIP');
    assert.equal(await code(saveFleetTemplate(owner.userId, { name: 'Bad', ships: { warp_cruiser: 1 } })), 'UNKNOWN_SHIP');
    assert.equal(await code(saveFleetTemplate(owner.userId, { name: '', ships: { falcon: 1 } })), 'INVALID_FIELD');
    assert.equal(await code(saveFleetTemplate(owner.userId, { name: '<b>', ships: { falcon: 1 } })), 'INVALID_FIELD');
    const { templates } = await saveFleetTemplate(owner.userId, { name: 'Mine', ships: { falcon: 1 } });
    assert.equal(await code(deleteFleetTemplate(other.userId, templates[0].id)), 'TEMPLATE_NOT_FOUND');
    assert.deepEqual((await listFleetTemplates(other.userId)).templates, []);
  });
}
