// Peace mode (plan item E6): after newcomer protection a player may step out of PvP. In peace mode the empire
// launches no PvP attacks, cannot be attacked, and stays out of sector operations and the season player ranking.
// Leaving is immediate; coming back needs a 24-hour wait after leaving.

import { isProtected } from './protection.js';

export const PEACE_REENTRY_HOURS = 24;
const HOUR_MS = 3_600_000;

export function inPeace(peaceSince) {
  return Boolean(peaceSince);
}

/** Whether an empire may enter peace mode now, and if not, why and from when. */
export function peaceEntryCheck({ peaceSince, peaceLeftAt, protectionUntil, powerScore = 0, now = new Date() }) {
  const at = new Date(now).getTime();
  if (inPeace(peaceSince)) return { allowed: false, reason: 'ALREADY_IN_PEACE', availableAt: null };
  const protectionEnds = protectionUntil ? new Date(protectionUntil).getTime() : 0;
  // Protection ends at its date or once the power score passes the threshold, whichever comes first (finding D8).
  if (isProtected({ protectionUntil, powerScore, now })) return { allowed: false, reason: 'STILL_PROTECTED', availableAt: new Date(protectionEnds).toISOString() };
  const returnAt = peaceLeftAt ? new Date(peaceLeftAt).getTime() + PEACE_REENTRY_HOURS * HOUR_MS : 0;
  if (returnAt > at) return { allowed: false, reason: 'PEACE_COOLDOWN', availableAt: new Date(returnAt).toISOString() };
  return { allowed: true, reason: null, availableAt: null };
}

export const PEACE_MESSAGES = Object.freeze({
  ALREADY_IN_PEACE: 'Your empire is already in peace mode.',
  STILL_PROTECTED: 'Peace mode opens once newcomer protection has ended.',
  PEACE_COOLDOWN: `Peace mode can be entered again ${PEACE_REENTRY_HOURS} hours after leaving it.`,
  FLEETS_IN_FLIGHT: 'Peace mode needs your attack fleets home and no attack heading for you.',
  SECTOR_OPERATIONS_ACTIVE: 'Peace mode needs your sector operations finished.',
  NOT_IN_PEACE: 'Your empire is not in peace mode.'
});
