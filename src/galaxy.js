import { pool, withTransaction } from './db.js';
import { discountedAmount, tierForScore } from './npc-reputation.js';
import { equippedArtifactBonusesForUser } from './artifacts-db.js';
import { activeTreaties, treatyMarketDiscount } from './treaties.js';
import { NPC_PRESENTATION_LABEL } from './npc-roster.js';
import { HttpError } from './errors.js';
import { astrophysicsSlotRange, generatePlanetProfile } from './planet-fields.js';
import { colonyPlanetType } from './colony-rules.js';

export async function getNearbyGalaxy(userId, radius = 12) {
  const safeRadius = Math.max(2, Math.min(20, Number(radius) || 12));
  const home = await pool.query(
    `SELECT e.id AS empire_id,e.name AS empire_name,p.id AS planet_id,p.system_x,p.system_y,p.planet_slot,
            COALESCE((SELECT level FROM technologies WHERE empire_id=e.id AND technology_key='astrophysics'),0) AS astrophysics_level
       FROM empires e JOIN planets p ON p.id=e.home_planet_id
      WHERE e.user_id=$1 AND e.owner_type='player'`,
    [userId]
  );
  if (!home.rowCount) {
    throw new HttpError(409, 'EMPIRE_REQUIRED', 'Create your empire first.');
  }
  const center = home.rows[0];
  const result = await pool.query(
    `SELECT gs.system_x,gs.system_y,gs.name AS system_name,gs.sector_name,gs.star_class,gs.danger_level,
            p.id AS planet_id,p.name AS planet_name,p.planet_type,p.planet_slot,p.diameter_km,p.temperature_c,
            p.gravity_milli_g,p.atmosphere_type,p.toxicity_index,p.usable_area_pct,
            p.metal_affinity_bp,p.nanite_affinity_bp,p.plasma_affinity_bp,p.data_affinity_bp,
            m.id AS moon_id,m.name AS moon_name,m.diameter_km AS moon_diameter_km,
            e.id AS empire_id,e.name AS empire_name,e.owner_type,
            np.handle AS npc_handle,np.archetype AS npc_archetype,np.tagline AS npc_tagline,
            COALESCE(er.relation_score,0) AS relation_score,COALESCE(er.relation_status,'unknown') AS relation_status
       FROM galaxy_systems gs
       LEFT JOIN planets p ON p.system_x=gs.system_x AND p.system_y=gs.system_y
         AND EXISTS (
           SELECT 1 FROM empires visible_owner
           LEFT JOIN npc_profiles visible_npc ON visible_npc.empire_id=visible_owner.id
           WHERE visible_owner.id=p.empire_id AND visible_owner.public_visibility=TRUE
             AND (visible_owner.owner_type='player'
               OR (visible_owner.owner_type='npc' AND visible_npc.enabled=TRUE AND visible_npc.is_starter_npc=TRUE))
         )
       LEFT JOIN moons m ON m.planet_id=p.id
       LEFT JOIN empires e ON e.id=p.empire_id AND e.public_visibility=TRUE
       LEFT JOIN npc_profiles np ON np.empire_id=e.id AND e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE
       LEFT JOIN empire_relations er ON er.source_empire_id=$1 AND er.target_empire_id=e.id
      WHERE gs.system_x BETWEEN $2 AND $3 AND gs.system_y BETWEEN $4 AND $5
      ORDER BY abs(gs.system_x-$6)+abs(gs.system_y-$7),gs.system_x,gs.system_y,p.planet_slot
      LIMIT 15000`,
    [center.empire_id, Number(center.system_x) - safeRadius, Number(center.system_x) + safeRadius,
      Number(center.system_y) - safeRadius, Number(center.system_y) + safeRadius,
      center.system_x, center.system_y]
  );
  const systems = new Map();
  for (const row of result.rows) {
    const key = `${row.system_x}:${row.system_y}`;
    if (!systems.has(key)) {
      systems.set(key, {
        x: row.system_x, y: row.system_y, name: row.system_name,
        sector: row.sector_name, starClass: row.star_class, dangerLevel: row.danger_level, planets: []
      });
    }
    if (row.planet_id) {
      systems.get(key).planets.push({
        id: row.planet_id, name: row.planet_name, type: row.planet_type, slot: row.planet_slot,
        diameterKm: Number(row.diameter_km), temperatureC: Number(row.temperature_c),
        environment: { gravityMilliG: Number(row.gravity_milli_g), atmosphereType: row.atmosphere_type,
          toxicityIndex: Number(row.toxicity_index), usableAreaPercent: Number(row.usable_area_pct),
          resourceAffinityBp: { metal: Number(row.metal_affinity_bp), nanite: Number(row.nanite_affinity_bp),
            plasma: Number(row.plasma_affinity_bp), data: Number(row.data_affinity_bp) } },
        moon: row.moon_id ? { id: row.moon_id, name: row.moon_name, diameterKm: Number(row.moon_diameter_km) } : null,
        empire: row.empire_id ? {
          id: row.empire_id, name: row.empire_name, ownerType: row.owner_type,
          isNpc: row.owner_type === 'npc', npcHandle: row.npc_handle,
          archetype: row.npc_archetype, tagline: row.npc_tagline,
          relationScore: Number(row.relation_score), relationStatus: row.relation_status
        } : null
      });
    }
  }
  // Do not expose private planets, but do not misreport their slots as free either.
  const astrophysicsLevel = Number(center.astrophysics_level || 0);
  const slotRange = astrophysicsSlotRange(astrophysicsLevel);
  let colonyCandidates = [];
  if (slotRange.min !== null) {
    const available = await pool.query(
      `SELECT gs.system_x,gs.system_y,gs.name AS system_name,gs.sector_name,gs.star_class,gs.danger_level,
              slots.planet_slot,(abs(gs.system_x-$5)+abs(gs.system_y-$6))::int AS distance
         FROM galaxy_systems gs
         CROSS JOIN generate_series($7::int,$8::int) AS slots(planet_slot)
        WHERE gs.system_x BETWEEN $1 AND $2 AND gs.system_y BETWEEN $3 AND $4
          AND NOT EXISTS (SELECT 1 FROM planets p
            WHERE p.system_x=gs.system_x AND p.system_y=gs.system_y AND p.planet_slot=slots.planet_slot)
          AND NOT EXISTS (SELECT 1 FROM colony_missions cm
            WHERE cm.system_x=gs.system_x AND cm.system_y=gs.system_y
              AND cm.planet_slot=slots.planet_slot AND cm.status='outbound')
        ORDER BY distance,gs.system_x,gs.system_y,slots.planet_slot
        LIMIT 180`,
      [Number(center.system_x)-safeRadius,Number(center.system_x)+safeRadius,
       Number(center.system_y)-safeRadius,Number(center.system_y)+safeRadius,
       center.system_x,center.system_y,slotRange.min,slotRange.max]
    );
    colonyCandidates = available.rows.map(row => {
      const systemX=Number(row.system_x),systemY=Number(row.system_y),slot=Number(row.planet_slot);
      const planetType=colonyPlanetType(systemX,systemY,slot);
      const profile=generatePlanetProfile(systemX,systemY,slot,{planetType});
      return {
        systemX,systemY,systemName:row.system_name,sector:row.sector_name,starClass:row.star_class,
        dangerLevel:Number(row.danger_level),slot,distance:Number(row.distance),planetType,
        diameterKm:profile.diameterKm,fields:profile.baseFields,temperatureC:profile.temperature,
        slotBonuses:profile.slotBonuses,plasmaTemperatureMultiplier:profile.plasmaTemperatureMultiplier,
        environment:profile.environment
      };
    }).sort((a,b)=>a.distance-b.distance||b.fields-a.fields||a.systemX-b.systemX||a.systemY-b.systemY||a.slot-b.slot).slice(0,16);
  }
  return {
    center: { x: Number(center.system_x), y: Number(center.system_y), empireName: center.empire_name },
    radius: safeRadius,
    systems: [...systems.values()],
    colonyAccess: { astrophysicsLevel, minSlot: slotRange.min, maxSlot: slotRange.max },
    colonyCandidates,
    counts: {
      systems: systems.size,
      occupiedPlanets: [...systems.values()].reduce((sum, system) => sum + system.planets.length, 0),
      npcEmpires: [...systems.values()].reduce((sum, system) => sum + system.planets.filter((planet) => planet.empire?.isNpc).length, 0),
      playerEmpires: [...systems.values()].reduce((sum, system) => sum + system.planets.filter((planet) => planet.empire?.ownerType === 'player').length, 0)
    }
  };
}

