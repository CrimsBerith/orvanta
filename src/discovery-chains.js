/**
 * Plan item D1: discovery chains. Small three-to-five step stories told by the three starter NPCs, two each.
 * Every step sends one scout ship out on a leg; when it returns, the step's event is drawn from the chain's
 * hidden seed and the player picks a careful or a bold answer. A bold answer's result is also drawn from the
 * seed, and nothing about the seed or an unrevealed draw ever leaves the server. The last step pays a larger
 * reward and names an artifact, which plan item D3 makes equippable.
 *
 * No database access: the API, the worker and the tests share these rules.
 */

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

export const DISCOVERY_CHAINS = Object.freeze([
  chain({
    key: 'silent_foundry', npc: 'asterion_compact', tier: 1,
    title: 'The Silent Foundry',
    intro: 'Asterion surveyors lost contact with an automated foundry drifting at the edge of Haven Reach.',
    artifact: { key: 'foundry_core', name: 'Foundry Core', effect: 'Buildings finish 5% faster' },
    steps: [
      { title: 'Find the foundry', briefing: 'Follow the last beacon ping into the debris belt.', seconds: 360,
        events: [
          { key: 'clear', weight: 50, mult: 1, text: 'The foundry hangs dark but whole, its docking arms folded.' },
          { key: 'scattered', weight: 30, mult: 0.8, text: 'Debris hides the hull; your scout maps only part of it.' },
          { key: 'warm', weight: 20, mult: 1.3, text: 'One furnace is still warm. Something kept it running.' }
        ],
        careful: { label: 'Map it from outside', text: 'Your scout circles the hull and logs every seam.' },
        bold: { label: 'Dock at the open bay', chance: 0.65, success: 'The bay holds. You pull a store of refined alloy.', failure: 'The bay arm swings shut; your scout tears free with little.' } },
      { title: 'Wake the furnaces', briefing: 'Asterion wants to know if the foundry can be restarted.', seconds: 540,
        events: [
          { key: 'cold', weight: 40, mult: 0.9, text: 'The furnaces are cold, the control core asleep.' },
          { key: 'humming', weight: 40, mult: 1.1, text: 'The control core hums when your scout pings it.' },
          { key: 'guarded', weight: 20, mult: 1.2, text: 'Old maintenance drones drift around the core.' }
        ],
        careful: { label: 'Send the core logs home', text: 'Asterion engineers study the logs and share what they can spare.' },
        bold: { label: 'Restart the core', chance: 0.55, success: 'The furnaces roar. The foundry pours its first ingots in years.', failure: 'A surge burns out the relay before the furnaces catch.' } },
      { title: 'The foundry speaks', briefing: 'The core sends a request on the old Asterion band.', seconds: 780,
        events: [
          { key: 'grateful', weight: 50, mult: 1, text: 'The core thanks you and offers its heart.' },
          { key: 'wary', weight: 30, mult: 0.9, text: 'The core is wary and asks for proof of who you are.' },
          { key: 'generous', weight: 20, mult: 1.3, text: 'The core opens every hold and asks you to choose.' }
        ],
        careful: { label: 'Share it with Asterion', text: 'You and Asterion split the foundry\'s gift.' },
        bold: { label: 'Take the core aboard', chance: 0.6, success: 'The core settles into your hold, still warm.', failure: 'The core resists; you leave with only part of it.' } }
    ]
  }),
  chain({
    key: 'kessar_rings', npc: 'asterion_compact', tier: 2,
    title: 'Rings of Kessar',
    intro: 'Asterion has charted a ringed giant whose ice hides a lattice older than any empire.',
    artifact: { key: 'kessar_lattice', name: 'Kessar Lattice', effect: 'Storage holds 5% more' },
    steps: [
      { title: 'Cross the outer ring', briefing: 'Thread a path through the ice of the outer ring.', seconds: 900,
        events: [
          { key: 'calm', weight: 45, mult: 1, text: 'The ring is calm; ice drifts in slow sheets.' },
          { key: 'storm', weight: 35, mult: 0.8, text: 'A static storm crackles across the ice.' },
          { key: 'gap', weight: 20, mult: 1.3, text: 'Your scout finds a clean gap straight to the inner ring.' }
        ],
        careful: { label: 'Wait out the drift', text: 'You hold position and chart the ring as it turns.' },
        bold: { label: 'Cut through the ice', chance: 0.6, success: 'You punch through and gather rare ice on the way.', failure: 'The ice closes in; the scout backs out scraped and slow.' } },
      { title: 'The buried lattice', briefing: 'Sensors show a regular shape under the inner ring.', seconds: 1500,
        events: [
          { key: 'faint', weight: 40, mult: 0.9, text: 'The lattice is faint and deep.' },
          { key: 'clear', weight: 40, mult: 1.1, text: 'The lattice glows through the ice, perfectly regular.' },
          { key: 'cracked', weight: 20, mult: 1.2, text: 'A crack runs down to the lattice itself.' }
        ],
        careful: { label: 'Drill a sample', text: 'A slow drill brings up a clean core sample.' },
        bold: { label: 'Follow the crack down', chance: 0.55, success: 'You reach the lattice and break off a whole node.', failure: 'The crack shifts and you lose the drill.' } },
      { title: 'Rival claim', briefing: 'An unmarked hauler is circling the giant.', seconds: 1800,
        events: [
          { key: 'gone', weight: 40, mult: 1, text: 'The hauler leaves when your scout arrives.' },
          { key: 'talking', weight: 40, mult: 1.1, text: 'The hauler hails you and offers a deal.' },
          { key: 'hostile', weight: 20, mult: 0.8, text: 'The hauler powers up a mining laser.' }
        ],
        careful: { label: 'Keep your distance', text: 'You keep your distance and keep your claim.' },
        bold: { label: 'Bluff them off', chance: 0.5, success: 'The hauler believes you and leaves its cargo behind.', failure: 'The hauler calls your bluff and you give ground.' } },
      { title: 'Lift the lattice', briefing: 'Asterion sends a cradle to lift the lattice free.', seconds: 2400,
        events: [
          { key: 'steady', weight: 50, mult: 1, text: 'The cradle locks on and the lattice starts to rise.' },
          { key: 'heavy', weight: 30, mult: 0.9, text: 'The lattice is heavier than anyone guessed.' },
          { key: 'singing', weight: 20, mult: 1.3, text: 'The lattice rings as it rises, and the ice falls away.' }
        ],
        careful: { label: 'Lift it slowly', text: 'Hours of careful lifting bring the lattice home.' },
        bold: { label: 'Full thrust', chance: 0.55, success: 'The lattice tears free in one clean pull.', failure: 'The cradle strains and drops half the load.' } }
    ]
  }),
  chain({
    key: 'lost_manifest', npc: 'helion_exchange', tier: 1,
    title: 'The Lost Manifest',
    intro: 'A Helion convoy vanished with a manifest worth more than its cargo.',
    artifact: { key: 'helion_ledger', name: 'Helion Ledger', effect: 'NPC trades give 3% more' },
    steps: [
      { title: 'The convoy route', briefing: 'Fly the route the convoy filed before it went quiet.', seconds: 360,
        events: [
          { key: 'trail', weight: 50, mult: 1, text: 'A trail of drive exhaust bends off the filed route.' },
          { key: 'cold', weight: 30, mult: 0.8, text: 'The route is cold; only a few beacons answer.' },
          { key: 'wreck', weight: 20, mult: 1.3, text: 'You find a broken escort drifting with its hold open.' }
        ],
        careful: { label: 'Log the beacons', text: 'The beacon logs narrow the search.' },
        bold: { label: 'Board the drifting escort', chance: 0.65, success: 'The escort\'s hold still has trade goods inside.', failure: 'The escort\'s reactor flickers and you pull back fast.' } },
      { title: 'A buyer appears', briefing: 'Someone on the market is selling Helion goods.', seconds: 540,
        events: [
          { key: 'nervous', weight: 40, mult: 1, text: 'The seller is nervous and wants to move fast.' },
          { key: 'greedy', weight: 40, mult: 0.9, text: 'The seller names a price far too high.' },
          { key: 'honest', weight: 20, mult: 1.2, text: 'The seller found the goods adrift and wants them gone.' }
        ],
        careful: { label: 'Report it to Helion', text: 'Helion thanks you and pays a finder\'s fee.' },
        bold: { label: 'Pose as a buyer', chance: 0.55, success: 'The seller leads you straight to the rest of the cargo.', failure: 'The seller spots the act and vanishes.' } },
      { title: 'The manifest', briefing: 'The trail ends at a quiet moon with a single shelter.', seconds: 780,
        events: [
          { key: 'crew', weight: 50, mult: 1, text: 'The convoy crew is here, stranded but alive.' },
          { key: 'locked', weight: 30, mult: 0.9, text: 'The shelter is sealed and the manifest is inside.' },
          { key: 'rich', weight: 20, mult: 1.3, text: 'The full manifest and a vault of credits wait in the shelter.' }
        ],
        careful: { label: 'Bring the crew home', text: 'Helion pays well to see its crew safe.' },
        bold: { label: 'Open the vault first', chance: 0.6, success: 'The vault opens and the ledger is yours to keep.', failure: 'The vault jams and the crew needs you more.' } }
    ]
  }),
  chain({
    key: 'smugglers_meridian', npc: 'helion_exchange', tier: 2,
    title: 'Smugglers\' Meridian',
    intro: 'Helion has heard of a hidden lane smugglers use to cross Haven Reach in half the time.',
    artifact: { key: 'meridian_compass', name: 'Meridian Compass', effect: 'Fleets burn 10% less fuel' },
    steps: [
      { title: 'Rumours in the dock', briefing: 'Listen in the busy docks for talk of the lane.', seconds: 900,
        events: [
          { key: 'quiet', weight: 40, mult: 0.9, text: 'Nobody will talk about the lane.' },
          { key: 'drunk', weight: 40, mult: 1.1, text: 'A pilot says too much over a drink.' },
          { key: 'map', weight: 20, mult: 1.3, text: 'A torn star chart changes hands under a table.' }
        ],
        careful: { label: 'Keep listening', text: 'Patience fills in the gaps.' },
        bold: { label: 'Buy the chart', chance: 0.6, success: 'The chart is real, and half the lane is on it.', failure: 'The chart is fake; you paid for a doodle.' } },
      { title: 'The first marker', briefing: 'The lane is marked by dead buoys only smugglers can read.', seconds: 1200,
        events: [
          { key: 'found', weight: 45, mult: 1, text: 'Your scout finds the first dead buoy.' },
          { key: 'trap', weight: 35, mult: 0.8, text: 'The buoy is rigged to report anyone who reads it.' },
          { key: 'cache', weight: 20, mult: 1.3, text: 'A smuggler cache is tied to the buoy.' }
        ],
        careful: { label: 'Read it and move on', text: 'You note the bearing and leave no trace.' },
        bold: { label: 'Crack the buoy', chance: 0.55, success: 'The buoy gives up the next three bearings.', failure: 'The buoy wipes itself as you open it.' } },
      { title: 'Patrol', briefing: 'A smuggler patrol watches the middle of the lane.', seconds: 1500,
        events: [
          { key: 'asleep', weight: 40, mult: 1.1, text: 'The patrol is slack and half its lights are out.' },
          { key: 'alert', weight: 40, mult: 0.9, text: 'The patrol sweeps the lane every few minutes.' },
          { key: 'damaged', weight: 20, mult: 1.2, text: 'The patrol ship is limping from an old fight.' }
        ],
        careful: { label: 'Slip past', text: 'You time your pass between sweeps.' },
        bold: { label: 'Tail the patrol home', chance: 0.5, success: 'The patrol leads you to the lane\'s hidden depot.', failure: 'The patrol turns on you and you run.' } },
      { title: 'The fast stretch', briefing: 'The lane folds through a gravity well no chart shows.', seconds: 1800,
        events: [
          { key: 'smooth', weight: 50, mult: 1, text: 'The well pulls you through smoothly.' },
          { key: 'rough', weight: 30, mult: 0.8, text: 'The well shakes the scout hard.' },
          { key: 'perfect', weight: 20, mult: 1.3, text: 'You hit the well at the perfect angle.' }
        ],
        careful: { label: 'Chart it slowly', text: 'Slow passes give Helion a safe chart.' },
        bold: { label: 'Ride it at full speed', chance: 0.55, success: 'You cross Haven Reach in record time.', failure: 'The well spits you out off course.' } },
      { title: 'The meridian', briefing: 'At the end of the lane sits the smugglers\' own compass station.', seconds: 2400,
        events: [
          { key: 'empty', weight: 45, mult: 1, text: 'The station is empty; the smugglers have moved on.' },
          { key: 'guarded', weight: 35, mult: 0.9, text: 'Two guards watch the compass room.' },
          { key: 'open', weight: 20, mult: 1.3, text: 'The compass room door stands open.' }
        ],
        careful: { label: 'Copy the compass', text: 'You copy the compass settings for Helion and yourself.' },
        bold: { label: 'Take the compass', chance: 0.55, success: 'The compass is yours, and the lane with it.', failure: 'Alarms sound and you leave with only a copy.' } }
    ]
  }),
  chain({
    key: 'whispering_signal', npc: 'veyra_survey_union', tier: 1,
    title: 'The Whispering Signal',
    intro: 'Veyra listeners keep hearing a soft signal repeat from an empty patch of space.',
    artifact: { key: 'echo_lens', name: 'Echo Lens', effect: 'Expeditions return 5% sooner' },
    steps: [
      { title: 'Triangulate', briefing: 'Fly to the second listening point so the signal can be placed.', seconds: 360,
        events: [
          { key: 'faint', weight: 40, mult: 0.9, text: 'The signal is faint but it is there.' },
          { key: 'strong', weight: 40, mult: 1.1, text: 'The signal is strong and clear.' },
          { key: 'two', weight: 20, mult: 1.3, text: 'There are two signals, answering each other.' }
        ],
        careful: { label: 'Record it', text: 'Veyra gets a clean recording.' },
        bold: { label: 'Answer it', chance: 0.6, success: 'The signal changes when you answer. It heard you.', failure: 'The signal goes silent for an hour.' } },
      { title: 'The empty patch', briefing: 'Go to where the signal comes from.', seconds: 540,
        events: [
          { key: 'nothing', weight: 40, mult: 0.9, text: 'Nothing is there, yet the signal is all around.' },
          { key: 'shimmer', weight: 40, mult: 1.1, text: 'Space shimmers like heat over a road.' },
          { key: 'lens', weight: 20, mult: 1.3, text: 'A ring of ice motes focuses the starlight.' }
        ],
        careful: { label: 'Take readings', text: 'Hours of readings fill Veyra\'s archive.' },
        bold: { label: 'Fly into the shimmer', chance: 0.55, success: 'Inside the shimmer you see the source.', failure: 'The shimmer scrambles your sensors.' } },
      { title: 'The source', briefing: 'Veyra believes the source can be lifted out.', seconds: 780,
        events: [
          { key: 'small', weight: 50, mult: 1, text: 'The source is a small glass seed, singing softly.' },
          { key: 'fragile', weight: 30, mult: 0.9, text: 'The glass seed is cracked and fragile.' },
          { key: 'bright', weight: 20, mult: 1.3, text: 'The glass seed blazes when your scout comes near.' }
        ],
        careful: { label: 'Give it to Veyra', text: 'Veyra shares what the seed teaches them.' },
        bold: { label: 'Keep it', chance: 0.6, success: 'The seed settles into a lens in your hold.', failure: 'The seed shatters; you keep the brightest shard.' } }
    ]
  }),
  chain({
    key: 'last_map', npc: 'veyra_survey_union', tier: 2,
    title: 'The Cartographer\'s Last Map',
    intro: 'Veyra\'s founder left one map unfinished. Its last pages point beyond Haven Reach.',
    artifact: { key: 'atlas_shard', name: 'Atlas Shard', effect: 'Expeditions bring back 5% more' },
    steps: [
      { title: 'The first page', briefing: 'Check the first marked star on the old map.', seconds: 900,
        events: [
          { key: 'match', weight: 45, mult: 1, text: 'The star is where the map says.' },
          { key: 'moved', weight: 35, mult: 0.9, text: 'The star has drifted since the map was drawn.' },
          { key: 'note', weight: 20, mult: 1.3, text: 'A note from the founder is hidden in orbit.' }
        ],
        careful: { label: 'Correct the map', text: 'You update the map for Veyra.' },
        bold: { label: 'Skip ahead', chance: 0.55, success: 'The shortcut works and you gain a day.', failure: 'The shortcut costs you time and fuel.' } },
      { title: 'The founder\'s camp', briefing: 'The map marks a camp on a dead moon.', seconds: 1500,
        events: [
          { key: 'intact', weight: 40, mult: 1.1, text: 'The camp is intact, as if left yesterday.' },
          { key: 'buried', weight: 40, mult: 0.9, text: 'Dust has buried most of the camp.' },
          { key: 'journal', weight: 20, mult: 1.3, text: 'The founder\'s journal lies open on a table.' }
        ],
        careful: { label: 'Catalogue the camp', text: 'Every tool and note goes into the archive.' },
        bold: { label: 'Dig for the vault', chance: 0.5, success: 'Under the camp is a vault of survey gear.', failure: 'The dig collapses and you leave.' } },
      { title: 'The edge', briefing: 'The map runs to the edge of Haven Reach.', seconds: 1800,
        events: [
          { key: 'fog', weight: 40, mult: 0.9, text: 'A dust fog hides the edge.' },
          { key: 'clear', weight: 40, mult: 1.1, text: 'The edge is clear, with stars beyond.' },
          { key: 'gate', weight: 20, mult: 1.3, text: 'An old relay gate stands at the edge.' }
        ],
        careful: { label: 'Survey the edge', text: 'You chart the edge for future fleets.' },
        bold: { label: 'Step past it', chance: 0.5, success: 'Beyond the edge the founder\'s last marker waits.', failure: 'The fog turns you around.' } },
      { title: 'The last page', briefing: 'The last mark on the map is a single shard of glass.', seconds: 2400,
        events: [
          { key: 'waiting', weight: 50, mult: 1, text: 'The shard is waiting where the map says.' },
          { key: 'claimed', weight: 30, mult: 0.9, text: 'Someone has been here; the shard is half buried.' },
          { key: 'glowing', weight: 20, mult: 1.3, text: 'The shard glows with the whole map inside it.' }
        ],
        careful: { label: 'Carry it home', text: 'You carry the shard home and Veyra finishes the map.' },
        bold: { label: 'Read it on site', chance: 0.55, success: 'The shard shows the founder\'s whole atlas.', failure: 'The shard dims before you can read it all.' } }
    ]
  })
]);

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

/** Whether an empire at this level may start the chain. */
export function chainUnlocked(definition, empireLevel) {
  return Number(empireLevel || 1) >= CHAIN_TIERS[definition.tier].level;
}

/**
 * The chain as a player sees it, from its definition and the empire's row (or none). The seed is never part of
 * it; the event shows only once the leg is back, and a bold answer's result only once it was chosen.
 */
export function publicChain(definition, row, { empireLevel = 1, now = new Date() } = {}) {
  const tier = CHAIN_TIERS[definition.tier];
  const base = {
    key: definition.key, npc: definition.npc, tier: definition.tier, title: definition.title, intro: definition.intro,
    totalSteps: definition.steps.length, unlockLevel: tier.level, unlocked: chainUnlocked(definition, empireLevel),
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
