// Monte Carlo battle matrix for balance work (plan step A4). Pure: no database.
// Every pairing fights with fleets of equal value, so the matrix shows which
// ship beats which for the same spend under the real combat engine.
import { SHIPS } from './catalog.js';
import { simulateBattle } from './combat-engine.js';
import { resourceValue } from './economy-sim.js';

export const MATRIX_SHIPS = Object.freeze(['spark', 'falcon', 'lance', 'bastion', 'wayfarer']);

// Planned role triangle: each pair is [stronger, weaker] for equal spend.
export const ROLE_TRIANGLE = Object.freeze([
  Object.freeze(['falcon', 'lance']),
  Object.freeze(['lance', 'bastion']),
  Object.freeze(['bastion', 'falcon'])
]);

// A role "beats" another when it wins this share of equal-value battles.
export const COUNTER_WIN_RATE = 0.6;

export function shipValue(shipKey) {
  const ship = SHIPS[shipKey];
  if (!ship) throw new Error(`Unknown ship type: ${shipKey}`);
  return resourceValue(ship.costs);
}

export function fleetForBudget(shipKey, budget) {
  const count = Math.floor(budget / shipValue(shipKey));
  if (count < 1) throw new Error(`Budget ${budget} buys no ${shipKey}.`);
  return { [shipKey]: Math.min(count, 500) };
}

function lossValue(losses) {
  return Object.entries(losses).reduce((sum, [key, count]) => sum + count * shipValue(key), 0);
}

export function simulatePairing(attackerKey, defenderKey, { budget = 26_000, trials = 200, seed = 1 } = {}) {
  const attackerShips = fleetForBudget(attackerKey, budget);
  const defenderShips = fleetForBudget(defenderKey, budget);
  const tally = { attacker_won: 0, defender_won: 0, draw: 0, mutual_destruction: 0 };
  let attackerLost = 0;
  let defenderLost = 0;
  let rounds = 0;
  for (let trial = 0; trial < trials; trial += 1) {
    const result = simulateBattle({ attackerShips, defenderShips, seed: (seed * 1_000_003 + trial * 7_919) >>> 0 });
    tally[result.outcome] += 1;
    attackerLost += lossValue(result.attackerLosses);
    defenderLost += lossValue(result.defenderLosses);
    rounds += result.rounds;
  }
  return {
    attacker: attackerKey,
    defender: defenderKey,
    attackerShips,
    defenderShips,
    trials,
    winRate: tally.attacker_won / trials,
    lossRate: tally.defender_won / trials,
    drawRate: (tally.draw + tally.mutual_destruction) / trials,
    // Value the defender lost for each point of value the attacker lost.
    exchangeRatio: attackerLost > 0 ? defenderLost / attackerLost : (defenderLost > 0 ? Infinity : 1),
    averageRounds: rounds / trials
  };
}

export function runCombatMatrix({ budget = 26_000, trials = 200, seed = 1, ships = MATRIX_SHIPS } = {}) {
  if (!Number.isSafeInteger(trials) || trials < 1 || trials > 5_000) throw new Error('trials must be 1–5000.');
  const cells = {};
  for (const attacker of ships) {
    cells[attacker] = {};
    for (const defender of ships) cells[attacker][defender] = simulatePairing(attacker, defender, { budget, trials, seed });
  }
  const triangle = ROLE_TRIANGLE.map(([stronger, weaker]) => {
    const winRate = cells[stronger]?.[weaker]?.winRate ?? null;
    return { stronger, weaker, winRate, pass: winRate !== null && winRate >= COUNTER_WIN_RATE };
  });
  const dominant = ships.filter((attacker) => ships.every((defender) => defender === attacker || cells[attacker][defender].winRate >= COUNTER_WIN_RATE));
  return { budget, trials, seed, ships: [...ships], cells, triangle, dominant };
}

function percent(value) {
  return `${Math.round(value * 100)}%`;
}

function ratio(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '∞';
}

export function formatCombatReport(report) {
  const head = `| attacker ↓ / defender → | ${report.ships.join(' | ')} |`;
  const rule = `|---|${report.ships.map(() => '---').join('|')}|`;
  const winRows = report.ships.map((a) => `| ${a} | ${report.ships.map((d) => percent(report.cells[a][d].winRate)).join(' | ')} |`);
  const exchangeRows = report.ships.map((a) => `| ${a} | ${report.ships.map((d) => ratio(report.cells[a][d].exchangeRatio)).join(' | ')} |`);
  const fleets = report.ships.map((key) => `${key} ×${fleetForBudget(key, report.budget)[key]}`).join(', ');
  const triangle = report.triangle.map((t) => `| ${t.stronger} > ${t.weaker} | ${t.winRate === null ? 'n/a' : percent(t.winRate)} | ${t.pass ? 'PASS' : 'MISS'} |`);
  return [
    `# Combat matrix (${report.trials} battles per cell, budget ${report.budget} KE, seed ${report.seed})`,
    '',
    `Fleets: ${fleets}.`,
    '',
    '## Attacker win rate',
    '',
    head, rule, ...winRows,
    '',
    '## Value exchange (defender value lost per attacker value lost)',
    '',
    head, rule, ...exchangeRows,
    '',
    `## Role triangle (target: ${percent(COUNTER_WIN_RATE)} or more)`,
    '',
    '| pairing | win rate | result |',
    '|---|---|---|',
    ...triangle,
    '',
    report.dominant.length
      ? `Dominant ships (beat every other ship): ${report.dominant.join(', ')}.`
      : 'No ship beats every other ship.'
  ].join('\n');
}

/** Plan item F1: what makes the combat matrix fail CI, as one line each; empty when it passes. */
export function combatGateFailures(report) {
  const lines = report.triangle.filter((t) => !t.pass)
    .map((t) => `${t.stronger} beats ${t.weaker} in ${t.winRate === null ? 'no' : Math.round(t.winRate * 100) + '% of'} battles (target ${Math.round(COUNTER_WIN_RATE * 100)}%)`);
  if (report.dominant.length) lines.push(`dominant ship: ${report.dominant.join(', ')}`);
  return lines;
}