export async function getNpcDirectory(userId) {
  const result = await pool.query(
    `SELECT e.id,e.name,np.handle,np.archetype,np.tagline,p.system_x,p.system_y,p.name AS planet_name,
            COALESCE(er.relation_score,0) AS relation_score,COALESCE(er.relation_status,'unknown') AS relation_status,
            -- Plan item D17: recent activity only (the last 7 days), read from the (empire_id, created_at) index.
            (SELECT count(*)::int FROM npc_activity_events ev WHERE ev.empire_id=e.id AND ev.created_at>now()-interval '7 days') AS public_activity_count
       FROM empires e JOIN npc_profiles np ON np.empire_id=e.id
       LEFT JOIN planets p ON p.id=e.home_planet_id
       LEFT JOIN empire_relations er ON er.source_empire_id=(SELECT id FROM empires WHERE user_id=$1) AND er.target_empire_id=e.id
      WHERE e.owner_type='npc' AND e.public_visibility=TRUE AND np.enabled=TRUE
      ORDER BY e.name`,
    [userId]
  );
  return result.rows.map((row) => ({
    ...row,
    isNpc: true,
    ownerLabel: NPC_PRESENTATION_LABEL,
    relationScore: Number(row.relation_score),
    activityCount: Number(row.public_activity_count)
  }));
}

