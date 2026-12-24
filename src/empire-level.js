/**
 * Plan item C1: the Empire Level. Fighting, building and questing all write points to one shared level, and the
 * game's core unlocks (a second build line, a second colony right, an extra fleet slot, five queue slots) hang
 * on that level alone, so no path holds another's key. No database access: the API, the worker, the simulator
 * and the tests share these rules.
 */

/** Resource equivalent (KE): the common unit every reward and cost is measured in. */
export const RESOURCE_VALUE = Object.freeze({ metal: 1, nanite: 1.5, plasma: 2, data: 3 });

export function resourceValue(resources) {
  return Object.entries(RESOURCE_VALUE).reduce((sum, [key, weight]) => sum + Math.max(0, Number(resources?.[key] || 0)) * weight, 0);
}

export const EMPIRE_PATHS = Object.freeze(['combat', 'build', 'quest', 'trade', 'diplomacy', 'science']);

/**
 * Empire points are measured in hours of the empire's own output, so they mean the same early and late:
 * a building that cost three hours of output and a contract that brought back three hours of output are worth
 * the same. POINTS_PER_HOUR points per hour, times the path's rate; the rates make the bot profiles level at the
 * same pace. Plan item Y1 adds the trade path, Y2 the diplomacy path. A floor on output keeps the first minutes from paying out absurd amounts.
 */
export const POINTS_PER_HOUR = 10;
export const OUTPUT_FLOOR_KE_PER_HOUR = 1500;
export const XP_RATE = Object.freeze({ combat: 1, build: 1.25, quest: 1, trade: 1, diplomacy: 1, science: 1.25 });

/** Hours of output a resource bundle is worth, given the empire's output per hour. */
export function outputHours(resources, outputPerHour) {
  return resourceValue(resources) / Math.max(OUTPUT_FLOOR_KE_PER_HOUR, resourceValue(outputPerHour));
}

/** Empire points for a number of output hours on a path. */
export function empireXpForHours(path, hours) {
  if (!EMPIRE_PATHS.includes(path)) throw new Error(`Unknown empire path: ${path}`);
  return Math.floor(Math.max(0, Number(hours) || 0) * POINTS_PER_HOUR * XP_RATE[path]);
}

/** Empire points one event is worth, given its resources and the empire's output (resource equivalent per hour). */
export function empireXpFor(path, resources, outputPerHour) {
  return empireXpForHours(path, outputHours(resources, outputPerHour));
}

/**
 * Fights and missions are worth a set number of output hours, whatever they brought back, so the combat and quest
 * paths level on their own (plan item D4 later ties the rewards themselves to output). An expedition is worth the
 * hours it was out, so sending many short ones is worth no more than one long one. A colony is a large step.
 */
export const EVENT_HOURS = Object.freeze({ contract: 2.2, battle: 2.2, colony: 8, treaty: 2.2 });

export function expeditionHours(durationSeconds) {
  return Math.max(0, Number(durationSeconds) || 0) / 3600;
}

/** Points needed to reach each level: LEVEL_XP[n] is the total for level n + 1. Level 1 needs nothing. */
// Tuned on the bot simulation to the plan's first week for an active player: level 3–4 on day 1, 5 on day 2, 6 on
// day 3, 7 on day 4, 8 on day 5 and 9–10 by day 7. After level 10 each level needs 25% more.
export const MAX_EMPIRE_LEVEL = 30;
const EARLY_LEVEL_XP = [0, 60, 120, 200, 380, 580, 790, 1020, 1260, 1500];
export const LEVEL_XP = Object.freeze(Array.from({ length: MAX_EMPIRE_LEVEL }, (_, index) => (
  index < EARLY_LEVEL_XP.length ? EARLY_LEVEL_XP[index] : Math.round(1500 * Math.pow(1.25, index - EARLY_LEVEL_XP.length + 1))
)));

export function empireLevelForXp(xp) {
  const points = Math.max(0, Number(xp) || 0);
  let level = 1;
  while (level < MAX_EMPIRE_LEVEL && points >= LEVEL_XP[level]) level += 1;
  return level;
}

/** Where an empire stands: its level, its points, and the points at which this level began and the next starts. */
export function empireProgress(xp) {
  const points = Math.max(0, Math.floor(Number(xp) || 0));
  const level = empireLevelForXp(points);
  return { level, xp: points, levelStartXp: LEVEL_XP[level - 1], nextLevelXp: level < MAX_EMPIRE_LEVEL ? LEVEL_XP[level] : null };
}

export const EMPIRE_UNLOCKS = Object.freeze([
  Object.freeze({ level: 5, key: 'second_build_line', label: 'A second parallel build line' }),
  Object.freeze({ level: 7, key: 'second_colony_right', label: 'A second colony right' }),
  Object.freeze({ level: 8, key: 'extra_fleet_slot', label: 'One more active fleet' }),
  Object.freeze({ level: 10, key: 'five_queue_slots', label: 'Five construction queue slots' })
]);

export function buildLines(level) {
  return level >= 5 ? 2 : 1;
}

export function queueSlots(level) {
  return level >= 10 ? 5 : 3;
}

export function colonyRightsForLevel(level) {
  return level >= 7 ? 2 : 1;
}

export const BASE_ATTACK_FLEETS = 5;
export function attackFleetSlots(level) {
  return BASE_ATTACK_FLEETS + (level >= 8 ? 1 : 0);
}

/** Unlocks the empire has and the next one ahead. */
export function empireUnlocks(level) {
  return {
    unlocked: EMPIRE_UNLOCKS.filter((unlock) => level >= unlock.level).map((unlock) => unlock.key),
    next: EMPIRE_UNLOCKS.find((unlock) => level < unlock.level) || null,
    buildLines: buildLines(level),
    queueSlots: queueSlots(level),
    colonyRights: colonyRightsForLevel(level),
    attackFleetSlots: attackFleetSlots(level)
  };
}

/** An NPC contract counts for the combat path when it is a fight, and for the quest path otherwise. */
export function contractPath(category) {
  return category === 'combat' ? 'combat' : 'quest';
}
