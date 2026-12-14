import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { settlePlanetEconomy } from './game.js';
import { calculateEscrowRefund, npcPaymentCredit } from './npc-market-policy.js';
import { NPC_PRESENTATION_LABEL } from './npc-roster.js';
import { adjustNpcRelation, npcTier } from './npc-reputation-db.js';
import { discountedAmount } from './npc-reputation.js';
import { activeTreaties, treatyMarketDiscount } from './treaties.js';
import { equippedArtifactBonuses } from './artifacts-db.js';
import { UUID_PATTERN } from './validation.js';

async function writeNpcEvent(client, empireId, eventType, headline, narrative, metadata = {}) {
  await client.query(
    `INSERT INTO npc_activity_events(empire_id,event_type,headline,narrative,metadata)
     VALUES($1,$2,$3,$4,$5::jsonb)`,
    [empireId, eventType, headline, narrative, JSON.stringify({ ...metadata, isNpc: true, behaviorMode: 'scripted' })]
  );
}

async function expireNpcMarketOffers(client, limit = 20) {
  const due = await client.query(
    `SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id
      WHERE o.active=TRUE AND np.enabled=TRUE AND np.is_starter_npc=TRUE AND o.expires_at<=now()
      ORDER BY expires_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
    [limit]
  );
  for (const offer of due.rows) {
    if (Number(offer.escrow_remaining) > 0) {
      const planetResult = await client.query(`SELECT * FROM planets WHERE id=$1 FOR UPDATE`, [offer.planet_id]);
      if (planetResult.rowCount) {
        // Settle first (finding D14): the refund must be measured against the produced stock, and the later
        // settlement must not overwrite the refunded column with its old snapshot.
        const { planet } = await settlePlanetEconomy(client, planetResult.rows[0]);
        const resource = offer.give_resource;
        const plan = calculateEscrowRefund({
          escrowRemaining: offer.escrow_remaining,
          currentAmount: planet[resource],
          capacity: planet[`${resource}_capacity`]
        });
        if (plan.refunded > 0) await client.query(`UPDATE planets SET ${resource}=${resource}+$2 WHERE id=$1`, [planet.id, plan.refunded]);
        if (plan.retryRequired) {
          // Keep the unrefunded amount in escrow and retry after storage space can free up.
          await client.query(
            `UPDATE npc_market_offers SET active=TRUE,stock_remaining=0,escrow_remaining=$2,
             expires_at=now()+interval '1 hour',restock_at=now()+interval '1 hour' WHERE id=$1`,
            [offer.id, plan.remaining]
          );
        } else {
          await client.query(`UPDATE npc_market_offers SET active=FALSE,stock_remaining=0,escrow_remaining=0 WHERE id=$1`, [offer.id]);
        }
        await writeNpcEvent(client, offer.npc_empire_id, 'market_offer_expired', 'An NPC market lot expired',
          plan.retryRequired
            ? `An expired ${resource} lot is waiting in escrow until storage capacity becomes available.`
            : `An expired ${resource} lot was returned to the NPC civilization's reserves.`,
          { offerId: offer.id, refunded: plan.refunded, escrowRemaining: plan.remaining, retryRequired: plan.retryRequired });
      } else {
        await client.query(`UPDATE npc_market_offers SET active=FALSE,stock_remaining=0 WHERE id=$1`, [offer.id]);
      }
    } else {
      await client.query(`UPDATE npc_market_offers SET active=FALSE,stock_remaining=0 WHERE id=$1`, [offer.id]);
    }
  }
}

