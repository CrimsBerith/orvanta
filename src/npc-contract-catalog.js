import { HttpError } from './errors.js';
import { COMBAT_SHIPS, simulateBattle, validateFleetManifest } from './combat-engine.js';

export const MAX_PVE_FLEET = 100;

export const NPC_CONTRACTS = Object.freeze({
  asterion_convoy_escort: Object.freeze({
    key: 'asterion_convoy_escort', npcHandle: 'asterion_compact', npcName: 'Asterion Compact',
    title: 'Convoy Escort', category: 'escort', description: 'Escort a civilian supply convoy through a nearby route and make sure its cargo reaches the frontier station.',
    distance: 1, operationSeconds: 150, minimumShips: { spark: 1 }, enemyShips: {},
    rewardHours: 1.5, rewards: { metal: 260, nanite: 90, plasma: 25, data: 15 }, relationGain: 3,
    outcomes: [
      { key: 'safe_arrival', weight: 78, factor: 1, narrative: 'The convoy reached the station safely. Its captain shared a small logistics bonus.' },
      { key: 'route_delay', weight: 17, factor: 0.75, narrative: 'A navigation beacon was offline. The convoy arrived late, but most cargo was delivered.' },
      { key: 'minor_interference', weight: 5, factor: 0.45, narrative: 'Unidentified raiders approached and withdrew when your fleet arrived. The convoy delivered only part of its cargo.' }
    ]
  }),
  asterion_pirate_checkpoint: Object.freeze({
    key: 'asterion_pirate_checkpoint', npcHandle: 'asterion_compact', npcName: 'Asterion Compact',
    title: 'Pirate Checkpoint', category: 'combat', description: 'Clear a small pirate checkpoint blocking Asterion’s local freight route.',
    distance: 2, operationSeconds: 180, minimumShips: { lance: 2 }, enemyShips: { spark: 2, lance: 1 },
    rewardHours: 2, rewards: { metal: 620, nanite: 260, plasma: 100, data: 35 }, relationGain: 5,
    outcomes: []
  }),
  helion_lost_cargo: Object.freeze({
    key: 'helion_lost_cargo', npcHandle: 'helion_exchange', npcName: 'Helion Exchange',
    title: 'Lost Cargo Recovery', category: 'recovery', description: 'Locate a drifting cargo pod and recover its intact materials for the Helion exchange.',
    distance: 1, operationSeconds: 180, minimumShips: { spark: 1 }, enemyShips: {},
    rewardHours: 1.5, rewards: { metal: 140, nanite: 180, plasma: 70, data: 35 }, relationGain: 3,
    outcomes: [
      { key: 'full_recovery', weight: 68, factor: 1, narrative: 'The cargo pod was recovered intact. Helion confirmed the manifest and paid the full salvage reward.' },
      { key: 'partial_recovery', weight: 27, factor: 0.55, narrative: 'The pod was damaged. You recovered the undamaged crates and returned safely.' },
      { key: 'empty_container', weight: 5, factor: 0.15, narrative: 'The container was empty, but its locator beacon provided useful navigation data.' }
    ]
  }),
  helion_raider_intercept: Object.freeze({
    key: 'helion_raider_intercept', npcHandle: 'helion_exchange', npcName: 'Helion Exchange',
    title: 'Raider Interception', category: 'combat', description: 'Intercept a small raider group targeting a Helion merchant route.',
    distance: 2, operationSeconds: 180, minimumShips: { spark: 1, lance: 2 }, enemyShips: { spark: 2, lance: 1 },
    rewardHours: 2, rewards: { metal: 520, nanite: 300, plasma: 90, data: 30 }, relationGain: 5,
    outcomes: []
  }),
  veyra_research_vessel: Object.freeze({
    key: 'veyra_research_vessel', npcHandle: 'veyra_survey_union', npcName: 'Veyra Survey Union',
    title: 'Missing Research Vessel', category: 'survey', description: 'Follow a weak distress signal and locate a missing Veyra research vessel.',
    distance: 2, operationSeconds: 240, minimumShips: { spark: 1, wayfarer: 1 }, enemyShips: {},
    rewardHours: 1.5, rewards: { metal: 80, nanite: 130, plasma: 55, data: 240 }, relationGain: 4,
    outcomes: [
      { key: 'crew_rescued', weight: 62, factor: 1, narrative: 'The research vessel was found. Its crew was rescued and shared the survey archive.' },
      { key: 'beacon_archive', weight: 30, factor: 0.65, narrative: 'The crew had already evacuated. Their beacon preserved valuable research data.' },
      { key: 'faint_signal', weight: 8, factor: 0.25, narrative: 'Only a faint signal trace remained. Veyra received the coordinates for a later search.' }
    ]
  }),
  veyra_ancient_ruins: Object.freeze({
    key: 'veyra_ancient_ruins', npcHandle: 'veyra_survey_union', npcName: 'Veyra Survey Union',
    title: 'Ancient Ruins Survey', category: 'survey', description: 'Survey a small precursor structure and return with verifiable readings. This is an authored, repeatable starter contract—not a unique galaxy-first discovery.',
    distance: 3, operationSeconds: 300, minimumShips: { wayfarer: 1 }, enemyShips: {},
    rewardHours: 2, rewards: { metal: 60, nanite: 180, plasma: 80, data: 360 }, relationGain: 5,
    outcomes: [
      { key: 'stable_archive', weight: 28, factor: 1, narrative: 'The structure remained stable long enough to recover a coherent archive.' },
      { key: 'fragmented_archive', weight: 55, factor: 0.65, narrative: 'The structure was partially collapsed. A useful but incomplete data set was recovered.' },
      { key: 'unstable_site', weight: 17, factor: 0.30, narrative: 'The structure destabilized during scanning. The fleet withdrew with limited readings.' }
    ]
  }),
  // Plan item D2: contracts that open at reputation tier 3 (Partner) with their NPC.
  asterion_foundry_siege: Object.freeze({
    key: 'asterion_foundry_siege', npcHandle: 'asterion_compact', npcName: 'Asterion Compact', minTier: 3,
    title: 'Foundry Siege Relief', category: 'combat', description: 'Break a raider blockade around an Asterion orbital foundry so its crews can rotate out.',
    distance: 3, operationSeconds: 300, minimumShips: { lance: 3 }, enemyShips: { spark: 3, lance: 2, bastion: 1 },
    rewardHours: 2.5, rewards: { metal: 1400, nanite: 600, plasma: 220, data: 80 }, relationGain: 6,
    outcomes: []
  }),
  helion_vault_transfer: Object.freeze({
    key: 'helion_vault_transfer', npcHandle: 'helion_exchange', npcName: 'Helion Exchange', minTier: 3,
    title: 'Sealed Vault Transfer', category: 'recovery', description: 'Carry a sealed Helion vault between two exchange stations without opening it.',
    distance: 3, operationSeconds: 300, minimumShips: { spark: 1, wayfarer: 1 }, enemyShips: {},
    rewardHours: 2.5, rewards: { metal: 500, nanite: 700, plasma: 260, data: 90 }, relationGain: 6,
    outcomes: [
      { key: 'clean_handover', weight: 70, factor: 1, narrative: 'The vault reached the second station with its seals intact. Helion paid the full fee.' },
      { key: 'customs_hold', weight: 24, factor: 0.7, narrative: 'A customs hold cost you time. The vault arrived sealed, and Helion paid most of the fee.' },
      { key: 'seal_scratched', weight: 6, factor: 0.4, narrative: 'One seal was scratched on the way. Helion accepted the vault and paid part of the fee.' }
    ]
  }),
  veyra_deep_beacon: Object.freeze({
    key: 'veyra_deep_beacon', npcHandle: 'veyra_survey_union', npcName: 'Veyra Survey Union', minTier: 3,
    title: 'Deep Beacon Placement', category: 'survey', description: 'Place a survey beacon at the edge of charted space for the Veyra mapping effort.',
    distance: 4, operationSeconds: 360, minimumShips: { wayfarer: 2 }, enemyShips: {},
    rewardHours: 2.5, rewards: { metal: 200, nanite: 400, plasma: 180, data: 900 }, relationGain: 6,
    outcomes: [
      { key: 'beacon_live', weight: 60, factor: 1, narrative: 'The beacon is live. Its first sweep already added three systems to the Veyra charts.' },
      { key: 'weak_signal', weight: 32, factor: 0.65, narrative: 'The beacon works but its signal is weak. Veyra will boost it from their side.' },
      { key: 'drifted', weight: 8, factor: 0.3, narrative: 'The beacon drifted off its mark. Your crew logged its readings before it went quiet.' }
    ]
  })
});

