/**
 * Plan item D1 in the database: starting a discovery chain, sending a leg, bringing it back and answering a step.
 * Lock order is always the chain row, then the planet, then ship inventory. The seed stays in the row.
 */
import { randomInt } from 'node:crypto';
import { withTransaction } from './db.js';
import { HttpError } from './errors.js';
import { applyResourceGrant } from './economy.js';
import { settlePlanetEconomy } from './game.js';
import { awardEmpireXp } from './empire-progress.js';
import { empireXpForHours } from './empire-level.js';
import { adjustNpcRelation } from './npc-reputation-db.js';
import { CHAIN_FINALE_REPUTATION, CHAIN_STEP_REPUTATION } from './npc-reputation.js';
import { uuidField } from './validation.js';
import {
  ACTIVE_CHAIN_LIMIT, CHAIN_BY_KEY, CHAIN_SHIPS, CHAIN_TIERS, DISCOVERY_CHAINS, FINALE_QUEST_HOURS, STEP_QUEST_HOURS,
  chainEvent, chainUnlocked, publicChain, stepMaxReward, stepOutcome
} from './discovery-chains.js';
import { scienceChainOpen } from './science-effects.js';
import { SCIENCE_CHAIN_REQUIREMENT } from './science-engine.js';

async function playerEmpire(client, userId) {
  const empire = await client.query("SELECT id,empire_level FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  if (!empire.rowCount) throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  return empire.rows[0];
}

function chainDefinition(key) {
  const definition = CHAIN_BY_KEY[String(key || '')];
  if (!definition) throw new HttpError(404, 'CHAIN_NOT_FOUND', 'Unknown discovery chain.');
  return definition;
}

/**
 * Brings a returned leg home: the ship goes back to its planet (or the empire's oldest planet if that one is
 * gone) and the step's event, drawn from the seed, opens the choice. Does nothing to a leg still out.
 */
export async function returnChainLeg(client, row, now = new Date()) {
  if (row.status !== 'active' || row.phase !== 'traveling' || new Date(row.leg_completes_at) > now) return row;
  const definition = CHAIN_BY_KEY[row.chain_key];
  if (!definition) return row;
  let planetId = row.planet_id;
  if (!planetId) {
    const home = await client.query('SELECT id FROM planets WHERE empire_id=$1 ORDER BY created_at LIMIT 1', [row.empire_id]);
    planetId = home.rows[0]?.id || null;
  }
  if (planetId && row.ship_key) {
    await client.query(
      `INSERT INTO ship_inventory(empire_id,planet_id,ship_key,quantity) VALUES($1,$2,$3,1)
       ON CONFLICT(empire_id,planet_id,ship_key) DO UPDATE SET quantity=ship_inventory.quantity+1,updated_at=now()`,
      [row.empire_id, planetId, row.ship_key]
    );
  }
  const event = chainEvent(definition, Number(row.step), row.seed);
  const updated = await client.query(
    `UPDATE empire_discovery_chains SET phase='deciding',event=$2::jsonb,updated_at=now() WHERE id=$1 RETURNING *`,
    [row.id, JSON.stringify({ key: event.key, text: event.text })]
  );
  return updated.rows[0];
}

/** Worker stage: legs that are due come home. */
export async function processDueChainLegs(client, guard) {
  const due = await client.query(
    `SELECT * FROM empire_discovery_chains WHERE status='active' AND phase='traveling' AND leg_completes_at<=now()
      ORDER BY leg_completes_at LIMIT 100 FOR UPDATE SKIP LOCKED`
  );
  for (const row of due.rows) await guard.run(client, `chain_leg ${row.id}`, () => returnChainLeg(client, row));
}

async function lockedChain(client, empireId, key) {
  const result = await client.query('SELECT * FROM empire_discovery_chains WHERE empire_id=$1 AND chain_key=$2 FOR UPDATE', [empireId, key]);
  return result.rows[0] || null;
}

/** Every chain as the player sees it, with legs that are due brought home first. */
export async function chainsState(client, empire, now = new Date()) {
  const rows = await client.query(
    'SELECT * FROM empire_discovery_chains WHERE empire_id=$1 ORDER BY started_at FOR UPDATE', [empire.id]
  );
  const byKey = {};
  for (const row of rows.rows) byKey[row.chain_key] = await returnChainLeg(client, row, now);
  const scienceOpen = await scienceChainOpen(client, empire.id);
  const chains = DISCOVERY_CHAINS.map((definition) => publicChain(definition, byKey[definition.key], {
    empireLevel: empire.empire_level, now, scienceChainOpen: scienceOpen
  }));
  return { chains, active: chains.filter((item) => item.status === 'active').length, activeLimit: ACTIVE_CHAIN_LIMIT };
}

export async function listChains(userId) {
  return withTransaction(async (client) => chainsState(client, await playerEmpire(client, userId)));
}

/** Opens a chain. The seed is drawn here, once, and decides every event and bold answer that follows. */
export async function startChain(userId, key) {
  const definition = chainDefinition(key);
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    if (!chainUnlocked(definition, empire.empire_level, { scienceChainOpen: await scienceChainOpen(client, empire.id) })) {
      const reason = definition.requires === 'science'
        ? `${SCIENCE_CHAIN_REQUIREMENT.technology} research level ${SCIENCE_CHAIN_REQUIREMENT.level}`
        : `Empire level ${CHAIN_TIERS[definition.tier].level}`;
      throw new HttpError(409, 'CHAIN_LOCKED', `This chain opens with ${reason}.`);
    }
    // Serialize starts for one empire so two at once cannot pass the limit.
    await client.query('SELECT id FROM empires WHERE id=$1 FOR UPDATE', [empire.id]);
    const active = await client.query("SELECT count(*)::int AS count FROM empire_discovery_chains WHERE empire_id=$1 AND status='active'", [empire.id]);
    if (active.rows[0].count >= ACTIVE_CHAIN_LIMIT) {
      throw new HttpError(409, 'CHAIN_LIMIT', `You can follow ${ACTIVE_CHAIN_LIMIT} chains at once. Finish one first.`);
    }
    const inserted = await client.query(
      `INSERT INTO empire_discovery_chains(empire_id,chain_key,phase,seed) VALUES($1,$2,'ready',$3)
       ON CONFLICT (empire_id,chain_key) DO NOTHING RETURNING id`,
      [empire.id, definition.key, randomInt(1, 2_000_000_000)]
    );
    if (!inserted.rowCount) throw new HttpError(409, 'CHAIN_ALREADY_STARTED', 'You have already started this chain.');
    return chainsState(client, empire);
  });
}

