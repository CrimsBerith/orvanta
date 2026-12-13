// Commander rank (plan item E5): a title earned with combat points. It opens fleet template slots and
// nothing else: it never adds attack, hull, shield, speed or any other combat strength.
import { EVENT_HOURS, empireXpForHours } from './empire-level.js';

/** Points one paid battle is worth, so ranks read as a number of battles. */
export const BATTLE_POINTS = empireXpForHours('combat', EVENT_HOURS.battle);

export const COMMANDER_RANKS = Object.freeze([
  { key: 'ensign', title: 'Ensign', battles: 0, templateSlots: 1 },
  { key: 'lieutenant', title: 'Lieutenant', battles: 5, templateSlots: 2 },
  { key: 'commander', title: 'Commander', battles: 20, templateSlots: 3 },
  { key: 'captain', title: 'Captain', battles: 60, templateSlots: 4 },
  { key: 'commodore', title: 'Commodore', battles: 150, templateSlots: 5 },
  { key: 'admiral', title: 'Admiral', battles: 400, templateSlots: 6 }
].map((rank) => Object.freeze({ ...rank, points: Math.round(rank.battles * BATTLE_POINTS) })));

export const TEMPLATE_NAME_MAX = 32;

/** The rank for a number of combat points, with the next rank to aim for. */
export function commanderRank(combatPoints) {
  const points = Math.max(0, Math.floor(Number(combatPoints) || 0));
  let index = 0;
  while (index + 1 < COMMANDER_RANKS.length && points >= COMMANDER_RANKS[index + 1].points) index += 1;
  const rank = COMMANDER_RANKS[index];
  const next = COMMANDER_RANKS[index + 1] || null;
  return {
    key: rank.key,
    title: rank.title,
    templateSlots: rank.templateSlots,
    points,
    next: next ? { key: next.key, title: next.title, points: next.points } : null
  };
}