/** The work a contract's reward is priced on (plan item D4): its time at the site, not the flight there and back. */
export function contractSeconds(contract) {
  return contract.operationSeconds;
}

/** Reputation tier a contract needs with its NPC; the starter contracts are open from the first tier. */
export function contractMinTier(contract) {
  return Math.max(1, Number(contract?.minTier) || 1);
}

export function getNpcContractDefinitions() {
  return Object.values(NPC_CONTRACTS).map((contract) => ({
    ...contract,
    minTier: contractMinTier(contract),
    requiredShips: { ...contract.minimumShips },
    enemyShips: { ...contract.enemyShips },
    rewards: { ...contract.rewards },
    outcomes: contract.outcomes.map((item) => ({ ...item }))
  }));
}

export function validateContractFleet(contract, input) {
  const validated = validateFleetManifest(input);
  if (validated.total > MAX_PVE_FLEET) {
    throw new HttpError(400, 'PVE_FLEET_TOO_LARGE', `NPC contracts allow at most ${MAX_PVE_FLEET} ships per mission.`);
  }
  for (const [shipKey, minimum] of Object.entries(contract.minimumShips)) {
    if ((validated.manifest[shipKey] || 0) < minimum) {
      throw new HttpError(400, 'CONTRACT_FLEET_REQUIREMENT', `This contract requires at least ${minimum} ${COMBAT_SHIPS[shipKey].name}.`, { shipKey, minimum });
    }
  }
  return validated;
}