/** Sends one scout ship out on the current step's leg. It burns the tier's plasma. */
export async function dispatchChainLeg(userId, key, planetIdInput, shipKeyInput = 'spark') {
  const definition = chainDefinition(key);
  const planetId = uuidField(planetIdInput, 'planetId');
  const shipKey = String(shipKeyInput || 'spark');
  if (!CHAIN_SHIPS.includes(shipKey)) throw new HttpError(400, 'INVALID_CHAIN_SHIP', 'Only a Spark or a Wayfarer can fly a chain leg.');
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    const row = await lockedChain(client, empire.id, definition.key);
    if (!row || row.status !== 'active') throw new HttpError(404, 'CHAIN_NOT_ACTIVE', 'Start this chain first.');
    if (row.phase !== 'ready') throw new HttpError(409, 'CHAIN_STEP_BUSY', 'This step already has a scout out or waits for your answer.');
    const planet = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empire.id]);
    if (!planet.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Planet not found.');
    const settled = (await settlePlanetEconomy(client, planet.rows[0])).planet;
    const fuel = CHAIN_TIERS[definition.tier].fuel;
    if (Number(settled.plasma) < fuel) throw new HttpError(409, 'INSUFFICIENT_FUEL', 'Not enough plasma for this leg.', { fuel });
    const ships = await client.query(
      'UPDATE ship_inventory SET quantity=quantity-1,updated_at=now() WHERE empire_id=$1 AND planet_id=$2 AND ship_key=$3 AND quantity>=1 RETURNING quantity',
      [empire.id, planetId, shipKey]
    );
    if (!ships.rowCount) throw new HttpError(409, 'INSUFFICIENT_SHIPS', 'No scout ship of that kind is docked on this planet.');
    await client.query('UPDATE planets SET plasma=plasma-$2 WHERE id=$1', [planetId, fuel]);
    const seconds = definition.steps[Number(row.step)].seconds;
    await client.query(
      `UPDATE empire_discovery_chains SET phase='traveling',planet_id=$2,ship_key=$3,leg_started_at=now(),
         leg_completes_at=now()+($4 * interval '1 second'),updated_at=now() WHERE id=$1`,
      [row.id, planetId, shipKey, seconds]
    );
    return { fuel, seconds, ...(await chainsState(client, empire)) };
  });
}

/**
 * Answers the current step. The reward goes into the chosen planet and must fit its storage. The step earns
 * quest points; the last step closes the chain, names its artifact and earns more.
 */
