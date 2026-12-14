/**
 * Plan item C3: the first ten minutes. A new empire gets a short, skippable guide of four steps, shown as the top
 * card of the task board. Each step shortens the one timer it asks for, so the five success moments (a finished
 * Deep Bore, an expedition report, a finished research, a delivered escort and a first taste of one path) all fit
 * in ten minutes. Each step's reward pays for what the next step asks, so nobody waits on production.
 *
 * Empire creation is step zero: the planet-type choice already shows a one-line description of what it gives.
 */
import { BUILDINGS, EXPEDITION_TYPES, STARTING_PLANET, TECHNOLOGIES } from './catalog.js';
import { buildingCost, buildingDuration, expeditionDuration, expeditionFuel, researchCost, researchDuration } from './economy.js';
import { NPC_CONTRACTS } from './npc-contract-catalog.js';
import { calculateFleetTravel } from './combat-engine.js';

export const GUIDE_MINUTES = 10;

/**
 * caps: the longest timer, in seconds, that the step allows for the actions it asks for. building and contract
 * caps are keyed by building key and contract category; research and expedition caps cover any research or
 * expedition. A cap only ever shortens a timer.
 */
export const GUIDE_STEPS = Object.freeze([
  Object.freeze({
    key: 'deep_bore', title: 'Upgrade the Deep Bore',
    hint: 'One minute of work, then your metal output climbs on the resource bar.',
    target: 1, caps: Object.freeze({ building: Object.freeze({ deep_bore: 60 }) }),
    reward: Object.freeze({ metal: 900, nanite: 600, plasma: 100, data: 0 })
  }),
  Object.freeze({
    key: 'first_expedition', title: 'Send a Spark on its first Horizon expedition',
    hint: 'A guided one-minute run. The report tells you what the Spark found.',
    target: 1, caps: Object.freeze({ expedition: 60 }),
    reward: Object.freeze({ metal: 800, nanite: 500, plasma: 150, data: 60 })
  }),
  Object.freeze({
    key: 'research_and_escort', title: 'Start your first research and your first escort contract',
    hint: 'Both run side by side and finish in under two minutes: one research, and a Spark escorting an Asterion convoy.',
    target: 2, caps: Object.freeze({ research: 110, contract: Object.freeze({ escort: 110 }) }),
    reward: Object.freeze({ metal: 1000, nanite: 600, plasma: 200, data: 40 })
  }),
  Object.freeze({
    key: 'path_taste', title: 'Try a path: fight, trade or explore',
    hint: 'Asterion has pirates to clear, Helion trades on its market, and Helion and Veyra send ships after lost cargo and faint signals. Pick one or all; nothing is locked in.',
    target: 1, caps: Object.freeze({ contract: Object.freeze({ combat: 120, recovery: 120, survey: 120 }) }),
    reward: Object.freeze({ metal: 1200, nanite: 800, plasma: 300, data: 100 })
  })
]);

export const GUIDE_TOTAL = GUIDE_STEPS.length;
export const GUIDE_STATUSES = Object.freeze(['open', 'done', 'skipped']);

/** The cap, in seconds, that the open guide step puts on an action, or null when it puts none. */
export function guideCapSeconds(step, action, detail) {
  const definition = GUIDE_STEPS[step];
  if (!definition) return null;
  const cap = Object.hasOwn(definition.caps, String(action)) ? definition.caps[action] : undefined;
  if (typeof cap === 'number') return cap;
  if (cap && typeof cap === 'object' && Object.hasOwn(cap, String(detail))) return cap[detail];
  return null;
}

/** Shortens a timer to the guide's cap; never lengthens one. */
export function applyGuideCap(seconds, cap) {
  if (cap == null) return seconds;
  return Math.min(seconds, cap);
}

/**
 * The guide as a new empire plays it, from the real catalog timers with each step's cap, plus the time a player
 * takes to read a card and press a button. Returns the minutes it takes, the success moments it reaches, and the
 * planet's resources after each step (none may go below zero).
 */
export function guideTimeline({ clickSeconds = 30 } = {}) {
  const resources = { ...STARTING_PLANET.resources };
  const spend = (costs) => { for (const [key, value] of Object.entries(costs)) resources[key] = (resources[key] || 0) - value; };
  const grant = (reward) => { for (const [key, value] of Object.entries(reward)) resources[key] = (resources[key] || 0) + value; };
  const lowest = [];
  const moments = [];
  let seconds = 0;

  // Step 1: Deep Bore level 1 → 2.
  spend(buildingCost(BUILDINGS.deep_bore.base, 2));
  lowest.push({ ...resources });
  seconds += clickSeconds + applyGuideCap(buildingDuration(BUILDINGS.deep_bore.baseSeconds, 1), guideCapSeconds(0, 'building', 'deep_bore'));
  moments.push('deep_bore_finished');
  grant(GUIDE_STEPS[0].reward);

  // Step 2: a Spark on a resource survey.
  spend({ plasma: expeditionFuel(1) });
  lowest.push({ ...resources });
  seconds += clickSeconds + applyGuideCap(expeditionDuration(EXPEDITION_TYPES.resource_survey.seconds, 'spark', 1), guideCapSeconds(1, 'expedition'));
  moments.push('expedition_report');
  grant(GUIDE_STEPS[1].reward);

  // Step 3: the cheapest open research and the convoy escort, side by side.
  const research = TECHNOLOGIES.alloy_science;
  spend(researchCost(research.base, 1));
  const escort = NPC_CONTRACTS.asterion_convoy_escort;
  spend({ plasma: calculateFleetTravel(escort.distance, escort.minimumShips).fuelCost * 2 });
  lowest.push({ ...resources });
  const researchSeconds = applyGuideCap(researchDuration(research.baseSeconds, 0, 1), guideCapSeconds(2, 'research'));
  const escortTravel = calculateFleetTravel(escort.distance, escort.minimumShips);
  const escortSeconds = applyGuideCap(escortTravel.flightSeconds * 2 + escort.operationSeconds, guideCapSeconds(2, 'contract', escort.category));
  seconds += clickSeconds * 2 + Math.max(researchSeconds, escortSeconds);
  moments.push('research_finished', 'escort_delivered');
  grant(GUIDE_STEPS[2].reward);

  // Step 4: the slowest path a new empire can take with its starting Sparks, a cargo recovery.
  const recovery = NPC_CONTRACTS.helion_lost_cargo;
  const recoveryTravel = calculateFleetTravel(recovery.distance, recovery.minimumShips);
  spend({ plasma: recoveryTravel.fuelCost * 2 });
  lowest.push({ ...resources });
  seconds += clickSeconds + applyGuideCap(recoveryTravel.flightSeconds * 2 + recovery.operationSeconds, guideCapSeconds(3, 'contract', recovery.category));
  moments.push('path_tasted');
  grant(GUIDE_STEPS[3].reward);

  return { minutes: seconds / 60, moments, lowest, finalResources: resources };
}
