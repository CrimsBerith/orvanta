// Plan item E3: newcomer protection. Pure: no database.
// Protection lasts 7 days, or until the empire's power score reaches the threshold, whichever comes first,
// and ends early when the player launches a PvP attack. The 7 days after it are a soft period with half
// the daily incoming attack limit and half the plunder.

export const PROTECTION_DAYS = 7;
// About day 5 for an active player in the economy sim; a player who plays little keeps the full 7 days.
export const PROTECTION_POWER_THRESHOLD = 12_000;
export const SOFT_PERIOD_DAYS = 7;
export const DAILY_INCOMING_LIMIT = 12;
export const SOFT_DAILY_INCOMING_LIMIT = 6;
export const PLUNDER_RATE = 0.10;
export const SOFT_PLUNDER_RATE = 0.05;

const DAY_MS = 86_400_000;

function timeOf(value) {
  if (value === null || value === undefined) return Number.NaN;
  return new Date(value).getTime();
}

/** True while the protection window is open and the empire has not outgrown it. */
export function isProtected({ protectionUntil, powerScore, now = new Date() }) {
  const until = timeOf(protectionUntil);
  return Number.isFinite(until) && until > timeOf(now) && !(Number(powerScore) >= PROTECTION_POWER_THRESHOLD);
}

/** True when the window is still open on the record but the power score has passed the threshold. */
export function hasOutgrownProtection({ protectionUntil, powerScore, now = new Date() }) {
  const until = timeOf(protectionUntil);
  return Number.isFinite(until) && until > timeOf(now) && Number(powerScore) >= PROTECTION_POWER_THRESHOLD;
}

/**
 * Where an empire stands: protected, soft (the week after protection) or open.
 * A protection that was outgrown but not yet written back counts as ending now.
 */
export function protectionPhase({ protectionUntil, powerScore, now = new Date() }) {
  const nowMs = timeOf(now);
  const until = timeOf(protectionUntil);
  if (!Number.isFinite(until)) return { phase: 'open', protectionUntil: null, softUntil: null };
  if (isProtected({ protectionUntil, powerScore, now })) {
    return { phase: 'protected', protectionUntil: new Date(until).toISOString(), softUntil: new Date(until + SOFT_PERIOD_DAYS * DAY_MS).toISOString() };
  }
  const endedAt = Math.min(until, nowMs);
  const softUntil = endedAt + SOFT_PERIOD_DAYS * DAY_MS;
  return {
    phase: softUntil > nowMs ? 'soft' : 'open',
    protectionUntil: new Date(endedAt).toISOString(),
    softUntil: new Date(softUntil).toISOString()
  };
}

export function dailyIncomingLimit(phase) {
  return phase === 'soft' ? SOFT_DAILY_INCOMING_LIMIT : DAILY_INCOMING_LIMIT;
}

export function plunderRate(phase) {
  return phase === 'soft' ? SOFT_PLUNDER_RATE : PLUNDER_RATE;
}