async function replenishNpcMarket(client, limit = 20) {
  const due = await client.query(
    `SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id
      WHERE o.active=TRUE AND np.enabled=TRUE AND np.is_starter_npc=TRUE
        AND o.stock_remaining=0 AND o.restock_at<=now() AND o.expires_at>now()
      ORDER BY restock_at LIMIT $1 FOR UPDATE SKIP LOCKED`,
    [limit]
  );
  for (const offer of due.rows) {
    const planetResult = await client.query(`SELECT * FROM planets WHERE id=$1 FOR UPDATE`, [offer.planet_id]);
    if (!planetResult.rowCount) continue;
    const settled = await settlePlanetEconomy(client, planetResult.rows[0]);
    const planet = settled.planet;
    const resource = offer.give_resource;
    const available = Number(planet[resource] || 0);
    const lots = Math.min(Number(offer.stock_initial), Math.floor(available / Number(offer.give_amount)));
    if (lots < 1) {
      await client.query(`UPDATE npc_market_offers SET restock_at=now()+interval '1 hour' WHERE id=$1`, [offer.id]);
      continue;
    }
    const reserve = lots * Number(offer.give_amount);
    await client.query(`UPDATE planets SET ${resource}=${resource}-$2 WHERE id=$1`, [planet.id, reserve]);
    await client.query(
      // Add to any escrow still waiting for a refund; overwriting it would destroy that reserve.
      `UPDATE npc_market_offers SET stock_remaining=$2,escrow_remaining=escrow_remaining+$3,
       restock_at=now()+interval '6 hours',expires_at=now()+interval '90 days' WHERE id=$1`,
      [offer.id, lots, reserve]
    );
    await writeNpcEvent(client, offer.npc_empire_id, 'market_stock_replenished', 'An NPC exchange replenished its market stock', `A published ${resource} lot has been replenished from the NPC civilization's available reserves.`, { offerId: offer.id, lots, resource });
  }
}

/** Maintain the small fixed NPC exchange board. Starter NPCs do not run autonomous empire planners. */
export async function processNpcMarketMaintenance(client) {
  // Keep the simple, visible Helion lots healthy; no NPC strategic decisions are executed.
  await expireNpcMarketOffers(client);
  await replenishNpcMarket(client);
  return 0;
}

