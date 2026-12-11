import { HttpError } from './errors.js';

export const RESOURCE_COLUMNS = Object.freeze({
  metal: { balance: 'metal', capacity: 'metal_capacity' },
  crystal: { balance: 'crystal', capacity: 'crystal_capacity' },
  isotope: { balance: 'isotope', capacity: 'isotope_capacity' },
  data: { balance: 'data', capacity: 'data_capacity' }
});

export const AVATAR_KEYS = Object.freeze(['wanderer','pioneer','engineer','scientist','commander','merchant','explorer']);

export function canonicalPair(a, b) {
  if (!a || !b || String(a) === String(b)) throw new HttpError(400, 'INVALID_PLAYER_PAIR', 'Choose another player.');
  return String(a).toLowerCase() < String(b).toLowerCase() ? [a, b] : [b, a];
}

export function validateResource(resource, field = 'resource') {
  if (!Object.hasOwn(RESOURCE_COLUMNS, resource)) throw new HttpError(400, 'INVALID_RESOURCE', `${field} is not tradable.`);
  return RESOURCE_COLUMNS[resource];
}

export function validateIdempotencyKey(value) {
  const key = String(value || '').trim();
  if (key.length < 8 || key.length > 120 || !/^[a-zA-Z0-9._:-]+$/.test(key)) {
    throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Provide a valid Idempotency-Key header (8–120 characters).');
  }
  return key;
}

export function validateProfileInput(input) {
  const displayName = String(input.displayName ?? '').trim();
  const bio = String(input.bio ?? '').trim();
  const avatarKey = String(input.avatarKey ?? 'wanderer');
  const isPublic = input.isPublic !== false;
  if (displayName.length < 2 || displayName.length > 32) throw new HttpError(400, 'INVALID_DISPLAY_NAME', 'Display name must be 2–32 characters.');
  if (bio.length > 280) throw new HttpError(400, 'INVALID_BIO', 'Bio must be 280 characters or fewer.');
  if (!AVATAR_KEYS.includes(avatarKey)) throw new HttpError(400, 'INVALID_AVATAR', 'Unknown profile avatar.');
  return { displayName, bio, avatarKey, isPublic };
}

export function calculateTransfer({ current, capacity, amount }) {
  const available = Math.max(0, Number(capacity) - Number(current));
  const requested = Math.max(0, Number(amount));
  const moved = Math.min(available, requested);
  return { moved, remaining: requested - moved, newBalance: Number(current) + moved };
}

export function normalizeAllianceTag(value) {
  const tag = String(value || '').trim().toUpperCase();
  if (!/^[A-Z0-9]{2,5}$/.test(tag)) throw new HttpError(400, 'INVALID_ALLIANCE_TAG', 'Alliance tag must contain 2–5 letters or numbers.');
  return tag;
}
