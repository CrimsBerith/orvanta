/**
 * ORVANTA starter NPC roster.
 * These are deterministic, authored game characters, not connected AI agents.
 */
export const NPC_PRESENTATION_LABEL = 'NPC · SCRIPTED';

export const STARTER_NPC_ROSTER = Object.freeze([
  Object.freeze({
    handle: 'asterion_compact',
    name: 'Asterion Compact',
    role: 'neighbor',
    archetype: 'industrialist',
    purpose: 'Welcomes new players and shares basic building/economy tips.'
  }),
  Object.freeze({
    handle: 'helion_exchange',
    name: 'Helion Exchange',
    role: 'merchant',
    archetype: 'trader',
    purpose: 'Publishes a small set of fixed-price resource trades.'
  }),
  Object.freeze({
    handle: 'veyra_survey_union',
    name: 'Veyra Survey Union',
    role: 'explorer',
    archetype: 'explorer',
    purpose: 'Shares beginner exploration clues and simple survey guidance.'
  })
]);

export const STARTER_NPC_HANDLES = Object.freeze(STARTER_NPC_ROSTER.map((npc) => npc.handle));

export function isStarterNpc(handle) {
  return STARTER_NPC_HANDLES.includes(String(handle || ''));
}