export async function chooseChainStep(userId, key, choiceInput, planetIdInput) {
  const definition = chainDefinition(key);
  const choice = String(choiceInput || '');
  if (!['careful', 'bold'].includes(choice)) throw new HttpError(400, 'INVALID_CHAIN_CHOICE', 'Choose careful or bold.');
  const planetId = uuidField(planetIdInput, 'planetId');
  return withTransaction(async (client) => {
    const empire = await playerEmpire(client, userId);
    let row = await lockedChain(client, empire.id, definition.key);
    if (!row || row.status !== 'active') throw new HttpError(404, 'CHAIN_NOT_ACTIVE', 'This chain is not active.');
    row = await returnChainLeg(client, row);
    if (row.phase !== 'deciding') throw new HttpError(409, 'CHAIN_NOT_DECIDING', 'This step has nothing to answer yet.');
    const stepIndex = Number(row.step);
    const planet = await client.query('SELECT * FROM planets WHERE id=$1 AND empire_id=$2 FOR UPDATE', [planetId, empire.id]);
    if (!planet.rowCount) throw new HttpError(404, 'PLANET_NOT_FOUND', 'Choose one of your planets for the reward.');
    const settled = (await settlePlanetEconomy(client, planet.rows[0])).planet;
    // Check storage against the most this answer can pay before drawing it, and say nothing of the amounts: a refusal
    // that depended on the draw would let a player preview a bold answer and then pick careful (finding Y4).
    const mostPossible = applyResourceGrant(settled, stepMaxReward(definition, stepIndex, row.seed, choice));
    if (Object.values(mostPossible.overflow).some((value) => value > 0)) {
      throw new HttpError(409, 'STORAGE_CAPACITY', 'The most this answer can pay does not fit in this planet storage. Upgrade the Storage Sphere or choose another planet.');
    }
    const outcome = stepOutcome(definition, stepIndex, row.seed, choice);
    const applied = applyResourceGrant(settled, outcome.reward);
    await client.query(
      'UPDATE planets SET metal=$2,nanite=$3,plasma=$4,data=$5 WHERE id=$1',
      [planetId, applied.resources.metal, applied.resources.nanite, applied.resources.plasma, applied.resources.data]
    );
    const entry = {
      step: stepIndex, title: definition.steps[stepIndex].title, eventText: row.event?.text || null,
      choice, success: outcome.success, text: outcome.text, reward: outcome.reward, planetId
    };
    if (outcome.finale) {
      await client.query(
        `UPDATE empire_discovery_chains SET status='done',phase=NULL,event=NULL,history=history || $2::jsonb,artifact_key=$3,
           completed_at=now(),updated_at=now() WHERE id=$1`,
        [row.id, JSON.stringify([entry]), outcome.artifact.key]
      );
    } else {
      await client.query(
        `UPDATE empire_discovery_chains SET step=step+1,phase='ready',event=NULL,history=history || $2::jsonb,updated_at=now() WHERE id=$1`,
        [row.id, JSON.stringify([entry])]
      );
    }
    await awardEmpireXp(client, {
      empireId: empire.id, path: 'quest', sourceType: 'chain_step', sourceId: `${row.id}:${stepIndex}`,
      points: empireXpForHours('quest', STEP_QUEST_HOURS)
    });
    if (outcome.finale) {
      await awardEmpireXp(client, {
        empireId: empire.id, path: 'quest', sourceType: 'chain', sourceId: row.id,
        points: empireXpForHours('quest', FINALE_QUEST_HOURS)
      });
    }
    // Plan item D2: a chain belongs to one NPC, and each step it sees through raises the player's standing there.
    const npc = await client.query(
      `SELECT e.id,e.name FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
        WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.handle=$1`, [definition.npc]
    );
    let reputation = null;
    if (npc.rowCount) {
      const delta = CHAIN_STEP_REPUTATION + (outcome.finale ? CHAIN_FINALE_REPUTATION : 0);
      const moved = await adjustNpcRelation(client, { playerEmpireId: empire.id, npcEmpireId: npc.rows[0].id, delta, npcName: npc.rows[0].name });
      reputation = { delta, score: moved.score, tier: moved.tier, tiersReached: moved.tiersReached };
    }
    const refreshed = await client.query('SELECT empire_level FROM empires WHERE id=$1', [empire.id]);
    return {
      result: { choice, success: outcome.success, text: outcome.text, reward: outcome.reward, finale: outcome.finale, artifact: outcome.artifact, reputation },
      ...(await chainsState(client, { id: empire.id, empire_level: refreshed.rows[0].empire_level }))
    };
  });
}
