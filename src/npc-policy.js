const DIALOGUE = Object.freeze({
  industrialist: Object.freeze({
    greeting: 'Welcome to Haven Reach. Start with metal, crystal and energy production; keep your energy balance positive before upgrading more factories.',
    trade_inquiry: 'I can share basic resource planning advice. For actual exchange lots, visit Helion Exchange in the Galactic Market.',
    research_inquiry: 'A level-one research lab is enough to begin. Prioritize navigation and production technologies that support your chosen play style.',
    non_aggression: 'Asterion is a peaceful starter neighbor. Our local patrols will not initiate combat against your colony.'
  }),
  trader: Object.freeze({
    greeting: 'Welcome to the frontier exchange. Our small public board lists exact quantities, prices and remaining stock.',
    trade_inquiry: 'Open Galactic Market to review our fixed resource lots. All prices and stock are visible before you accept.',
    research_inquiry: 'A stable supply chain is a good first investment. Compare your local production with the resources listed on our market board.',
    non_aggression: 'Reliable trade routes need predictable borders. Helion follows the starter-sector non-aggression rules.'
  }),
  explorer: Object.freeze({
    greeting: 'Welcome, new commander. Start with a nearby resource survey before sending a small fleet toward unknown anomalies.',
    trade_inquiry: 'We occasionally exchange survey materials. Check the public market board for available lots.',
    research_inquiry: 'Stellar cartography and deep-space scanning will reveal more useful routes and exploration opportunities.',
    non_aggression: 'Our survey ships avoid marked player home systems and do not initiate combat.'
  })
});

const WELCOME = Object.freeze({
  industrialist: [
    'A neighbor in Haven Reach',
    'Welcome, {empire}. We are {npc}, a scripted starter neighbor. Begin with a steady metal and crystal supply, then expand energy before adding more production buildings. You can contact us for basic guidance.'
  ],
  trader: [
    'Your first trade contact',
    'Welcome, {empire}. We are {npc}, a scripted merchant NPC. Our Galactic Market lots have fixed prices and limited stock. Review the full exchange before accepting; there are no hidden terms.'
  ],
  explorer: [
    'A nearby survey beacon',
    'Welcome, {empire}. We are {npc}, a scripted exploration neighbor. Try a short resource survey first. Better sensors and navigation research will help you investigate more distant signals.'
  ]
});

export function scoreNpcInteraction(archetype, interactionType) {
  const values = {
    greeting: { industrialist: 4, trader: 3, explorer: 5 },
    trade_inquiry: { industrialist: 1, trader: 5, explorer: 1 },
    research_inquiry: { industrialist: 3, trader: 1, explorer: 5 },
    non_aggression: { industrialist: 2, trader: 2, explorer: 2 }
  };
  return values[interactionType]?.[archetype] ?? 0;
}

export function relationStatus(score) {
  if (score <= -35) return 'hostile';
  if (score <= -10) return 'wary';
  if (score < 10) return 'unknown';
  if (score < 35) return 'contacted';
  if (score < 60) return 'friendly';
  if (score < 85) return 'trusted';
  return 'allied';
}

export function npcReply(archetype, interactionType, npcName) {
  const reply = DIALOGUE[archetype]?.[interactionType];
  return reply ? `${npcName}: ${reply} (Scripted NPC message.)` : `${npcName}: Signal received. (Scripted NPC message.)`;
}

/** Fixed, authored onboarding text; no model or external AI service is called. */
export function welcomeTransmission(archetype, npcName, playerEmpireName) {
  const [subject, template] = WELCOME[archetype] || WELCOME.industrialist;
  const body = template
    .replaceAll('{empire}', String(playerEmpireName))
    .replaceAll('{npc}', String(npcName));
  return { subject, body: `${body} This is an ORVANTA game-controlled NPC transmission, not a human player message.` };
}
