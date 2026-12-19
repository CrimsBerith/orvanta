// PostgreSQL checks for the phase 0 hygiene fixes. They run only when ORVANTA_TEST_DATABASE_URL points at a
// server where the user may create databases; each run migrates a throwaway database and drops it afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';

const database = await createThrowawayDatabase('orvanta_hygiene');

if (!database) {
  test('PostgreSQL hygiene suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { migrate } = database;
  const { pool } = await import('../src/db.js');
  const { createEmpire } = await import('../src/game.js');
  const { launchColony } = await import('../src/colonies.js');
  const { colonyPlanetType } = await import('../src/colony-rules.js');
  const { generatePlanetProfile } = await import('../src/planet-fields.js');
  const { getNearbyGalaxy } = await import('../src/galaxy.js');
  const { startNpcContract, listNpcContractMissions, getNpcContractMission } = await import('../src/npc-contracts.js');
  const { listMigrationVersions } = await import('../src/migrations.js');

  test.after(() => database.drop(pool));

  let counter = 0;
  async function createUser() {
    counter += 1;
    const tag = `${randomBytes(3).toString('hex')}${counter}`;
    const user = await pool.query(
      "INSERT INTO users(email,username,password_hash) VALUES($1,$2,'unused') RETURNING id", [`h${tag}@example.test`, `h${tag}`]
    );
    return { userId: user.rows[0].id, tag };
  }

  test('every migration is recorded and a second run applies nothing', async () => {
    const applied = await pool.query('SELECT version FROM schema_migrations ORDER BY version');
    assert.deepEqual(applied.rows.map((row) => row.version), listMigrationVersions());
    const again = migrate();
    assert.equal(again.status, 0, again.stderr || again.stdout);
    assert.doesNotMatch(again.stdout, /Applied migration/);
  });

  test('a new empire still spawns when every starter system is full', async () => {
    await pool.query("UPDATE galaxy_systems SET region='starter-full-test' WHERE region='starter'");
    try {
      const empires = [];
      for (let index = 0; index < 3; index += 1) {
        const { userId, tag } = await createUser();
        empires.push(await createEmpire(userId, { name: `Fall${tag}`, planetType: 'terran' }));
      }
      for (const { planet } of empires) {
        assert.ok(planet.system_x >= 9990 && planet.system_x <= 10010);
        assert.ok(planet.system_y >= 9990 && planet.system_y <= 10010);
      }
      const crowded = await pool.query(
        'SELECT count(*)::int AS count FROM planets GROUP BY system_x,system_y,planet_slot HAVING count(*) > 1'
      );
      assert.equal(crowded.rowCount, 0);
    } finally {
      await pool.query("UPDATE galaxy_systems SET region='starter' WHERE region='starter-full-test'");
    }
  });

  test('the galaxy view asks for an empire with a 409, not a 500', async () => {
    const { userId } = await createUser();
    await assert.rejects(getNearbyGalaxy(userId), (error) => error.status === 409 && error.code === 'EMPIRE_REQUIRED');
  });

  test('galaxy colony previews include only eligible, truly empty slots and match the colony generator', async () => {
    const { userId, tag } = await createUser();
    const { empire, planet } = await createEmpire(userId, { name: `Preview${tag}`, planetType: 'terran' });
    await pool.query(
      `INSERT INTO technologies(empire_id,technology_key,level) VALUES($1,'astrophysics',4)
       ON CONFLICT(empire_id,technology_key) DO UPDATE SET level=EXCLUDED.level`, [empire.id]
    );
    const rivalUser=await createUser();
    const rival=await createEmpire(rivalUser.userId,{name:`Hidden${rivalUser.tag}`,planetType:'terran'});
    const home=(await pool.query('SELECT system_x,system_y,planet_slot FROM planets WHERE id=$1',[planet.id])).rows[0];
    const alreadyTaken=await pool.query(
      `SELECT planet_slot FROM planets WHERE system_x=$1 AND system_y=$2
       UNION SELECT planet_slot FROM colony_missions WHERE system_x=$1 AND system_y=$2 AND status='outbound'`,
      [home.system_x,home.system_y]
    );
    const occupied=new Set(alreadyTaken.rows.map(row=>Number(row.planet_slot)));
    const eligible=Array.from({length:11},(_,i)=>i+3);
    const hiddenSlot=eligible.find(slot=>!occupied.has(slot));
    occupied.add(hiddenSlot);
    const outboundSlot=eligible.find(slot=>!occupied.has(slot));
    await pool.query('UPDATE planets SET system_x=$2,system_y=$3,planet_slot=$4 WHERE id=$1',
      [rival.planet.id,home.system_x,home.system_y,hiddenSlot]);
    await pool.query('UPDATE empires SET public_visibility=FALSE WHERE id=$1',[rival.empire.id]);
    await pool.query('UPDATE planets SET plasma=10000 WHERE id=$1',[planet.id]);
    await pool.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,'seed_ark',1)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=EXCLUDED.quantity`,
      [empire.id,planet.id]
    );
    const mission=await launchColony(userId,{
      originPlanetId:planet.id,systemX:Number(home.system_x),systemY:Number(home.system_y),
      slot:outboundSlot,name:'Preview Outbound',role:'mining'
    });
    assert.ok(mission.mission.id);

    const galaxy=await getNearbyGalaxy(userId,2);
    assert.deepEqual(galaxy.colonyAccess,{astrophysicsLevel:4,minSlot:3,maxSlot:13});
    const homeSystem=galaxy.systems.find(system=>system.x===Number(home.system_x)&&system.y===Number(home.system_y));
    assert.ok(homeSystem);
    assert.ok(!homeSystem.planets.some(item=>item.id===rival.planet.id),'private planet details stay hidden');
    const homeCandidates=galaxy.colonyCandidates.filter(candidate=>candidate.systemX===Number(home.system_x)&&candidate.systemY===Number(home.system_y));
    assert.ok(homeCandidates.length>0,'free local orbital positions are previewed');
    assert.ok(!galaxy.colonyCandidates.some(candidate=>candidate.systemX===Number(home.system_x)&&candidate.systemY===Number(home.system_y)&&candidate.slot===hiddenSlot),
      'a private occupied slot is not misreported as free');
    assert.ok(!galaxy.colonyCandidates.some(candidate=>candidate.systemX===Number(home.system_x)&&candidate.systemY===Number(home.system_y)&&candidate.slot===outboundSlot),
      'an inbound Seed Ark reserves its slot');
    const preview=homeCandidates[0];
    const type=colonyPlanetType(preview.systemX,preview.systemY,preview.slot);
    const profile=generatePlanetProfile(preview.systemX,preview.systemY,preview.slot,{planetType:type});
    assert.equal(preview.planetType,type);
    assert.equal(preview.diameterKm,profile.diameterKm);
    assert.equal(preview.fields,profile.baseFields);
    assert.equal(preview.temperatureC,profile.temperature);
    assert.deepEqual(preview.environment,profile.environment,'preview and colony founding use the same deterministic environment');
    assert.ok(galaxy.colonyCandidates.every(candidate=>candidate.slot>=3&&candidate.slot<=13),'Astrophysics limits are applied');
  });

  test('NPC contract responses do not reveal the mission seed', async () => {
    const { userId, tag } = await createUser();
    const { planet } = await createEmpire(userId, { name: `Pve${tag}`, planetType: 'terran' });
    await pool.query('UPDATE planets SET plasma=1000 WHERE id=$1', [planet.id]);
    const started = await startNpcContract(userId, 'asterion_convoy_escort', { originPlanetId: planet.id, ships: { spark: 1 } }, `pve-${tag}`);
    assert.equal('seed' in started.mission, false);
    assert.equal('request_hash' in started.mission, false);
    const [listed] = await listNpcContractMissions(userId);
    assert.equal('seed' in listed, false);
    const single = await getNpcContractMission(userId, started.mission.id);
    assert.equal('seed' in single, false);
    const stored = await pool.query('SELECT seed FROM npc_pve_missions WHERE id=$1', [started.mission.id]);
    assert.notEqual(stored.rows[0].seed, null, 'the seed is still stored server-side');
  });
}