export async function getGalaxyFeed(userId, limit = 25) {
  const safeLimit = Math.max(5, Math.min(50, Number(limit) || 25));
  const home = await pool.query(
    `SELECT p.system_x,p.system_y FROM empires e JOIN planets p ON p.id=e.home_planet_id WHERE e.user_id=$1`,
    [userId]
  );
  if (!home.rowCount) return [];
  const x = Number(home.rows[0].system_x);
  const y = Number(home.rows[0].system_y);
  const result = await pool.query(
    `SELECT ev.id,ev.event_type,ev.headline,ev.narrative,ev.metadata,ev.created_at,
            e.id AS empire_id,e.name AS empire_name,np.handle,np.archetype,p.system_x,p.system_y
       FROM npc_activity_events ev JOIN empires e ON e.id=ev.empire_id
       JOIN npc_profiles np ON np.empire_id=e.id LEFT JOIN planets p ON p.id=e.home_planet_id
      WHERE e.owner_type='npc' AND np.enabled=TRUE AND np.is_starter_npc=TRUE AND p.system_x BETWEEN $1::int-20 AND $1::int+20 AND p.system_y BETWEEN $2::int-20 AND $2::int+20
      ORDER BY ev.created_at DESC LIMIT $3`,
    [x, y, safeLimit]
  );
  return result.rows.map((row) => ({ ...row, isNpc: true, speakerType: 'NPC', behaviorMode: 'scripted', ownerLabel: NPC_PRESENTATION_LABEL }));
}

export async function getNpcMarketOffers(userId) {
  const result = await pool.query(
    `SELECT o.id,o.give_resource,o.want_resource,o.give_amount,o.want_amount,o.stock_remaining,
            o.stock_initial,o.expires_at,e.name AS npc_name,np.handle,np.archetype,p.system_x,p.system_y,
            COALESCE(er.relation_score,0) AS relation_score
       FROM npc_market_offers o JOIN empires e ON e.id=o.npc_empire_id
       JOIN npc_profiles np ON np.empire_id=e.id JOIN planets p ON p.id=o.planet_id
       LEFT JOIN empire_relations er ON er.target_empire_id=e.id
            AND er.source_empire_id=(SELECT id FROM empires WHERE user_id=$1 AND owner_type='player')
      WHERE o.active=TRUE AND o.stock_remaining>0 AND o.expires_at>now() AND np.enabled=TRUE AND np.is_starter_npc=TRUE
      ORDER BY CASE WHEN np.archetype='trader' THEN 0 ELSE 1 END,o.created_at`,
    [userId]
  );
  // Plan item D2: each lot shows the price after the buyer's reputation discount with its seller,
  // and plan item D3 adds an equipped Helion Ledger's discount on top.
  // Plan item Y2: a Tariff Concord with the seller adds its discount too.
  const artifactDiscount = (await equippedArtifactBonusesForUser(pool, userId)).market_price;
  const empire = await pool.query("SELECT id FROM empires WHERE user_id=$1 AND owner_type='player'", [userId]);
  const treaties = await activeTreaties(pool, empire.rows[0]?.id);
  return result.rows.map(({ relation_score: score, ...row }) => {
    const tier = tierForScore(score);
    const marketDiscount = tier.marketDiscount + artifactDiscount + treatyMarketDiscount(treaties, row.handle);
    return {
      ...row, isNpcOffer: true, ownerLabel: 'NPC MARKET LOT',
      reputationTier: tier.tier, marketDiscount,
      yourPrice: discountedAmount(row.want_amount, marketDiscount)
    };
  });
}

