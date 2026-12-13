// What a PvP battle leaves behind for the two sides (plan item E4):
// the defender's share of the wreckage and a short summary for whoever lost.
import { SHIPS } from './catalog.js';
import { DEFENSE_STRUCTURES } from './defense-catalog.js';

/** The defender keeps this part of the wreckage that nobody salvaged; the rest drifts as a field. */
export const DEFENDER_WRECKAGE_SHARE = 0.3;
const WRECKAGE_KEYS = ['metal', 'nanite', 'plasma'];
/** A side this much stronger at the start counts as having outnumbered the other. */
export const OUTNUMBERED_RATIO = 1.5;

function unitStats(key) {
  return SHIPS[key] || DEFENSE_STRUCTURES[key] || null;
}

/** Splits unclaimed wreckage into what the defender keeps and what stays in the field. */
export function splitDefenderShare(wreckage, share = DEFENDER_WRECKAGE_SHARE) {
  const rate = Math.max(0, Math.min(1, Number(share) || 0));
  const defenderShare = {};
  const field = {};
  for (const key of WRECKAGE_KEYS) {
    const total = Math.max(0, Math.floor(Number(wreckage?.[key]) || 0));
    defenderShare[key] = Math.floor(total * rate);
    field[key] = total - defenderShare[key];
  }
  return { defenderShare, field };
}

/** Build cost of the units in a manifest, ships and defense structures alike. */
export function manifestValue(manifest) {
  let total = 0;
  for (const [key, raw] of Object.entries(manifest || {})) {
    const costs = unitStats(key)?.costs;
    if (!costs) continue;
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    total += quantity * WRECKAGE_KEYS.reduce((sum, resource) => sum + (costs[resource] || 0), 0);
  }
  return total;
}

/** A rough fighting strength: firepower plus a quarter of what it takes to destroy the unit. */
export function manifestPower(manifest) {
  let total = 0;
  for (const [key, raw] of Object.entries(manifest || {})) {
    const stats = unitStats(key);
    if (!stats) continue;
    const quantity = Math.max(0, Math.floor(Number(raw) || 0));
    total += quantity * (stats.attack + (stats.hull + stats.shield) / 4);
  }
  return total;
}

function countUnits(manifest) {
  return Object.values(manifest || {}).reduce((sum, raw) => sum + Math.max(0, Math.floor(Number(raw) || 0)), 0);
}

/** The ship that carries most of a fleet's strength; null for an empty fleet. */
export function mainShip(manifest) {
  let best = null;
  let bestPower = 0;
  for (const key of Object.keys(manifest || {}).sort((a, b) => a.localeCompare(b))) {
    if (!SHIPS[key]) continue;
    const power = manifestPower({ [key]: manifest[key] });
    if (power > bestPower) {
      best = key;
      bestPower = power;
    }
  }
  return best;
}

/** The ship whose role counters the given ship, if the role triangle has one. */
export function counterTo(shipKey) {
  return Object.keys(SHIPS).find((key) => Number(SHIPS[key].counters?.[shipKey]) > 1) || null;
}

const LOSING_SIDE = Object.freeze({ attacker_won: 'defender', defender_won: 'attacker' });

function shipName(key) {
  return unitStats(key)?.name || key;
}

function lossAdvice({ cause, ratio, yourShip, theirShip, side }) {
  if (cause === 'outnumbered') {
    return side === 'defender'
      ? `Their force was about ${ratio}x stronger. Defense structures and allied support hold off larger fleets.`
      : `Their defense was about ${ratio}x stronger. Scout first and bring a larger fleet, or pick another target.`;
  }
  if (cause === 'countered') {
    const answer = counterTo(theirShip);
    return `Their ${shipName(theirShip)}s hit your ${shipName(yourShip)}s 50% harder.${answer ? ` ${shipName(answer)}s hit ${shipName(theirShip)}s 50% harder.` : ''}`;
  }
  return 'The fight was close. A few more ships would likely have turned it.';
}

/**
 * A short account of the battle for the side that lost: what it lost, why, and one thing to try.
 * Returns null when nobody lost: a draw or mutual destruction.
 */
export function defeatSummary({ outcome, attackerShips, defenderShips, defenderStructures, attackerLosses, defenderLosses, defenderStructureLosses, plunder, defenderShare }) {
  const side = LOSING_SIDE[outcome];
  if (!side) return null;
  const attackerForce = attackerShips || {};
  const defenderForce = { ...defenderShips, ...defenderStructures };
  const loserForce = side === 'attacker' ? attackerForce : defenderForce;
  const winnerForce = side === 'attacker' ? defenderForce : attackerForce;
  const lostUnits = side === 'attacker' ? { ...attackerLosses } : { ...defenderLosses, ...defenderStructureLosses };
  const ratio = Math.round((manifestPower(winnerForce) / Math.max(1, manifestPower(loserForce))) * 10) / 10;
  const yourShip = mainShip(side === 'attacker' ? attackerForce : defenderShips);
  const theirShip = mainShip(side === 'attacker' ? defenderShips : attackerForce);
  let cause = 'close';
  if (ratio >= OUTNUMBERED_RATIO) cause = 'outnumbered';
  else if (yourShip && theirShip && Number(SHIPS[theirShip].counters?.[yourShip]) > 1) cause = 'countered';
  const summary = {
    side,
    lostUnits: countUnits(lostUnits),
    lostValue: manifestValue(lostUnits),
    strengthRatio: ratio,
    cause,
    yourShip,
    theirShip,
    advice: lossAdvice({ cause, ratio, yourShip, theirShip, side })
  };
  if (side === 'defender') {
    summary.plunderLost = Object.values(plunder || {}).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
    summary.wreckageKept = Object.values(defenderShare || {}).reduce((sum, value) => sum + Math.max(0, Number(value) || 0), 0);
  }
  return summary;
}

/** One line for the loser's notification. */
export function defeatLine(summary) {
  if (!summary) return '';
  const lost = summary.lostUnits ? `You lost ${summary.lostUnits} units.` : 'You lost no units.';
  return `${lost} ${summary.advice}`;
}
