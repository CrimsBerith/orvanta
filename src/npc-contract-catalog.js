import { HttpError } from './errors.js';
import { COMBAT_SHIPS, simulateBattle, validateFleetManifest } from './combat-engine.js';

const MAX_PVE_FLEET = 100;

export const NPC_CONTRACTS = Object.freeze({
  asterion_convoy_escort: Object.freeze({
    key: 'asterion_convoy_escort', npcHandle: 'asterion_compact', npcName: 'Asterion Compact',
    title: 'Convoy Escort', category: 'escort', description: 'Escort a civilian supply convoy through a nearby route and make sure its cargo reaches the frontier station.',
    distance: 1, operationSeconds: 150, minimumShips: { scout: 1 }, enemyShips: {},
    rewards: { metal: 260, crystal: 90, isotope: 25, data: 15 }, relationGain: 3,
    outcomes: [
      { key: 'safe_arrival', weight: 78, factor: 1, narrative: 'The convoy reached the station safely. Its captain shared a small logistics bonus.' },
      { key: 'route_delay', weight: 17, factor: 0.75, narrative: 'A navigation beacon was offline. The convoy arrived late, but most cargo was delivered.' },
      { key: 'minor_interference', weight: 5, factor: 0.45, narrative: 'Unidentified raiders approached and withdrew when your fleet arrived. The convoy delivered only part of its cargo.' }
    ]
  }),
  asterion_pirate_checkpoint: Object.freeze({
    key: 'asterion_pirate_checkpoint', npcHandle: 'asterion_compact', npcName: 'Asterion Compact',
    title: 'Pirate Checkpoint', category: 'combat', description: 'Clear a small pirate checkpoint blocking Asterion’s local freight route.',
    distance: 2, operationSeconds: 180, minimumShips: { fighter: 2 }, enemyShips: { scout: 2, fighter: 1 },
    rewards: { metal: 620, crystal: 260, isotope: 100, data: 35 }, relationGain: 5,
    outcomes: []
  }),
  helion_lost_cargo: Object.freeze({
    key: 'helion_lost_cargo', npcHandle: 'helion_exchange', npcName: 'Helion Exchange',
    title: 'Lost Cargo Recovery', category: 'recovery', description: 'Locate a drifting cargo pod and recover its intact materials for the Helion exchange.',
    distance: 1, operationSeconds: 180, minimumShips: { scout: 1 }, enemyShips: {},
    rewards: { metal: 140, crystal: 180, isotope: 70, data: 35 }, relationGain: 3,
    outcomes: [
      { key: 'full_recovery', weight: 68, factor: 1, narrative: 'The cargo pod was recovered intact. Helion confirmed the manifest and paid the full salvage reward.' },
      { key: 'partial_recovery', weight: 27, factor: 0.55, narrative: 'The pod was damaged. You recovered the undamaged crates and returned safely.' },
      { key: 'empty_container', weight: 5, factor: 0.15, narrative: 'The container was empty, but its locator beacon provided useful navigation data.' }
    ]
  }),
  helion_raider_intercept: Object.freeze({
    key: 'helion_raider_intercept', npcHandle: 'helion_exchange', npcName: 'Helion Exchange',
    title: 'Raider Interception', category: 'combat', description: 'Intercept a small raider group targeting a Helion merchant route.',
    distance: 2, operationSeconds: 180, minimumShips: { scout: 1, fighter: 2 }, enemyShips: { scout: 2, fighter: 1 },
    rewards: { metal: 520, crystal: 300, isotope: 90, data: 30 }, relationGain: 5,
    outcomes: []
  }),
  veyra_research_vessel: Object.freeze({
    key: 'veyra_research_vessel', npcHandle: 'veyra_survey_union', npcName: 'Veyra Survey Union',
    title: 'Missing Research Vessel', category: 'survey', description: 'Follow a weak distress signal and locate a missing Veyra research vessel.',
    distance: 2, operationSeconds: 240, minimumShips: { scout: 1, explorer: 1 }, enemyShips: {},
    rewards: { metal: 80, crystal: 130, isotope: 55, data: 240 }, relationGain: 4,
    outcomes: [
      { key: 'crew_rescued', weight: 62, factor: 1, narrative: 'The research vessel was found. Its crew was rescued and shared the survey archive.' },
      { key: 'beacon_archive', weight: 30, factor: 0.65, narrative: 'The crew had already evacuated. Their beacon preserved valuable research data.' },
      { key: 'faint_signal', weight: 8, factor: 0.25, narrative: 'Only a faint signal trace remained. Veyra received the coordinates for a later search.' }
    ]
  }),
  veyra_ancient_ruins: Object.freeze({
    key: 'veyra_ancient_ruins', npcHandle: 'veyra_survey_union', npcName: 'Veyra Survey Union',
    title: 'Ancient Ruins Survey', category: 'survey', description: 'Survey a small precursor structure and return with verifiable readings. This is an authored, repeatable starter contract—not a unique galaxy-first discovery.',
    distance: 3, operationSeconds: 300, minimumShips: { explorer: 1 }, enemyShips: {},
    rewards: { metal: 60, crystal: 180, isotope: 80, data: 360 }, relationGain: 5,
    outcomes: [
      { key: 'stable_archive', weight: 28, factor: 1, narrative: 'The structure remained stable long enough to recover a coherent archive.' },
      { key: 'fragmented_archive', weight: 55, factor: 0.65, narrative: 'The structure was partially collapsed. A useful but incomplete data set was recovered.' },
      { key: 'unstable_site', weight: 17, factor: 0.30, narrative: 'The structure destabilized during scanning. The fleet withdrew with limited readings.' }
    ]
  })
});

export function getNpcContractDefinitions() {
  return Object.values(NPC_CONTRACTS).map((contract) => ({
    ...contract,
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

