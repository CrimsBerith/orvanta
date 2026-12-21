// Normalize resource-specific UUIDs so route latency reports aggregate samples by endpoint template.
const UUID_PATH_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function normalizeRouteMetricPath(path) {
  const value = String(path || '');
  const queryIndex = value.indexOf('?');
  const pathname = queryIndex === -1 ? value : value.slice(0, queryIndex);
  const query = queryIndex === -1 ? '' : value.slice(queryIndex);
  const normalized = pathname.split('/').map((segment) => UUID_PATH_SEGMENT.test(segment) ? ':id' : segment).join('/');
  return normalized + query;
}
