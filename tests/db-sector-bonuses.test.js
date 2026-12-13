// PostgreSQL tests: a megastructure bonus lasts only while its alliance controls the sector.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, setResources, idemKey } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_sector');

if (!database) {
  test('sector bonus suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const { startResearch } = await import('../src/game.js');
  const { hasPlanetMegaBonus, hasSectorMegaBonus } = await import('../src/mega-bonuses.js');
  const { MEGA_PROJECTS } = await import('../src/sector-engine.js');
  const { contributeToMegaProject, listMegaProjects } = await import('../src/sectors.js');

  test.after(() => database.drop(pool));

  async function allianceFor(player, tag) {
    const alliance = await pool.query(
      'INSERT INTO alliances(name,tag,founder_user_id) VALUES($1,$2,$3) RETURNING id', [`A ${player.tag}`.slice(0, 32), tag, player.userId]
    );
    await pool.query("INSERT INTO alliance_members(alliance_id,user_id,role) VALUES($1,$2,'founder')", [alliance.rows[0].id, player.userId]);
    return alliance.rows[0].id;
  }

  async function sectorOf(planetId) {
    const row = await pool.query(
      `SELECT sd.sector_key FROM planets p JOIN sector_definitions sd
          ON p.system_x BETWEEN sd.min_x AND sd.max_x AND p.system_y BETWEEN sd.min_y AND sd.max_y WHERE p.id=$1`, [planetId]
    );
    assert.equal(row.rowCount, 1, 'home planets start inside a Haven Reach sector');
    return row.rows[0].sector_key;
  }

  async function operationalProject(sectorKey, allianceId, createdBy, projectType) {
    const definition = MEGA_PROJECTS[projectType];
    await pool.query(
      `INSERT INTO mega_projects(sector_key,alliance_id,project_type,status,requirements,funded,build_seconds,created_by,started_at,completes_at,operational_at)
       VALUES($1,$2,$3,'operational',$4,$4,$5,$6,now(),now(),now())`,
      [sectorKey, allianceId, projectType, JSON.stringify(definition.requirements), definition.buildSeconds, createdBy]
    );
  }

  const control = (sectorKey, allianceId) => pool.query(
    'UPDATE sector_control SET controller_alliance_id=$2, controlled_at=now() WHERE sector_key=$1', [sectorKey, allianceId]
  );

  async function researchSeconds(player) {
    await pool.query("UPDATE research_jobs SET status='cancelled' WHERE empire_id=$1 AND status='active'", [player.empireId]);
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 1000, data: 500 });
    const { durationSeconds } = await startResearch(player.userId, player.planetId, 'alloy_science');
    return durationSeconds;
  }

  test('the research array speeds research only while its alliance controls the sector', async () => {
    const owner = await createPlayer(pool, { prefix: 'ra' });
    const rival = await createPlayer(pool, { prefix: 'rb' });
    await pool.query(
      "INSERT INTO buildings(planet_id,building_key,level) VALUES($1,'codex',1) ON CONFLICT(planet_id,building_key) DO UPDATE SET level=1",
      [owner.planetId]
    );
    const ownerAlliance = await allianceFor(owner, 'RAO');
    const rivalAlliance = await allianceFor(rival, 'RAR');
    const sectorKey = await sectorOf(owner.planetId);
    await operationalProject(sectorKey, ownerAlliance, owner.userId, 'research_array');

    await control(sectorKey, null);
    const uncontrolled = await researchSeconds(owner);
    await control(sectorKey, ownerAlliance);
    const controlled = await researchSeconds(owner);
    await control(sectorKey, rivalAlliance);
    const lost = await researchSeconds(owner);

    assert.equal(controlled, Math.ceil(uncontrolled * 0.9));
    assert.equal(lost, uncontrolled, 'the bonus ends when another alliance takes the sector');
  });

  test('orbital shipyard and gate checks follow sector control too', async () => {
    const owner = await createPlayer(pool, { prefix: 'sa' });
    const rival = await createPlayer(pool, { prefix: 'sb' });
    const ownerAlliance = await allianceFor(owner, 'SAO');
    const rivalAlliance = await allianceFor(rival, 'SAR');
    const sectorKey = await sectorOf(owner.planetId);
    await operationalProject(sectorKey, ownerAlliance, owner.userId, 'orbital_shipyard');
    await operationalProject(sectorKey, ownerAlliance, owner.userId, 'galactic_gate');

    await control(sectorKey, ownerAlliance);
    assert.equal(await hasPlanetMegaBonus(pool, owner.userId, owner.planetId, 'orbital_shipyard'), true);
    assert.equal(await hasSectorMegaBonus(pool, sectorKey, ownerAlliance, 'galactic_gate'), true);
    assert.equal(await hasSectorMegaBonus(pool, sectorKey, rivalAlliance, 'galactic_gate'), false, 'a rival never borrows the gate');
    assert.equal(await hasSectorMegaBonus(pool, sectorKey, null, 'galactic_gate'), false);

    await control(sectorKey, rivalAlliance);
    assert.equal(await hasPlanetMegaBonus(pool, owner.userId, owner.planetId, 'orbital_shipyard'), false);
    assert.equal(await hasSectorMegaBonus(pool, sectorKey, ownerAlliance, 'galactic_gate'), false);
    assert.equal(await hasSectorMegaBonus(pool, sectorKey, rivalAlliance, 'galactic_gate'), false, 'the new controller does not inherit it');
  });
  test('an alliance that loses the sector cannot keep funding its megastructure', async () => {
    const owner = await createPlayer(pool, { prefix: 'ma' });
    const rival = await createPlayer(pool, { prefix: 'mb' });
    const ownerAlliance = await allianceFor(owner, 'MAO');
    const rivalAlliance = await allianceFor(rival, 'MAR');
    const sectorKey = await sectorOf(owner.planetId);
    const definition = MEGA_PROJECTS.research_array;
    // Earlier tests may have built a research array in this same sector; one per sector is allowed.
    await pool.query("DELETE FROM mega_projects WHERE sector_key=$1 AND project_type='research_array'", [sectorKey]);
    const project = await pool.query(
      `INSERT INTO mega_projects(sector_key,alliance_id,project_type,status,requirements,funded,build_seconds,created_by)
       VALUES($1,$2,'research_array','funding',$3,'{"metal":0,"nanite":0,"plasma":0,"data":0}'::jsonb,$4,$5) RETURNING id`,
      [sectorKey, ownerAlliance, JSON.stringify(definition.requirements), definition.buildSeconds, owner.userId]
    );
    const projectId = project.rows[0].id;
    await setResources(pool, owner.planetId, { metal: 5000, nanite: 5000, plasma: 1000, data: 500 });
    const gift = { planetId: owner.planetId, resources: { metal: 100, nanite: 0, plasma: 0, data: 0 } };

    await control(sectorKey, ownerAlliance);
    const held = await contributeToMegaProject(owner.userId, projectId, gift, idemKey('mega-held'));
    assert.equal(held.replayed, false);
    assert.equal((await listMegaProjects(owner.userId, sectorKey)).projects.find((p) => p.id === projectId).canContribute, true);

    await control(sectorKey, rivalAlliance);
    await assert.rejects(
      contributeToMegaProject(owner.userId, projectId, gift, idemKey('mega-lost')),
      { status: 409, code: 'SECTOR_CONTROL_LOST' }
    );
    const listed = (await listMegaProjects(owner.userId, sectorKey)).projects.find((p) => p.id === projectId);
    assert.equal(listed.canContribute, false);
    assert.equal(Number(listed.funded.metal), 100, 'funding already given stays with the project');

    await control(sectorKey, ownerAlliance);
    const retaken = await contributeToMegaProject(owner.userId, projectId, gift, idemKey('mega-retaken'));
    assert.equal(Number(retaken.funded.metal), 200);
  });
}
