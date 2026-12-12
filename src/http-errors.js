import { HttpError } from './errors.js';

/**
 * Status, headers and JSON body for an error thrown while handling a request.
 * Anything that is not an HttpError is a 500, and a 500 never echoes an internal code
 * (such as a PostgreSQL SQLSTATE) or message to the client.
 */
export function errorResponse(error) {
  const status = error instanceof HttpError ? error.status : 500;
  const headers = {};
  if (status === 429 && error.details?.retryAfterSeconds) headers['Retry-After'] = String(error.details.retryAfterSeconds);
  const body = status >= 500
    ? { error: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' }
    : { error: error.code || 'REQUEST_FAILED', message: error.message, ...(error.details ? { details: error.details } : {}) };
  return { status, headers, body };
}
