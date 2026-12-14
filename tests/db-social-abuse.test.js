// PostgreSQL integration tests for social abuse fixes: blocks that cannot be taken over, no trading
// across a block, and durable limits on open trade offers and private messages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThrowawayDatabase } from './helpers/throwaway-db.js';
import { ageAccount, createPlayer, setResources, planetRow, idemKey } from './helpers/fixtures.js';

const database = await createThrowawayDatabase('orvanta_social');

if (!database) {
  test('PostgreSQL social abuse suite (set ORVANTA_TEST_DATABASE_URL to run)', { skip: true }, () => {});
} else {
  const { pool } = await import('../src/db.js');
  const social = await import('../src/social.js');
  test.after(() => database.drop(pool));

  async function friends(a, b) {
    await social.requestFriend(a.userId, b.tag);
    await social.respondFriendRequest(b.userId, a.tag, 'accept');
  }

  function offerInput(player, overrides = {}) {
    return { planetId: player.planetId, giveResource: 'metal', giveAmount: 10, wantResource: 'nanite', wantAmount: 5, ...overrides };
  }

  async function relation(a, b) {
    const [low, high] = a.userId < b.userId ? [a.userId, b.userId] : [b.userId, a.userId];
    return (await pool.query('SELECT status,blocked_by FROM player_relationships WHERE user_low=$1 AND user_high=$2', [low, high])).rows[0];
  }

  test('a block by one player cannot be taken over by the blocked player', async () => {
    const a = await createPlayer(pool, { prefix: 'ba' });
    const b = await createPlayer(pool, { prefix: 'bb' });
    await friends(a, b);
    await social.blockPlayer(b.userId, a.tag);
    const second = await social.blockPlayer(a.userId, b.tag);
    assert.equal(second.alreadyBlocked, true);
    assert.equal((await relation(a, b)).blocked_by, b.userId);
    await assert.rejects(social.unblockPlayer(a.userId, b.tag), { code: 'BLOCK_NOT_FOUND' });
    await assert.rejects(social.requestFriend(a.userId, b.tag), { code: 'PLAYER_BLOCKED' });
    await social.unblockPlayer(b.userId, a.tag);
    assert.equal(await relation(a, b), undefined);
    await assert.rejects(social.blockPlayer(a.userId, a.tag), { code: 'SELF_BLOCK' });
  });

  for (const blocker of ['seller', 'buyer']) {
    test(`a trade offer is hidden and cannot be accepted when the ${blocker} blocked the other player`, async () => {
      const seller = await createPlayer(pool, { prefix: 'ts' });
      const buyer = await createPlayer(pool, { prefix: 'tb' });
      await ageAccount(pool, seller.userId);
      await ageAccount(pool, buyer.userId);
      await setResources(pool, seller.planetId, { metal: 1000 });
      await setResources(pool, buyer.planetId, { nanite: 1000 });
      const { offer } = await social.createPlayerTradeOffer(seller.userId, offerInput(seller), idemKey('offer'));
      assert.ok((await social.listPlayerTradeOffers(buyer.userId)).some((row) => row.id === offer.id));
      if (blocker === 'seller') await social.blockPlayer(seller.userId, buyer.tag);
      else await social.blockPlayer(buyer.userId, seller.tag);
      assert.ok(!(await social.listPlayerTradeOffers(buyer.userId)).some((row) => row.id === offer.id));
      await assert.rejects(social.acceptPlayerTradeOffer(buyer.userId, offer.id, buyer.planetId, idemKey('accept')), { code: 'PLAYER_BLOCKED' });
      const buyerPlanet = await planetRow(pool, buyer.planetId);
      assert.equal(Number(buyerPlanet.nanite), 1000);
      assert.equal(Number(buyerPlanet.metal), 0);
      const status = (await pool.query('SELECT status FROM player_trade_offers WHERE id=$1', [offer.id])).rows[0].status;
      assert.equal(status, 'open');
    });
  }

  test('a seller can hold at most the open offer limit, including under parallel requests', async () => {
    const seller = await createPlayer(pool, { prefix: 'lo' });
    await ageAccount(pool, seller.userId);
    await setResources(pool, seller.planetId, { metal: 5000 });
    const limit = social.MAX_OPEN_TRADE_OFFERS;
    const created = [];
    for (let index = 0; index < limit - 2; index += 1) {
      created.push((await social.createPlayerTradeOffer(seller.userId, offerInput(seller), idemKey('o'))).offer);
    }
    const parallel = await Promise.allSettled(
      Array.from({ length: 5 }, () => social.createPlayerTradeOffer(seller.userId, offerInput(seller), idemKey('p')))
    );
    assert.equal(parallel.filter((result) => result.status === 'fulfilled').length, 2);
    for (const result of parallel.filter((item) => item.status === 'rejected')) assert.equal(result.reason.code, 'TRADE_OFFER_LIMIT');
    const open = await pool.query("SELECT count(*)::int AS count FROM player_trade_offers WHERE seller_user_id=$1 AND status='open'", [seller.userId]);
    assert.equal(open.rows[0].count, limit);
    assert.equal(Number((await planetRow(pool, seller.planetId)).metal), 5000 - limit * 10);
    // A replay of an accepted request still answers, even at the limit.
    const key = idemKey('replay');
    await social.cancelPlayerTradeOffer(seller.userId, created[0].id);
    const first = await social.createPlayerTradeOffer(seller.userId, offerInput(seller), key);
    const replay = await social.createPlayerTradeOffer(seller.userId, offerInput(seller), key);
    assert.equal(replay.replayed, true);
    assert.equal(replay.offer.id, first.offer.id);
    await assert.rejects(social.createPlayerTradeOffer(seller.userId, offerInput(seller), idemKey('over')), { code: 'TRADE_OFFER_LIMIT' });
    // Expired offers no longer count.
    await pool.query("UPDATE player_trade_offers SET expires_at=now()-interval '1 minute' WHERE id=$1", [first.offer.id]);
    await social.createPlayerTradeOffer(seller.userId, offerInput(seller), idemKey('after-expiry'));
  });

  test('unread messages to one player are capped until that player reads them', async () => {
    const a = await createPlayer(pool, { prefix: 'ma' });
    const b = await createPlayer(pool, { prefix: 'mb' });
    await friends(a, b);
    const cap = social.MAX_UNREAD_MESSAGES_PER_PEER;
    const firstKey = idemKey('m0');
    await social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: 'hello 0' }, firstKey);
    for (let index = 1; index < cap; index += 1) {
      await social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: `hello ${index}` }, idemKey(`m${index}`));
    }
    await assert.rejects(social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: 'one more' }, idemKey('over')), { code: 'UNREAD_LIMIT_REACHED' });
    const replay = await social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: 'hello 0' }, firstKey);
    assert.equal(replay.replayed, true);
    // The other player can still answer.
    await social.sendPlayerMessage(b.userId, { toUsername: a.tag, body: 'slow down' }, idemKey('reply'));
    await social.markConversationRead(b.userId, a.tag);
    const after = await social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: 'sorry' }, idemKey('after-read'));
    assert.equal(after.replayed, false);
  });

  test('a sender is capped per hour across all conversations', async () => {
    const a = await createPlayer(pool, { prefix: 'ha' });
    const b = await createPlayer(pool, { prefix: 'hb' });
    const c = await createPlayer(pool, { prefix: 'hc' });
    await friends(a, b);
    await friends(a, c);
    await pool.query(
      `INSERT INTO player_messages(sender_user_id,recipient_user_id,body,idempotency_key,read_at)
       SELECT $1,$2,'seed','seed-'||g||'-'||$3,now() FROM generate_series(1,$4::int) g`,
      [a.userId, c.userId, a.tag, social.MAX_MESSAGES_PER_HOUR]
    );
    await assert.rejects(social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: 'hi' }, idemKey('h')), { code: 'MESSAGE_LIMIT_REACHED' });
    await pool.query("UPDATE player_messages SET sent_at=now()-interval '2 hours' WHERE sender_user_id=$1", [a.userId]);
    const sent = await social.sendPlayerMessage(a.userId, { toUsername: b.tag, body: 'hi' }, idemKey('h2'));
    assert.equal(sent.replayed, false);
  });
}