export async function interactWithNpc(userId, npcEmpireId, input, idempotencyKey) {
  const interactionType = String(input?.interactionType || '');
  const allowed = new Set(['greeting', 'trade_inquiry', 'research_inquiry', 'non_aggression']);
  if (!allowed.has(interactionType)) {
    throw new HttpError(400, 'INVALID_NPC_INTERACTION', 'Unknown NPC interaction type.');
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
    throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required.');
  }
  return withTransaction(async (client) => {
    const player = await client.query(`SELECT id FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE`, [userId]);
    if (!player.rowCount) {
      throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    }
    const playerEmpireId = player.rows[0].id;
    const prior = await client.query(`SELECT * FROM npc_interactions WHERE player_empire_id=$1 AND idempotency_key=$2`, [playerEmpireId, idempotencyKey]);
    if (prior.rowCount) {
      const interaction = prior.rows[0];
      if (String(interaction.npc_empire_id) !== String(npcEmpireId) || interaction.interaction_type !== interactionType) {
        throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for a different NPC contact.');
      }
      return { replayed: true, interaction, speakerType: 'NPC', isNpc: true, behaviorMode: 'scripted', ownerLabel: NPC_PRESENTATION_LABEL };
    }
    const npc = await client.query(
      `SELECT e.id,e.name,np.handle,np.archetype,np.tagline
         FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
        WHERE e.id=$1 AND e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE FOR UPDATE OF np`,
      [npcEmpireId]
    );
    if (!npc.rowCount) {
      throw new HttpError(404, 'NPC_NOT_FOUND', 'NPC civilization not found.');
    }
    const recent = await client.query(
      `SELECT id FROM npc_interactions WHERE player_empire_id=$1 AND npc_empire_id=$2 AND created_at>now()-interval '20 seconds' LIMIT 1`,
      [playerEmpireId, npcEmpireId]
    );
    if (recent.rowCount) {
      throw new HttpError(429, 'NPC_CONTACT_COOLDOWN', 'Please wait before contacting this NPC again.');
    }
    const { scoreNpcInteraction, npcReply } = await import('./npc-policy.js');
    const recentType = await client.query(
      `SELECT id FROM npc_interactions WHERE player_empire_id=$1 AND npc_empire_id=$2
        AND interaction_type=$3 AND created_at>now()-interval '24 hours' LIMIT 1`,
      [playerEmpireId, npcEmpireId, interactionType]
    );
    const delta = recentType.rowCount ? 0 : scoreNpcInteraction(npc.rows[0].archetype, interactionType);
    // Plan item D2: every relation change goes through one place, so a new tier pays and notifies once.
    const relation = await adjustNpcRelation(client, { playerEmpireId, npcEmpireId, delta, npcName: npc.rows[0].name });
    const after = relation.score;
    const status = relation.status;
    const responseText = npcReply(npc.rows[0].archetype, interactionType, npc.rows[0].name);
    const interaction = await client.query(
      `INSERT INTO npc_interactions(player_empire_id,npc_empire_id,interaction_type,response_text,disposition_delta,idempotency_key)
       VALUES($1,$2,$3,$4,$5,$6) RETURNING *`,
      [playerEmpireId, npcEmpireId, interactionType, responseText, delta, idempotencyKey]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'npc.interaction','empire',$2,$3::jsonb)`,
      [userId, npcEmpireId, JSON.stringify({ interactionType, relationScore: after, relationStatus: status })]
    );
    return {
      replayed: false,
      speakerType: 'NPC',
      isNpc: true,
      behaviorMode: 'scripted',
      ownerLabel: NPC_PRESENTATION_LABEL,
      npc: { id: npc.rows[0].id, name: npc.rows[0].name, handle: npc.rows[0].handle, archetype: npc.rows[0].archetype },
      relation: { score: after, status, delta, tier: relation.tier, tiersReached: relation.tiersReached },
      interaction: interaction.rows[0]
    };
  });
}

/**
 * Accepts lots of an NPC market offer. The trade is paid from and delivered to planetId, a planet of the player's
 * own (the planet the client has selected); without one it uses the homeworld.
 */
export async function acceptNpcMarketOffer(userId, offerId, quantity, idempotencyKey, { planetId = null } = {}) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 5) {
    throw new HttpError(400, 'INVALID_QUANTITY', 'Quantity must be 1–5 lots.');
  }
  if (planetId != null && (typeof planetId !== 'string' || !UUID_PATTERN.test(planetId))) {
    throw new HttpError(400, 'INVALID_PLANET', 'A valid planetId is required.');
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 120) {
    throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header is required.');
  }
  const columns = new Set(['metal', 'nanite', 'plasma', 'data']);
  const capacities = { metal: 'metal_capacity', nanite: 'nanite_capacity', plasma: 'plasma_capacity', data: 'data_capacity' };
  return withTransaction(async (client) => {
    const player = await client.query(`SELECT id,home_planet_id FROM empires WHERE user_id=$1 AND owner_type='player' FOR NO KEY UPDATE`, [userId]);
    if (!player.rowCount || !player.rows[0].home_planet_id) {
      throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
    }
    const playerEmpireId = player.rows[0].id;
    const replay = await client.query(`SELECT * FROM npc_trade_receipts WHERE player_empire_id=$1 AND idempotency_key=$2`, [playerEmpireId, idempotencyKey]);
    if (replay.rowCount) {
      // A replay must be the same request; a reused key for another offer or quantity is a client bug, not a repeat.
      const receipt = replay.rows[0];
      if (String(receipt.npc_offer_id) !== String(offerId) || Number(receipt.quantity) !== quantity) {
        throw new HttpError(409, 'IDEMPOTENCY_CONFLICT', 'Idempotency key was already used for a different market trade.');
      }
      return { replayed: true, receipt };
    }
    const offerResult = await client.query(`SELECT o.* FROM npc_market_offers o JOIN npc_profiles np ON np.empire_id=o.npc_empire_id
       WHERE o.id=$1 AND o.active=TRUE AND o.expires_at>now() AND np.enabled=TRUE AND np.is_starter_npc=TRUE FOR UPDATE OF o`, [offerId]);
    if (!offerResult.rowCount) {
      throw new HttpError(404, 'OFFER_NOT_FOUND', 'Market offer not found.');
    }
    const offer = offerResult.rows[0];
    if (!columns.has(offer.give_resource) || !columns.has(offer.want_resource)) throw new HttpError(500, 'MARKET_CONFIG_INVALID', 'Market offer has an invalid resource configuration.');
    if (Number(offer.stock_remaining) < quantity) {
      throw new HttpError(409, 'OFFER_STOCK_LOW', 'Not enough stock remains in this offer.');
    }
    const sellerResult = await client.query(`SELECT * FROM planets WHERE id=$1 FOR UPDATE`, [offer.planet_id]);
    const buyerResult = await client.query(`SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE`, [planetId || player.rows[0].home_planet_id, playerEmpireId]);
    if (planetId && !buyerResult.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets.');
    if (!sellerResult.rowCount || !buyerResult.rowCount) throw new HttpError(409, 'TRADE_PLANET_MISSING', 'A trade planet is no longer available.');
    const settledSeller = await settlePlanetEconomy(client, sellerResult.rows[0]);
    const settledBuyer = await settlePlanetEconomy(client, buyerResult.rows[0]);
    const seller = settledSeller.planet;
    const buyer = settledBuyer.planet;
    const receiveAmount = Number(offer.give_amount) * quantity;
    // Plan item D2: the seller's reputation tier lowers the price; it is rounded up per lot, so the board's price is the
    // price paid and a lot never turns free.
    // Plan item D3: an equipped Helion Ledger takes a little more off, on top of the tier discount.
    const standing = await npcTier(client, playerEmpireId, offer.npc_empire_id);
    // Plan item Y2: a Tariff Concord with the seller takes 5% more off.
    const sellerProfile = await client.query('SELECT handle FROM npc_profiles WHERE empire_id=$1', [offer.npc_empire_id]);
    const treatyDiscount = treatyMarketDiscount(await activeTreaties(client, playerEmpireId), sellerProfile.rows[0]?.handle);
    const discount = standing.marketDiscount + (await equippedArtifactBonuses(client, playerEmpireId)).market_price + treatyDiscount;
    const listPrice = Number(offer.want_amount) * quantity;
    const payAmount = discountedAmount(offer.want_amount, discount) * quantity;
    const giveKey = offer.give_resource;
    const payKey = offer.want_resource;
    if (Number(buyer[payKey]) < payAmount) {
      throw new HttpError(409, 'INSUFFICIENT_RESOURCES', `Not enough ${payKey} for this trade.`);
    }
    if (Number(offer.escrow_remaining) < receiveAmount) {
      throw new HttpError(409, 'NPC_ESCROW_LOW', 'This NPC offer no longer has enough reserved stock.');
    }
    const buyerReceiveCapacity = Number(buyer[capacities[giveKey]]) - Number(buyer[giveKey]);
    if (buyerReceiveCapacity < receiveAmount) {
      throw new HttpError(409, 'STORAGE_CAPACITY_LOW', 'Storage capacity is insufficient for this trade.');
    }
    // NPC sale inventory lives in escrow; the NPC planet only receives the player's payment resource.
    // The NPC keeps what fits in its storage and consumes the rest, so a full NPC store never closes the market.
    const npcCredited = npcPaymentCredit(seller[payKey], seller[capacities[payKey]], payAmount);
    if (npcCredited > 0) {
      await client.query(
        `UPDATE planets SET ${payKey}=${payKey}+$2 WHERE id=$1`,
        [seller.id, npcCredited]
      );
    }
    await client.query(
      `UPDATE planets SET ${payKey}=${payKey}-$2,${giveKey}=${giveKey}+$3 WHERE id=$1`,
      [buyer.id, payAmount, receiveAmount]
    );
    await client.query(`UPDATE npc_market_offers SET stock_remaining=stock_remaining-$2,escrow_remaining=escrow_remaining-$3,restock_at=CASE WHEN stock_remaining-$2=0 THEN now()+interval '6 hours' ELSE restock_at END WHERE id=$1`, [offer.id, quantity, receiveAmount]);
    const receipt = await client.query(
      `INSERT INTO npc_trade_receipts(player_empire_id,npc_offer_id,quantity,gave_resource,gave_amount,received_resource,received_amount,idempotency_key)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [playerEmpireId, offer.id, quantity, payKey, payAmount, giveKey, receiveAmount, idempotencyKey]
    );
    await client.query(
      `INSERT INTO audit_events(user_id,event_type,entity_type,entity_id,metadata)
       VALUES($1,'market.npc_trade','market_offer',$2,$3::jsonb)`,
      [userId, offer.id, JSON.stringify({ quantity, planetId: buyer.id, gaveResource: payKey, gaveAmount: payAmount, listPrice, reputationTier: standing.tier, discount, receivedResource: giveKey, receivedAmount: receiveAmount })]
    );
    return { replayed: false, receipt: receipt.rows[0], planetId: buyer.id, balance: { [payKey]: Number(buyer[payKey]) - payAmount, [giveKey]: Number(buyer[giveKey]) + receiveAmount } };
  });
}
