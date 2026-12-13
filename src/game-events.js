// In-game event log for the balance metrics (plan step A5). Recording is kept apart from the
// metric queries so game modules can log an event without importing the reporting code.

export const GAME_EVENT_TYPES = Object.freeze(['session.login', 'pvp.attack.received', 'tutorial.step']);
export const MAX_EVENT_METADATA_BYTES = 4096;

export function normalizeGameEvent(eventType, metadata = {}) {
  if (!GAME_EVENT_TYPES.includes(eventType)) throw new Error(`Unknown game event type: ${eventType}`);
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Game event metadata must be an object.');
  const json = JSON.stringify(metadata);
  if (Buffer.byteLength(json, 'utf8') > MAX_EVENT_METADATA_BYTES) throw new Error('Game event metadata is too large.');
  return { eventType, json };
}

export async function recordGameEvent(client, userId, eventType, metadata = {}) {
  const event = normalizeGameEvent(eventType, metadata);
  await client.query(
    'INSERT INTO game_events(user_id,event_type,metadata) VALUES($1,$2,$3::jsonb)',
    [userId, event.eventType, event.json]
  );
}