function seededNumber(seed) {
  const n = Number(seed);
  return (Math.abs(n) >>> 0) || 0x6d2b79f5;
}

function chooseWeighted(seed, outcomes) {
  const total = outcomes.reduce((sum, outcome) => sum + outcome.weight, 0);
  let cursor = seededNumber(seed) % total;
  for (const outcome of outcomes) {
    if (cursor < outcome.weight) return outcome;
    cursor -= outcome.weight;
  }
  return outcomes[outcomes.length - 1];
}

export function evaluateNpcContract(contractKey, { ships, seed }) {
  const contract = NPC_CONTRACTS[contractKey];
  if (!contract) throw new HttpError(404, 'NPC_CONTRACT_NOT_FOUND', 'NPC contract not found.');
  const playerFleet = validateContractFleet(contract, ships).manifest;
  if (Object.keys(contract.enemyShips).length) {
    const battle = simulateBattle({ attackerShips: playerFleet, defenderShips: contract.enemyShips, seed: seededNumber(seed) });
    const factor = battle.outcome === 'attacker_won' ? 1 : battle.outcome === 'draw' ? 0.5 : 0;
    const success = factor > 0;
    return {
      success,
      resultKey: `battle_${battle.outcome}`,
      title: battle.outcome === 'attacker_won' ? 'Operation successful' : battle.outcome === 'draw' ? 'Inconclusive engagement' : 'Operation failed',
      narrative: battle.outcome === 'attacker_won'
        ? 'The hostile group was defeated and the route is safe again.'
        : battle.outcome === 'draw'
          ? 'Both forces disengaged after a costly exchange. The route is partially secure.'
          : 'The hostile group held the area. Your surviving ships are returning without a contract reward.',
      rewardFactor: factor,
      survivors: battle.attackerSurvivors,
      losses: battle.attackerLosses,
      enemyLosses: battle.defenderLosses,
      rounds: battle.rounds,
      battleOutcome: battle.outcome
    };
  }
  const picked = chooseWeighted(seed, contract.outcomes);
  return {
    success: picked.factor >= 0.5,
    resultKey: picked.key,
    title: picked.factor >= 0.5 ? 'Contract completed' : 'Partial result',
    narrative: picked.narrative,
    rewardFactor: picked.factor,
    survivors: { ...playerFleet },
    losses: Object.fromEntries(Object.keys(playerFleet).map((key) => [key, 0])),
    enemyLosses: {},
    rounds: 0,
    battleOutcome: null
  };
}

