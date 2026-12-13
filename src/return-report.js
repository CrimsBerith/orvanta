/**
 * Plan item C4: the return report. When a player comes back after a while, one card says what happened while they
 * were away: what their planets gained or lost, the work that finished, battles and their results, and the
 * rewards and tasks waiting for them. This module turns the counted events into that card; it reads nothing itself.
 */

/** A shorter absence is part of the same session, so no card is shown for it. */
export const RETURN_REPORT_MIN_AWAY_MINUTES = 15;
export const REPORT_RESOURCES = Object.freeze(['metal', 'nanite', 'plasma', 'data']);
const MAX_LISTED = 3;

const BATTLE_RESULT = Object.freeze({
  attacker_won: { attacker: 'won', defender: 'lost' },
  defender_won: { attacker: 'lost', defender: 'won' },
  draw: { attacker: 'drew', defender: 'drew' },
  mutual_destruction: { attacker: 'drew', defender: 'drew' }
});

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * What a visit means for the report. 'active': the player was here less than fifteen minutes ago, so the report
 * window moves on silently. 'returned': the first visit after an absence, which opens a report. 'pending': a report
 * is already open and waits to be read.
 */
export function returnVisitState({ pending, lastVisitAt, now }) {
  if (pending) return 'pending';
  const gapMinutes = (new Date(now).getTime() - new Date(lastVisitAt).getTime()) / 60_000;
  return gapMinutes >= RETURN_REPORT_MIN_AWAY_MINUTES ? 'returned' : 'active';
}

/** Sums each resource over a list of planet rows. */
export function resourceTotals(planets) {
  const totals = Object.fromEntries(REPORT_RESOURCES.map((key) => [key, 0]));
  for (const planet of planets) for (const key of REPORT_RESOURCES) totals[key] += Number(planet[key]) || 0;
  return totals;
}

/** What changed between two totals; a resource that did not change is left out. */
export function resourceChange(then, now) {
  const change = {};
  for (const key of REPORT_RESOURCES) {
    const delta = (Number(now?.[key]) || 0) - (Number(then?.[key]) || 0);
    if (delta !== 0) change[key] = delta;
  }
  return change;
}

/** One line for a battle, as the player saw it from their side. */
export function battleLine(battle) {
  const side = battle.role === 'defender' ? 'defender' : 'attacker';
  const result = BATTLE_RESULT[battle.outcome]?.[side] || 'fought';
  const opponent = battle.opponent || 'another empire';
  const plunder = Object.entries(battle.plunder || {}).filter(([, value]) => Number(value) > 0);
  const plunderText = plunder.length
    ? `; ${side === 'defender' ? 'they took' : 'you took'} ${plunder.map(([key, value]) => `${Number(value)} ${key}`).join(', ')}`
    : '';
  return side === 'defender'
    ? `${opponent.charAt(0).toUpperCase()}${opponent.slice(1)} attacked you and you ${result}${plunderText}.`
    : `You attacked ${opponent} and ${result}${plunderText}.`;
}

/**
 * Builds the card. events holds what finished since the player last read a report: buildings, research,
 * ships (by key), expeditions, contracts, colonies and battles. ready holds what waits for them now: unclaimed
 * rewards, finished tasks and a finished guide step.
 */
export function buildReturnReport({ seenAt, now, resourcesThen, resourcesNow, events = {}, ready = {}, open = true }) {
  const awayMinutes = seenAt ? Math.max(0, Math.floor((new Date(now).getTime() - new Date(seenAt).getTime()) / 60_000)) : 0;
  const lines = [];
  const add = (kind, text) => lines.push({ kind, text });

  const buildings = events.buildings || [];
  if (buildings.length) {
    const listed = buildings.slice(0, MAX_LISTED).map((job) => `${job.name} ${job.level}`).join(', ');
    add('work', `${plural(buildings.length, 'building')} finished: ${listed}${buildings.length > MAX_LISTED ? ' and more' : ''}.`);
  }
  const research = events.research || [];
  if (research.length) add('work', `Research finished: ${research.slice(0, MAX_LISTED).map((job) => `${job.name} ${job.level}`).join(', ')}.`);
  const ships = Object.entries(events.ships || {}).filter(([, count]) => count > 0);
  if (ships.length) add('work', `Shipyard delivered ${ships.map(([name, count]) => `${count} ${name}`).join(', ')}.`);
  const expeditions = events.expeditions || [];
  if (expeditions.length) {
    add('explore', `${plural(expeditions.length, 'expedition')} came back.${expeditions[0].narrative ? ` Latest: ${expeditions[0].narrative}` : ''}`);
  }
  const contracts = events.contracts || [];
  if (contracts.length) {
    const succeeded = contracts.filter((item) => item.success).length;
    add('explore', `${plural(contracts.length, 'contract')} ended, ${succeeded} with a full or partial reward.`);
  }
  for (const colony of events.colonies || []) add('build', `${colony.name} was founded as a new colony.`);
  for (const battle of (events.battles || []).slice(0, MAX_LISTED)) add('battle', battleLine(battle));
  if ((events.battles || []).length > MAX_LISTED) add('battle', `${events.battles.length - MAX_LISTED} more battles are in your battle reports.`);

  const waiting = [];
  if (ready.rewards > 0) waiting.push(plural(ready.rewards, 'reward'));
  if (ready.tasks > 0) waiting.push(plural(ready.tasks, 'finished task'));
  if (ready.guideStep) waiting.push('a finished guide step');
  if (waiting.length) add('ready', `Ready to claim: ${waiting.join(', ')}.`);

  const resources = resourceChange(resourcesThen, resourcesNow);
  const show = open && awayMinutes >= RETURN_REPORT_MIN_AWAY_MINUTES && (lines.length > 0 || Object.keys(resources).length > 0);
  return { since: seenAt || null, awayMinutes, show, resources, lines };
}
