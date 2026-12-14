/**
 * Plan item D1: discovery chains. Small three-to-five step stories told by the three starter NPCs, two each.
 * Every step sends one scout ship out on a leg; when it returns, the step's event is drawn from the chain's
 * hidden seed and the player picks a careful or a bold answer. A bold answer's result is also drawn from the
 * seed, and nothing about the seed or an unrevealed draw ever leaves the server. The last step pays a larger
 * reward and names an artifact, which plan item D3 makes equippable.
 *
 * No database access: the API, the worker and the tests share these rules.
 */

import { readFileSync } from 'node:fs';
import { SCIENCE_CHAIN_REQUIREMENT } from './science-engine.js';

/** Ships that can fly a chain leg, and how many legs an empire can have running at once. */
export const CHAIN_SHIPS = Object.freeze(['spark', 'wayfarer']);
export const ACTIVE_CHAIN_LIMIT = 2;

/** Each tier sets the base reward of a step, the plasma a leg burns and the Empire level that opens the chain. */
export const CHAIN_TIERS = Object.freeze({
  1: Object.freeze({ level: 1, fuel: 30, reward: Object.freeze({ metal: 600, nanite: 400, plasma: 120, data: 40 }) }),
  2: Object.freeze({ level: 4, fuel: 80, reward: Object.freeze({ metal: 1500, nanite: 1000, plasma: 300, data: 100 }) })
});

/** A careful answer pays the step as it stands; a bold one pays more or less, by a hidden draw. */
export const CAREFUL_MULTIPLIER = 1;
export const BOLD_SUCCESS_MULTIPLIER = 1.8;
export const BOLD_FAILURE_MULTIPLIER = 0.5;
/** The last step of a chain pays this much more. */
export const FINALE_MULTIPLIER = 2;
/** Quest hours (Empire points) for each finished step, and extra for finishing the chain. */
export const STEP_QUEST_HOURS = 1;
export const FINALE_QUEST_HOURS = 3;

const step = (definition) => Object.freeze({
  ...definition,
  events: Object.freeze(definition.events.map((event) => Object.freeze(event))),
  careful: Object.freeze(definition.careful),
  bold: Object.freeze(definition.bold)
});

const chain = (definition) => Object.freeze({ ...definition, steps: Object.freeze(definition.steps.map(step)) });

/**
 * The chains: two per starter NPC, and one that the science path's research opens (plan item Y3). The stories are plain data in src/data/discovery-chains.json; each step has
 * a title, a briefing, its leg in seconds, weighted events ({ key, weight, mult, text }), a careful answer
 * ({ label, text }) and a bold one ({ label, chance, success, failure }).
 */
export const DISCOVERY_CHAINS = Object.freeze(
  JSON.parse(readFileSync(new URL('./data/discovery-chains.json', import.meta.url), 'utf8')).map(chain)
);

export const CHAIN_BY_KEY = Object.freeze(Object.fromEntries(DISCOVERY_CHAINS.map((definition) => [definition.key, definition])));