export async function getPlayerDirectory(userId) {
  const home = await pool.query(
    `SELECT e.id AS empire_id,p.system_x,p.system_y FROM empires e JOIN planets p ON p.id=e.home_planet_id WHERE e.user_id=$1`,
    [userId]
  );
  if (!home.rowCount) return [];
  const { empire_id: ownEmpireId, system_x: x, system_y: y } = home.rows[0];
  const result = await pool.query(
    `SELECT e.id,e.name,e.prestige_points,u.username,
            COALESCE(pp.display_name,u.username) AS display_name,pp.avatar_key,
            p.system_x,p.system_y,p.planet_type,p.name AS home_planet,
            (SELECT count(*)::int FROM planets p2 WHERE p2.empire_id=e.id) AS colony_count
       FROM empires e JOIN planets p ON p.id=e.home_planet_id
       JOIN users u ON u.id=e.user_id
       LEFT JOIN player_profiles pp ON pp.user_id=u.id
      WHERE e.owner_type='player' AND e.public_visibility=TRUE AND COALESCE(pp.is_public,TRUE)=TRUE AND e.id<>$1
        AND p.system_x BETWEEN $2::int-20 AND $2::int+20 AND p.system_y BETWEEN $3::int-20 AND $3::int+20
      ORDER BY e.prestige_points DESC,e.created_at ASC LIMIT 100`,
    [ownEmpireId, x, y]
  );
  return result.rows.map((row) => ({ ...row, ownerType: 'player', isNpc: false }));
}


export async function getNpcInbox(userId, limit = 20) {
  const safeLimit = Math.max(5, Math.min(50, Number(limit) || 20));
  const result = await pool.query(
    `SELECT m.id,m.message_type,m.subject,m.body,m.metadata,m.delivered_at,m.read_at,
            e.id AS npc_empire_id,e.name AS npc_name,np.handle,np.archetype
       FROM npc_inbox_messages m
       JOIN empires pe ON pe.id=m.player_empire_id AND pe.user_id=$1 AND pe.owner_type='player'
       JOIN empires e ON e.id=m.npc_empire_id AND e.owner_type='npc'
       JOIN npc_profiles np ON np.empire_id=e.id AND np.enabled=TRUE AND np.is_starter_npc=TRUE
      ORDER BY m.delivered_at DESC LIMIT $2`,
    [userId, safeLimit]
  );
  return result.rows.map((row) => ({ ...row, isNpc: true, speakerType: 'NPC', ownerLabel: NPC_PRESENTATION_LABEL }));
}

export async function markNpcInboxMessageRead(userId, messageId) {
  return withTransaction(async (client) => {
    const result = await client.query(
      `UPDATE npc_inbox_messages m SET read_at=COALESCE(m.read_at,now())
         FROM empires e
        WHERE m.id=$1 AND m.player_empire_id=e.id AND e.user_id=$2 AND e.owner_type='player'
        RETURNING m.id,m.read_at`,
      [messageId, userId]
    );
    if (!result.rowCount) throw new HttpError(404, 'NPC_MESSAGE_NOT_FOUND', 'NPC transmission not found.');
    return result.rows[0];
  });
}
