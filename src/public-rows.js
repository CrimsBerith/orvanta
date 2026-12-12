// Columns that must never leave the server. A battle or expedition seed lets a player compute the
// outcome before it resolves (and recall or retry until it suits them); request hashes are internal.
export const SECRET_MISSION_FIELDS = Object.freeze(['seed', 'request_hash']);

export function withoutSecretFields(row, fields = SECRET_MISSION_FIELDS) {
  if (!row || typeof row !== 'object') return row;
  const copy = { ...row };
  for (const field of fields) delete copy[field];
  return copy;
}
