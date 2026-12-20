// PostgreSQL tests for the server correctness fixes: K1 (private profiles stay attackable), K2 (salvage overflow
// claims), K3 (guide timer caps expire), Y1 (alliance joins after launch, rejoin cooldown), Y2 (alliance
// management), Y4 (chain storage check before the draw), O2 (player trade gate) and D28 (no support in peace mode).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { ageAccount, createPlayer, idemKey, planetRow, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_server_fixes');

if (!database) {
  test('PostgreSQL server fixes suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { getCombatTargets, launchAttack } = await import('../src/combat.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { createWreckageField, startSalvageMission, processDueSalvageMissions } = await import('../src/wreckage.js');
  const { startBuilding, startResearch } = await import('../src/game.js');
  const social = await import('../src/social.js');
  const { chooseChainStep, dispatchChainLeg, startChain } = await import('../src/discovery-chains-db.js');
  const { CHAIN_BY_KEY, stepMaxReward } = await import('../src/discovery-chains.js');
  const { deployAllianceDefense, processDueAllianceDefenseDeployments } = await import('../src/alliance-defense.js');

  test.after(() => database.drop(pool));

  const fails = (promise, code) => assert.rejects(promise, (error) => error.code === code);
  const armed = async (prefix) => {
    const player = await createPlayer(pool, { prefix });
    await setResources(pool, player.planetId, { metal: 5000, nanite: 5000, plasma: 4000, data: 500 });
    await setShips(pool, player, { lance: 6 });
    await pool.query("UPDATE empires SET pvp_protection_until=now()-interval '8 days' WHERE id=$1", [player.empireId]);
    return player;
  };
  const attack = (attacker, defender) => launchAttack(attacker.userId, {
    originPlanetId: attacker.planetId, targetPlanetId: defender.planetId, ships: { lance: 2 }
  }, idemKey('pvp'));
  let allianceCounter = 0;
  const newAlliance = async (founder) => {
    allianceCounter += 1;
    const tag = `F${randomUUID().slice(0, 3).toUpperCase()}${allianceCounter % 10}`;
    const created = await social.createAlliance(founder.userId, { name: `Alliance ${tag}`, tag });
    return created.alliance?.id || created.id;
  };
  const roleOf = async (player) => (await pool.query('SELECT role FROM alliance_members WHERE user_id=$1', [player.userId])).rows[0]?.role || null;

  test('K1: a private profile hides the display name but the empire can still be targeted and attacked', async () => {
    const attacker = await armed('k1a');
    const defender = await armed('k1d');
    await pool.query(
      `INSERT INTO player_profiles(user_id,display_name,is_public) VALUES($1,'Hidden Name',FALSE)
       ON CONFLICT(user_id) DO UPDATE SET display_name='Hidden Name',is_public=FALSE`, [defender.userId]
    );
    const targets = await getCombatTargets(attacker.userId, 100);
    const listed = targets.find((row) => row.planetId === defender.planetId);
    assert.ok(listed, 'the private empire is listed');
    assert.equal(listed.displayName, defender.tag, 'its display name is hidden behind the username');
    assert.equal(listed.canAttack, true);
    const { mission } = await attack(attacker, defender);
    assert.ok(mission.id, 'the attack launches');
  });

  test('K2: salvage that does not fit in storage completes and leaves a storage claim', async () => {
    const player = await createPlayer(pool, { prefix: 'k2' });
    const home = await planetRow(pool, player.planetId);
    await setShips(pool, player, { wayfarer: 1 });
    const field = await withTransaction((client) => createWreckageField(client, {
      sourceType: 'expedition', sourceId: randomUUID(), systemX: home.system_x, systemY: home.system_y, metal: 300, plasma: 150
    }));
    const started = await startSalvageMission(player.userId,
      { originPlanetId: player.planetId, wreckageId: field.id, ships: { wayfarer: 1 } }, idemKey('salvage'));
    await pool.query('UPDATE wreckage_salvage_missions SET completes_at=now() WHERE id=$1', [started.mission.id]);
    await pool.query('UPDATE planets SET metal=metal_capacity,plasma=plasma_capacity,last_economy_at=now() WHERE id=$1', [player.planetId]);
    await withTransaction((client) => processDueSalvageMissions(client, 25, { logger: quietLogger }));
    const mission = (await pool.query('SELECT status FROM wreckage_salvage_missions WHERE id=$1', [started.mission.id])).rows[0];
    assert.equal(mission.status, 'completed');
    const claims = (await pool.query('SELECT metal,plasma FROM wreckage_salvage_claims WHERE mission_id=$1', [started.mission.id])).rows;
    assert.equal(claims.length, 1, 'the overflow waits in one claim');
    assert.ok(Number(claims[0].metal) > 0, JSON.stringify(claims[0]));
  });

  test('K3: guide caps end after 30 minutes and once the step is done, even unclaimed', async () => {
    const late = await createPlayer(pool, { prefix: 'k3a' });
    await setResources(pool, late.planetId, { metal: 4000, nanite: 3000, plasma: 2000, data: 1000 });
    await pool.query("UPDATE empire_guide SET created_at=now()-interval '31 minutes' WHERE empire_id=$1", [late.empireId]);
    assert.ok((await startBuilding(late.userId, late.planetId, 'deep_bore')).durationSeconds > 60, 'an old guide caps nothing');

    const player = await createPlayer(pool, { prefix: 'k3b' });
    await setResources(pool, player.planetId, { metal: 4000, nanite: 3000, plasma: 2000, data: 1000 });
    const first = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.equal(first.durationSeconds, 60);
    await pool.query("UPDATE building_jobs SET status='completed',completes_at=now() WHERE id=$1", [first.job.id]);
    await pool.query("UPDATE buildings SET level=level+1 WHERE planet_id=$1 AND building_key='deep_bore'", [player.planetId]);
    const second = await startBuilding(player.userId, player.planetId, 'deep_bore');
    assert.ok(second.durationSeconds > 60, `a finished but unclaimed step caps nothing more (${second.durationSeconds} s)`);
  });

  test('K3: a capped action is shortened once per step', async () => {
    const player = await createPlayer(pool, { prefix: 'k3c' });
    await setResources(pool, player.planetId, { metal: 8000, nanite: 6000, plasma: 2000, data: 2000 });
    await pool.query('UPDATE empire_guide SET step=2,updated_at=now() WHERE empire_id=$1', [player.empireId]);
    const first = await startResearch(player.userId, player.planetId, 'alloy_science');
    assert.ok(first.durationSeconds <= 110, `the guided research takes ${first.durationSeconds} s`);
    await pool.query("UPDATE research_jobs SET status='completed',completes_at=now() WHERE id=$1", [first.job.id]);
    const second = await startResearch(player.userId, player.planetId, 'alloy_science');
    assert.ok(second.durationSeconds > 110, `a second research is not capped (${second.durationSeconds} s)`);
  });

  test('Y1: joining the attacker\'s alliance after launch does not call the attack off', async () => {
    const attacker = await armed('y1a');
    const defender = await armed('y1d');
    const allianceId = await newAlliance(attacker);
    const { mission } = await attack(attacker, defender);
    await social.joinPublicAlliance(defender.userId, allianceId);
    await pool.query("UPDATE fleet_missions SET next_event_at=now()-interval '1 second' WHERE id=$1", [mission.id]);
    await runWorkerCycle('server-fixes-y1', { logger: quietLogger });
    const reports = await pool.query('SELECT id FROM battle_reports WHERE mission_id=$1', [mission.id]);
    assert.equal(reports.rowCount, 1, 'the battle took place');
    const aborted = await pool.query("SELECT id FROM player_notifications WHERE user_id=$1 AND notification_type='attack_aborted'", [attacker.userId]);
    assert.equal(aborted.rowCount, 0);
  });

  test('Y1: a player who leaves an alliance waits 24 hours before joining one again', async () => {
    const founder = await createPlayer(pool, { prefix: 'y1f' });
    const player = await createPlayer(pool, { prefix: 'y1p' });
    const allianceId = await newAlliance(founder);
    await social.joinPublicAlliance(player.userId, allianceId);
    const left = await social.leaveAlliance(player.userId);
    assert.ok(new Date(left.rejoinAvailableAt) > new Date());
    await assert.rejects(social.joinPublicAlliance(player.userId, allianceId),
      (error) => error.code === 'ALLIANCE_REJOIN_COOLDOWN' && Boolean(error.details.availableAt));
    await pool.query("UPDATE alliance_departures SET left_at=now()-interval '25 hours' WHERE user_id=$1", [player.userId]);
    await social.joinPublicAlliance(player.userId, allianceId);
    assert.equal(await roleOf(player), 'member');
  });

  test('Y2: invite-only alliances, applications, roles and kicks', async () => {
    const founder = await createPlayer(pool, { prefix: 'y2f' });
    const officer = await createPlayer(pool, { prefix: 'y2o' });
    const member = await createPlayer(pool, { prefix: 'y2m' });
    const applicant = await createPlayer(pool, { prefix: 'y2a' });
    const other = await createPlayer(pool, { prefix: 'y2x' });
    const allianceId = await newAlliance(founder);
    await fails(social.applyToAlliance(applicant.userId, allianceId), 'ALLIANCE_IS_OPEN');
    await social.joinPublicAlliance(officer.userId, allianceId);
    await social.joinPublicAlliance(member.userId, allianceId);

    await fails(social.setAllianceMemberRole(member.userId, allianceId, officer.tag, 'officer'), 'ALLIANCE_PERMISSION_DENIED');
    await fails(social.setAllianceMemberRole(founder.userId, allianceId, officer.tag, 'founder'), 'INVALID_ROLE');
    assert.deepEqual(await social.setAllianceMemberRole(founder.userId, allianceId, officer.tag, 'officer'), { username: officer.tag, role: 'officer' });
    await fails(social.setAllianceMemberRole(founder.userId, allianceId, founder.tag, 'member'), 'CANNOT_CHANGE_FOUNDER_ROLE');

    await fails(social.updateAllianceSettings(officer.userId, allianceId, { joinPolicy: 'invite_only' }), 'ALLIANCE_PERMISSION_DENIED');
    await fails(social.updateAllianceSettings(founder.userId, allianceId, { joinPolicy: 'closed' }), 'INVALID_JOIN_POLICY');
    await social.updateAllianceSettings(founder.userId, allianceId, { joinPolicy: 'invite_only' });
    await fails(social.joinPublicAlliance(applicant.userId, allianceId), 'ALLIANCE_INVITE_ONLY');

    const { application } = await social.applyToAlliance(applicant.userId, allianceId, { message: 'Let me in' });
    await fails(social.applyToAlliance(applicant.userId, allianceId), 'APPLICATION_ALREADY_PENDING');
    assert.equal((await social.listMyAllianceApplications(applicant.userId)).length, 1);

    const asFounder = await social.getAllianceDetails(allianceId, founder.userId);
    assert.equal(asFounder.join_policy, 'invite_only');
    assert.equal(asFounder.can_manage, true);
    assert.deepEqual(asFounder.pending_applications.map((row) => [row.id, row.username, row.message]), [[application.id, applicant.tag, 'Let me in']]);
    assert.deepEqual(new Map(asFounder.members.map((row) => [row.username, row.role])),
      new Map([[founder.tag, 'founder'], [officer.tag, 'officer'], [member.tag, 'member']]));
    const asMember = await social.getAllianceDetails(allianceId, member.userId);
    assert.equal(asMember.can_manage, false);
    assert.equal(asMember.pending_applications, null);
    assert.equal((await social.getMyAlliance(officer.userId)).myRole, 'officer');

    await fails(social.listAllianceApplications(member.userId, allianceId), 'ALLIANCE_PERMISSION_DENIED');
    await fails(social.respondAllianceApplication(member.userId, allianceId, application.id, 'accept'), 'ALLIANCE_PERMISSION_DENIED');
    assert.equal((await social.listAllianceApplications(officer.userId, allianceId)).length, 1);
    assert.equal((await social.respondAllianceApplication(officer.userId, allianceId, application.id, 'accept')).status, 'accepted');
    assert.equal(await roleOf(applicant), 'member');
    assert.equal((await social.listMyAllianceApplications(applicant.userId)).length, 0);

    // A declined and a withdrawn application leave the player outside.
    const declined = await social.applyToAlliance(other.userId, allianceId);
    assert.equal((await social.respondAllianceApplication(founder.userId, allianceId, declined.application.id, 'decline')).status, 'declined');
    const withdrawn = await social.applyToAlliance(other.userId, allianceId);
    assert.equal((await social.withdrawAllianceApplication(other.userId, withdrawn.application.id)).withdrawn, true);
    await fails(social.withdrawAllianceApplication(other.userId, withdrawn.application.id), 'APPLICATION_NOT_FOUND');
    assert.equal(await roleOf(other), null);

    // Officers remove members only; nobody removes the founder or themselves.
    await fails(social.kickAllianceMember(officer.userId, allianceId, officer.tag), 'CANNOT_KICK_SELF');
    await fails(social.kickAllianceMember(officer.userId, allianceId, founder.tag), 'ALLIANCE_PERMISSION_DENIED');
    await fails(social.kickAllianceMember(member.userId, allianceId, applicant.tag), 'ALLIANCE_PERMISSION_DENIED');
    await fails(social.kickAllianceMember(officer.userId, allianceId, other.tag), 'ALLIANCE_MEMBER_NOT_FOUND');
    assert.deepEqual(await social.kickAllianceMember(officer.userId, allianceId, applicant.tag), { removed: true, username: applicant.tag });
    assert.equal(await roleOf(applicant), null);
    await fails(social.applyToAlliance(applicant.userId, allianceId), 'ALLIANCE_REJOIN_COOLDOWN');

    // A second officer cannot remove the first; the founder can after a demotion or directly.
    await social.setAllianceMemberRole(founder.userId, allianceId, member.tag, 'officer');
    await fails(social.kickAllianceMember(member.userId, allianceId, officer.tag), 'ALLIANCE_PERMISSION_DENIED');
    await social.setAllianceMemberRole(founder.userId, allianceId, member.tag, 'member');
    assert.equal(await roleOf(member), 'member');
    await social.kickAllianceMember(founder.userId, allianceId, officer.tag);
    assert.equal(await roleOf(officer), null);

    // Opening the alliance again closes what was pending.
    const pending = await social.applyToAlliance(other.userId, allianceId);
    await social.updateAllianceSettings(founder.userId, allianceId, { joinPolicy: 'open' });
    const status = (await pool.query('SELECT status FROM alliance_applications WHERE id=$1', [pending.application.id])).rows[0].status;
    assert.equal(status, 'expired');
    await social.joinPublicAlliance(other.userId, allianceId);
    assert.equal(await roleOf(other), 'member');
  });

  test('Y4: chain storage is checked against the most an answer can pay, and the refusal names no amounts', async () => {
    const player = await createPlayer(pool, { prefix: 'y4' });
    await setResources(pool, player.planetId, { metal: 1000, nanite: 1000, plasma: 2000, data: 500 });
    await setShips(pool, player, { spark: 2 });
    const key = 'silent_foundry';
    await startChain(player.userId, key);
    await dispatchChainLeg(player.userId, key, player.planetId, 'spark');
    await pool.query("UPDATE empire_discovery_chains SET leg_completes_at=now()-interval '1 second' WHERE empire_id=$1 AND chain_key=$2", [player.empireId, key]);
    await runWorkerCycle('server-fixes-y4', { logger: quietLogger });
    const row = (await pool.query('SELECT seed,step,phase FROM empire_discovery_chains WHERE empire_id=$1 AND chain_key=$2', [player.empireId, key])).rows[0];
    assert.equal(row.phase, 'deciding');
    const careful = stepMaxReward(CHAIN_BY_KEY[key], Number(row.step), row.seed, 'careful');
    // Leave room for the careful answer (plus a little production) but not for a successful bold one.
    await pool.query(
      `UPDATE planets SET metal=metal_capacity-$2,nanite=nanite_capacity-$3,plasma=plasma_capacity-$4,data=data_capacity-$5,
              last_economy_at=now() WHERE id=$1`,
      [player.planetId, careful.metal + 20, careful.nanite + 20, careful.plasma + 20, careful.data + 20]
    );
    await assert.rejects(chooseChainStep(player.userId, key, 'bold', player.planetId),
      (error) => error.code === 'STORAGE_CAPACITY' && error.details === undefined);
    const answered = await chooseChainStep(player.userId, key, 'careful', player.planetId);
    assert.ok(answered);
  });

  test('O2: a fresh low-level account cannot trade with players; an older one can', async () => {
    const seller = await createPlayer(pool, { prefix: 'o2s' });
    await setResources(pool, seller.planetId, { metal: 1000 });
    const input = { planetId: seller.planetId, giveResource: 'metal', giveAmount: 30, wantResource: 'nanite', wantAmount: 20 };
    await assert.rejects(social.createPlayerTradeOffer(seller.userId, input, idemKey('fresh')),
      (error) => error.code === 'TRADE_NOT_ELIGIBLE' && error.status === 403);
    await assert.rejects(social.createPlayerTradeOffer(seller.userId, { ...input, wantResource: 'data', wantAmount: 1000 }, idemKey('gift')),
      (error) => error.code === 'TRADE_RATIO_OUT_OF_BAND');
    await ageAccount(pool, seller.userId);
    const { offer } = await social.createPlayerTradeOffer(seller.userId, input, idemKey('aged'));
    assert.ok(offer.id);
  });

  test('D28: an empire in peace mode cannot send alliance defense support', async () => {
    const donor = await createPlayer(pool, { prefix: 'd28' });
    await pool.query('UPDATE empires SET peace_since=now() WHERE id=$1', [donor.empireId]);
    await fails(deployAllianceDefense(donor.userId, { hostPlanetId: randomUUID(), originPlanetId: donor.planetId, ships: { lance: 1 } }, idemKey('support')), 'PEACE_MODE');
  });

  test('alliance defense support settles the origin planet before its fuel check', async () => {
    const donor = await createPlayer(pool, { prefix: 'adf' });
    const host = await createPlayer(pool, { prefix: 'adh' });
    const allianceId = await newAlliance(host);
    await social.joinPublicAlliance(donor.userId, allianceId);
    await setShips(pool, donor, { lance: 1 });
    // Stored plasma is empty, but the Star Siphon has run for ten unsettled hours.
    await setResources(pool, donor.planetId, { plasma: 0 });
    await pool.query("UPDATE planets SET last_economy_at=now()-interval '10 hours' WHERE id=$1", [donor.planetId]);
    const result = await deployAllianceDefense(donor.userId,
      { hostPlanetId: host.planetId, originPlanetId: donor.planetId, ships: { lance: 1 } }, idemKey('support'));
    assert.equal(result.replayed, false);
    const origin = await planetRow(pool, donor.planetId);
    assert.ok(Date.now() - new Date(origin.last_economy_at).getTime() < 60_000, 'the origin was settled to now');
    assert.ok(Number(origin.plasma) > 0, 'ten hours of plasma paid the fuel and some is left');
  });

  test('a support fleet that turns back on arrival tells its donor why', async () => {
    const donor = await createPlayer(pool, { prefix: 'arf' });
    const host = await createPlayer(pool, { prefix: 'arh' });
    const allianceId = await newAlliance(host);
    await social.joinPublicAlliance(donor.userId, allianceId);
    await setShips(pool, donor, { lance: 1 });
    await setResources(pool, donor.planetId, { plasma: 2000 });
    const { deployment } = await deployAllianceDefense(donor.userId,
      { hostPlanetId: host.planetId, originPlanetId: donor.planetId, ships: { lance: 1 } }, idemKey('support'));
    await social.leaveAlliance(donor.userId);
    await pool.query('UPDATE alliance_defense_deployments SET arrives_at=now() WHERE id=$1', [deployment.id]);
    await withTransaction((client) => processDueAllianceDefenseDeployments(client, 30, { logger: quietLogger }));
    const row = (await pool.query('SELECT status FROM alliance_defense_deployments WHERE id=$1', [deployment.id])).rows[0];
    assert.equal(row.status, 'returning');
    const notices = await pool.query(
      `SELECT 1 FROM player_notifications WHERE user_id=$1 AND notification_type='alliance_support_recalled' AND metadata->>'deploymentId'=$2`,
      [donor.userId, deployment.id]
    );
    assert.equal(notices.rowCount, 1);
  });
}
