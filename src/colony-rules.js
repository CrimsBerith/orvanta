// Plan item B4: colonies. Rules with no database access, shared by the game, the worker and the tests.
import { PLANET_TYPES } from './catalog.js';

/** A colony's role steers what it produces. The home planet has no role. */
export const COLONY_ROLES = Object.freeze({
  mining: Object.freeze({ label: 'Mining', production: Object.freeze({ metal: 1.3, nanite: 1.3, plasma: 1.0, data: 0.5 }), shipBuildTime: 1 }),
  research: Object.freeze({ label: 'Research', production: Object.freeze({ metal: 0.85, nanite: 1.0, plasma: 1.0, data: 2.5 }), shipBuildTime: 1 }),
  shipyard: Object.freeze({ label: 'Shipyard', production: Object.freeze({ metal: 1.0, nanite: 1.0, plasma: 1.2, data: 0.8 }), shipBuildTime: 0.75 }),
  trade: Object.freeze({ label: 'Trade', production: Object.freeze({ metal: 1.1, nanite: 1.1, plasma: 1.1, data: 1.1 }), shipBuildTime: 1 })
});

/** Colonies an empire may hold besides its home planet. Empire Level raises this later (Level 7 gives a second). */
export const BASE_COLONY_RIGHTS = 1;

/** Changing a role takes 30 minutes in an account's first week, then 12 hours. */
export const FIRST_WEEK_SECONDS = 7 * 24 * 60 * 60;
export const ROLE_CHANGE_SECONDS = Object.freeze({ firstWeek: 30 * 60, later: 12 * 60 * 60 });
/** In an account's first week, a Seed Ark flight takes at most 30 minutes. */
export const FIRST_WEEK_FLIGHT_CAP_SECONDS = 30 * 60;

export function isFirstWeek(accountCreatedAt, now = new Date()) {
  return new Date(now).getTime() - new Date(accountCreatedAt).getTime() < FIRST_WEEK_SECONDS * 1000;
}

export function roleChangeSeconds(accountCreatedAt, now = new Date()) {
  return isFirstWeek(accountCreatedAt, now) ? ROLE_CHANGE_SECONDS.firstWeek : ROLE_CHANGE_SECONDS.later;
}

export function roleProductionMultiplier(role, resource) {
  return COLONY_ROLES[role]?.production[resource] ?? 1;
}

/**
 * The planet type at a coordinate. It is fixed by the coordinate, so a player chooses a type by choosing where
 * to settle, together with the slot's plasma and metal effects.
 */
export function colonyPlanetType(systemX, systemY, slot) {
  const types = Object.keys(PLANET_TYPES);
  let hash = 2166136261;
  for (const value of [systemX, systemY, slot]) {
    hash ^= Number(value) & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
    hash ^= (Number(value) >>> 16) & 0xffff;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return types[hash % types.length];
}
