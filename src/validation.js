import { HttpError } from './errors.js';

export async function readJson(req, limitBytes = 32 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limitBytes) throw new HttpError(413, 'BODY_TOO_LARGE', 'Request body is too large.');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Expected object');
    return body;
  } catch {
    throw new HttpError(400, 'INVALID_JSON', 'Request body must be a JSON object.');
  }
}

export function stringField(value, name, { min = 1, max = 100, pattern } = {}) {
  if (typeof value !== 'string') throw new HttpError(400, 'INVALID_FIELD', `${name} must be a string.`);
  const clean = value.trim();
  if (clean.length < min || clean.length > max || (pattern && !pattern.test(clean))) {
    throw new HttpError(400, 'INVALID_FIELD', `${name} is invalid.`);
  }
  return clean;
}

export function integerField(value, name, { min = 1, max = 100000 } = {}) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new HttpError(400, 'INVALID_FIELD', `${name} is invalid.`);
  return value;
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A UUID input, checked before it reaches PostgreSQL so a malformed ID is a 400 and not a database error. */
export function uuidField(value, name) {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value.trim())) throw new HttpError(400, 'INVALID_FIELD', `${name} is invalid.`);
  return value.trim().toLowerCase();
}