/** A 32-bit mix of the chain's seed, the step and a salt, so each draw is independent and repeatable. */
export function chainRoll(seed, stepIndex, salt) {
  let h = (Number(seed) >>> 0) ^ Math.imul((stepIndex + 1) >>> 0, 0x9e3779b1) ^ Math.imul((salt + 7) >>> 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** The event a step's leg brings back, drawn from the seed. */
export function chainEvent(definition, stepIndex, seed) {
  const events = definition.steps[stepIndex].events;
  const total = events.reduce((sum, event) => sum + event.weight, 0);
  let cursor = chainRoll(seed, stepIndex, 1) % total;
  for (const event of events) {
    if (cursor < event.weight) return event;
    cursor -= event.weight;
  }
  return events[events.length - 1];
}

/** Whether a bold answer works out, drawn from the seed. */
export function boldSucceeds(definition, stepIndex, seed) {
  const chance = definition.steps[stepIndex].bold.chance;
  return chainRoll(seed, stepIndex, 2) % 10_000 < Math.round(chance * 10_000);
}

const roundReward = (value) => Math.max(0, Math.round(value / 10) * 10);

/**
 * What a step pays for an answer: the tier's base reward, times the event, times the answer's result, and twice
 * that on the last step. The result says whether a bold answer worked and the text to show.
 */
export function stepOutcome(definition, stepIndex, seed, choice) {
  if (!['careful', 'bold'].includes(choice)) throw new Error(`Unknown chain choice: ${choice}`);
  const stepDefinition = definition.steps[stepIndex];
  const event = chainEvent(definition, stepIndex, seed);
  const success = choice === 'bold' ? boldSucceeds(definition, stepIndex, seed) : null;
  const multiplier = choice === 'careful' ? CAREFUL_MULTIPLIER : success ? BOLD_SUCCESS_MULTIPLIER : BOLD_FAILURE_MULTIPLIER;
  const finale = stepIndex === definition.steps.length - 1;
  const base = CHAIN_TIERS[definition.tier].reward;
  const reward = Object.fromEntries(Object.entries(base).map(([key, value]) => [key, roundReward(value * event.mult * multiplier * (finale ? FINALE_MULTIPLIER : 1))]));
  const text = choice === 'careful' ? stepDefinition.careful.text : success ? stepDefinition.bold.success : stepDefinition.bold.failure;
  return { event: event.key, choice, success, reward, text, finale, artifact: finale ? { ...definition.artifact } : null };
}

/**
 * The most a step can pay for an answer: a careful answer's reward, or a bold answer's reward if it works out. It
 * depends only on what the player already sees, so a storage check against it gives away nothing of the draw.
 */
export function stepMaxReward(definition, stepIndex, seed, choice) {
  if (!['careful', 'bold'].includes(choice)) throw new Error(`Unknown chain choice: ${choice}`);
  const event = chainEvent(definition, stepIndex, seed);
  const multiplier = choice === 'careful' ? CAREFUL_MULTIPLIER : Math.max(BOLD_SUCCESS_MULTIPLIER, BOLD_FAILURE_MULTIPLIER);
  const finale = stepIndex === definition.steps.length - 1;
  const base = CHAIN_TIERS[definition.tier].reward;
  return Object.fromEntries(Object.entries(base).map(([key, value]) => [key, roundReward(value * event.mult * multiplier * (finale ? FINALE_MULTIPLIER : 1))]));
}

/**
 * Whether an empire at this level may start the chain. A chain that requires 'science' also waits for the research
 * level that opens it (plan item Y3, SCIENCE_CHAIN_REQUIREMENT).
 */
export function chainUnlocked(definition, empireLevel, { scienceChainOpen = false } = {}) {
  if (definition.requires === 'science' && !scienceChainOpen) return false;
  return Number(empireLevel || 1) >= CHAIN_TIERS[definition.tier].level;
}

/**
 * The chain as a player sees it, from its definition and the empire's row (or none). The seed is never part of
 * it; the event shows only once the leg is back, and a bold answer's result only once it was chosen.
 */
export function publicChain(definition, row, { empireLevel = 1, now = new Date(), scienceChainOpen = false } = {}) {
  const tier = CHAIN_TIERS[definition.tier];
  const base = {
    key: definition.key, npc: definition.npc, tier: definition.tier, title: definition.title, intro: definition.intro,
    totalSteps: definition.steps.length, unlockLevel: tier.level, unlocked: chainUnlocked(definition, empireLevel, { scienceChainOpen }),
    requires: definition.requires || null,
    requiresResearch: definition.requires === 'science' ? { ...SCIENCE_CHAIN_REQUIREMENT } : null,
    fuel: tier.fuel, artifact: { ...definition.artifact }
  };
  if (!row) return { ...base, status: 'available', step: 0, phase: null, history: [] };
  const stepIndex = Number(row.step);
  const history = (row.history || []).map((entry) => ({
    step: entry.step, title: entry.title, eventText: entry.eventText, choice: entry.choice, success: entry.success,
    text: entry.text, reward: entry.reward
  }));
  if (row.status !== 'active') return { ...base, status: row.status, step: stepIndex, phase: null, history, artifactKey: row.artifact_key || null };
  const stepDefinition = definition.steps[stepIndex];
  const current = { index: stepIndex, title: stepDefinition.title, briefing: stepDefinition.briefing, seconds: stepDefinition.seconds };
  if (row.phase === 'traveling') {
    current.completesAt = new Date(row.leg_completes_at).toISOString();
    current.secondsLeft = Math.max(0, Math.ceil((new Date(row.leg_completes_at) - now) / 1000));
  }
  if (row.phase === 'deciding') {
    current.eventText = row.event?.text || null;
    current.choices = {
      careful: { label: stepDefinition.careful.label },
      bold: { label: stepDefinition.bold.label, chance: stepDefinition.bold.chance }
    };
  }
  return { ...base, status: 'active', step: stepIndex, phase: row.phase, current, history };
}
