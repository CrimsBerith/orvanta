// PostgreSQL test for plan item Y2: diplomacy. A goodwill envoy pays its gift when it leaves and raises standing
// when it comes home; a treaty envoy brings back a counter-offer that can be bargained once or twice and then signed
// for a tribute; a running Tariff Concord lowers market prices and Quiet Lanes halves convoy risk; breaking a treaty
// costs the fixed penalty and starts a cooldown; alliance duties feed the alliance charter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { createPlayer, idemKey, planetRow, quietLogger, setResources, setShips } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_diplomacy');

if (!database) {
  test('PostgreSQL diplomacy suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool, withTransaction } = await import('../src/db.js');
  const { runWorkerCycle } = await import('../src/worker.js');
  const { quoteTradeConvoy } = await import('../src/trade.js');
  const { awardEmpireXp } = await import('../src/empire-progress.js');
  const { createAlliance } = await import('../src/social.js');
  const { adjustNpcRelation, reputationByHandle } = await import('../src/npc-reputation-db.js');
  const {
    acceptOffer, bargainOffer, breakTreaty, declineOffer, getAllianceCharter, getDiplomacyBoard, setAllianceDuty, startEnvoy
  } = await import('../src/diplomacy.js');
  const { BREAK_COOLDOWN_HOURS, BREAK_REPUTATION_LOSS, GOODWILL_REPUTATION, TARIFF_DISCOUNT, tributeRange } = await import('../src/diplomacy-engine.js');

  test.after(() => database.drop(pool));

  const rich = { metal: 20000, nanite: 20000, plasma: 20000, data: 0 };
  const finishEnvoys = async (player) => {
    await pool.query(
      "UPDATE diplomacy_envoys SET completes_at=now()-interval '1 second' WHERE owner_empire_id=$1 AND status='active'", [player.empireId]
    );
    await runWorkerCycle('diplomacy-worker', { logger: quietLogger });
  };
  const standing = async (player, handle) => (await reputationByHandle(pool, player.empireId)).get(handle);
  const raiseStanding = async (player, handle, delta) => {
    const npc = await standing(player, handle);
    await adjustNpcRelation(pool, { playerEmpireId: player.empireId, npcEmpireId: npc.npcEmpireId, delta, npcName: npc.name });
  };
  const diplomacyPoints = async (player, sourceType) => Number((await pool.query(
    "SELECT COALESCE(sum(points),0) AS points FROM empire_xp_events WHERE empire_id=$1 AND path='diplomacy' AND source_type=$2",
    [player.empireId, sourceType]
  )).rows[0].points);
  const signTreaty = async (player, { handle, treatyType, days = 3 }) => {
    const sent = await startEnvoy(player.userId, { npcHandle: handle, kind: 'treaty', treatyType, days, originPlanetId: player.planetId }, idemKey('treaty'));
    await finishEnvoys(player);
    const signed = await acceptOffer(player.userId, sent.envoy.id, { planetId: player.planetId });
    return { envoy: sent.envoy, treaty: signed.treaty, payment: signed.payment };
  };

  test('the board lists the three starter NPCs, opens Quiet Lanes only, and starts at one treaty slot', async () => {
    const player = await createPlayer(pool, { prefix: 'dp1' });
    const board = await getDiplomacyBoard(player.userId);
    assert.deepEqual(board.npcs.map((npc) => npc.handle), ['helion_exchange', 'asterion_compact', 'veyra_survey_union']);
    assert.ok(board.npcs.every((npc) => npc.envoySeconds <= 1800), 'no envoy trip runs over 30 minutes');
    assert.deepEqual(board.npcs[0].treaties.map((type) => type.open), [true, false, false]);
    assert.equal(board.title.key, 'attache');
    assert.equal(board.treatySlots, 1);
    assert.equal(board.alliance, null);
    assert.deepEqual(board.penalty, { reputationLoss: BREAK_REPUTATION_LOSS, cooldownHours: BREAK_COOLDOWN_HOURS, tributeRefunded: false });
  });

  test('a goodwill envoy pays its gift, comes home with standing and earns diplomacy points', async () => {
    const player = await createPlayer(pool, { prefix: 'dp2' });
    await setResources(pool, player.planetId, rich);
    const input = { npcHandle: 'helion_exchange', kind: 'goodwill', originPlanetId: player.planetId };
    const key = idemKey('goodwill');
    const sent = await startEnvoy(player.userId, input, key);
    assert.equal(sent.replayed, false);
    assert.equal(sent.envoy.seed, undefined, 'the seed stays on the server');
    assert.equal((await startEnvoy(player.userId, input, key)).replayed, true);
    await assert.rejects(startEnvoy(player.userId, { ...input, npcHandle: 'asterion_compact' }, key), { code: 'IDEMPOTENCY_CONFLICT' });
    const planet = await planetRow(pool, player.planetId);
    assert.ok(Number(planet.metal) <= rich.metal - sent.gift.metal + 50, 'the gift was paid');

    const before = (await standing(player, 'helion_exchange')).score;
    await finishEnvoys(player);
    const envoy = (await pool.query('SELECT status FROM diplomacy_envoys WHERE id=$1', [sent.envoy.id])).rows[0];
    assert.equal(envoy.status, 'completed');
    assert.equal((await standing(player, 'helion_exchange')).score, before + GOODWILL_REPUTATION);
    assert.ok(await diplomacyPoints(player, 'envoy_mission') > 0);
    const notes = await pool.query("SELECT 1 FROM player_notifications WHERE user_id=$1 AND notification_type='diplomacy_envoy_home'", [player.userId]);
    assert.equal(notes.rowCount, 1);
  });

  test('a Tariff Concord is offered, bargained, signed for its tribute and lowers the market price', async () => {
    const player = await createPlayer(pool, { prefix: 'dp3' });
    await setResources(pool, player.planetId, rich);
    await setShips(pool, player, { wayfarer: 2 });
    await raiseStanding(player, 'helion_exchange', 12);
    const route = { fromMarket: 'helion_bazaar', toMarket: 'asterion_foundry', goodKey: 'nanite_gel', quantity: 200, ships: { wayfarer: 1 }, originPlanetId: player.planetId };
    const before = await quoteTradeConvoy(player.userId, route);
    assert.equal(before.tariffDiscount, 0);

    const sent = await startEnvoy(player.userId, {
      npcHandle: 'helion_exchange', kind: 'treaty', treatyType: 'tariff_concord', days: 3, originPlanetId: player.planetId
    }, idemKey('concord'));
    assert.equal(sent.gift, null, 'a treaty envoy carries no gift');
    await finishEnvoys(player);
    const offer = (await pool.query('SELECT status,tribute FROM diplomacy_envoys WHERE id=$1', [sent.envoy.id])).rows[0];
    assert.equal(offer.status, 'offer');
    const range = tributeRange({ type: 'tariff_concord', days: 3, tier: 2 });
    assert.ok(Number(offer.tribute) >= range.low && Number(offer.tribute) <= range.high, `tribute ${offer.tribute} in ${range.low}–${range.high}`);

    const round = await bargainOffer(player.userId, sent.envoy.id);
    assert.equal(round.round, 1);
    assert.equal(round.roundsLeft, 1);
    assert.ok(round.success ? round.tribute < Number(offer.tribute) : round.tribute > Number(offer.tribute));
    await bargainOffer(player.userId, sent.envoy.id);
    await assert.rejects(bargainOffer(player.userId, sent.envoy.id), { code: 'BARGAIN_EXHAUSTED' });

    const signed = await acceptOffer(player.userId, sent.envoy.id, { planetId: player.planetId });
    assert.equal(signed.treaty.status, 'active');
    assert.equal(signed.treaty.treaty_type, 'tariff_concord');
    assert.ok(await diplomacyPoints(player, 'treaty_signed') > 0);
    await assert.rejects(acceptOffer(player.userId, sent.envoy.id, { planetId: player.planetId }), { code: 'OFFER_CLOSED' });

    const after = await quoteTradeConvoy(player.userId, route);
    assert.equal(after.tariffDiscount, TARIFF_DISCOUNT);
    assert.ok(after.buyCost < before.buyCost, 'the concord lowers what the cargo costs');
  });

  test('Quiet Lanes halves convoy risk; breaking it costs standing and starts a cooldown', async () => {
    const player = await createPlayer(pool, { prefix: 'dp4' });
    await setResources(pool, player.planetId, rich);
    await setShips(pool, player, { wayfarer: 2 });
    const route = { fromMarket: 'helion_bazaar', toMarket: 'asterion_foundry', goodKey: 'nanite_gel', quantity: 200, ships: { wayfarer: 1 }, originPlanetId: player.planetId };
    const before = await quoteTradeConvoy(player.userId, route);
    assert.equal(before.safeLane, false);

    const { treaty } = await signTreaty(player, { handle: 'helion_exchange', treatyType: 'quiet_lanes' });
    const after = await quoteTradeConvoy(player.userId, route);
    assert.equal(after.safeLane, true);
    assert.ok(after.risk < before.risk, `risk ${after.risk} under ${before.risk}`);

    const signedScore = (await standing(player, 'helion_exchange')).score;
    const broken = await breakTreaty(player.userId, treaty.id);
    assert.equal(broken.reputationLoss, BREAK_REPUTATION_LOSS);
    assert.equal(broken.tributeRefunded, false);
    assert.equal((await standing(player, 'helion_exchange')).score, signedScore - BREAK_REPUTATION_LOSS);
    const row = (await pool.query('SELECT status,cooldown_until FROM diplomacy_treaties WHERE id=$1', [treaty.id])).rows[0];
    assert.equal(row.status, 'broken');
    assert.ok(new Date(row.cooldown_until).getTime() > Date.now());
    await assert.rejects(breakTreaty(player.userId, treaty.id), { code: 'TREATY_NOT_ACTIVE' });
    await assert.rejects(startEnvoy(player.userId, {
      npcHandle: 'helion_exchange', kind: 'treaty', treatyType: 'quiet_lanes', days: 3, originPlanetId: player.planetId
    }, idemKey('again')), { code: 'TREATY_COOLDOWN' });
    assert.equal((await quoteTradeConvoy(player.userId, route)).safeLane, false);
  });

  test('locked treaties, a third envoy, a full slot and an empty store are refused without taking anything', async () => {
    const player = await createPlayer(pool, { prefix: 'dp5' });
    await setResources(pool, player.planetId, { metal: 0, nanite: 0, plasma: 0, data: 0 });
    const goodwill = { npcHandle: 'helion_exchange', kind: 'goodwill', originPlanetId: player.planetId };
    await assert.rejects(startEnvoy(player.userId, goodwill, idemKey('broke')), { code: 'INSUFFICIENT_RESOURCES' });
    await assert.rejects(startEnvoy(player.userId, {
      npcHandle: 'asterion_compact', kind: 'treaty', treatyType: 'tariff_concord', days: 3, originPlanetId: player.planetId
    }, idemKey('locked')), { code: 'TREATY_TIER_LOCKED' });
    await assert.rejects(startEnvoy(player.userId, { ...goodwill, kind: 'spy' }, idemKey('kind')), { code: 'INVALID_ENVOY_KIND' });
    await assert.rejects(startEnvoy(player.userId, {
      npcHandle: 'asterion_compact', kind: 'treaty', treatyType: 'quiet_lanes', days: 5, originPlanetId: player.planetId
    }, idemKey('days')), { code: 'INVALID_TREATY_DAYS' });
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM diplomacy_envoys WHERE owner_empire_id=$1', [player.empireId])).rows[0].count, 0);

    await setResources(pool, player.planetId, rich);
    await startEnvoy(player.userId, goodwill, idemKey('one'));
    await startEnvoy(player.userId, { ...goodwill, npcHandle: 'asterion_compact' }, idemKey('two'));
    await assert.rejects(startEnvoy(player.userId, { ...goodwill, npcHandle: 'veyra_survey_union' }, idemKey('three')), { code: 'ENVOY_LIMIT' });
    await finishEnvoys(player);

    await signTreaty(player, { handle: 'helion_exchange', treatyType: 'quiet_lanes' });
    await assert.rejects(startEnvoy(player.userId, {
      npcHandle: 'asterion_compact', kind: 'treaty', treatyType: 'quiet_lanes', days: 3, originPlanetId: player.planetId
    }, idemKey('slot')), { code: 'TREATY_SLOTS_FULL' });

    const declined = await startEnvoy(player.userId, {
      npcHandle: 'asterion_compact', kind: 'goodwill', originPlanetId: player.planetId
    }, idemKey('home'));
    await finishEnvoys(player);
    await assert.rejects(declineOffer(player.userId, declined.envoy.id), { code: 'OFFER_CLOSED' }, 'a goodwill envoy brings no offer');
  });

  test('points on the duty path feed the alliance charter and raise its first banner; other paths do not', async () => {
    const player = await createPlayer(pool, { prefix: 'dp6' });
    await assert.rejects(setAllianceDuty(player.userId, { duty: 'merchant' }), { code: 'ALLIANCE_MEMBERSHIP_NOT_FOUND' });
    await createAlliance(player.userId, { name: `Charter ${player.tag}`.slice(0, 32), tag: 'CHT' });
    await assert.rejects(setAllianceDuty(player.userId, { duty: 'diplomat' }), { code: 'ALLIANCE_DUTY_NOT_FOUND' });
    const chosen = await setAllianceDuty(player.userId, { duty: 'merchant' });
    assert.equal(chosen.duty, 'merchant');
    await assert.rejects(setAllianceDuty(player.userId, { duty: 'architect' }), { code: 'ALLIANCE_DUTY_COOLDOWN' });

    await withTransaction((client) => awardEmpireXp(client, { empireId: player.empireId, path: 'build', sourceType: 'test_build', sourceId: 'b1', points: 900 }));
    assert.equal((await getAllianceCharter(player.userId)).charter.points, 0, 'build points do not count for a merchant');

    await withTransaction((client) => awardEmpireXp(client, { empireId: player.empireId, path: 'trade', sourceType: 'test_trade', sourceId: 't1', points: 500 }));
    const charter = await getAllianceCharter(player.userId);
    assert.equal(charter.charter.points, 500);
    assert.equal(charter.charter.stage, 1);
    assert.equal(charter.contribution, 500);
    const notes = await pool.query("SELECT 1 FROM player_notifications WHERE user_id=$1 AND notification_type='alliance_charter_stage'", [player.userId]);
    assert.equal(notes.rowCount, 1);
    assert.equal((await getDiplomacyBoard(player.userId)).alliance.duty, 'merchant');
  });
}
