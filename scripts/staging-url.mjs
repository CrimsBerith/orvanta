const LOCAL_HTTP_HOSTS = new Set(['localhost', '127.0.0.1']);

export function createStagingTarget(rawBaseUrl) {
  let base;
  try {
    base = new URL(String(rawBaseUrl));
  } catch {
    throw new Error('BASE_URL must be a valid absolute URL.');
  }

  if (!['http:', 'https:'].includes(base.protocol)) {
    throw new Error('BASE_URL must use HTTP or HTTPS.');
  }
  if (base.protocol === 'http:' && !LOCAL_HTTP_HOSTS.has(base.hostname)) {
    throw new Error('HTTP is only permitted for localhost. Use HTTPS for remote staging.');
  }
  if (base.username || base.password || base.search || base.hash) {
    throw new Error('BASE_URL must not contain credentials, a query, or a fragment.');
  }

  const basePath = base.pathname.endsWith('/') ? base.pathname : `${base.pathname}/`;
  const baseUrl = new URL(`${base.origin}${basePath}`);
  const apiPrefix = `${basePath}api/`;

  return {
    baseUrl: baseUrl.href.replace(/\/$/, ''),
    origin: base.origin,
    apiUrl(path) {
      if (typeof path !== 'string' || !path.startsWith('/api/')) {
        throw new Error('API request paths must start with /api/.');
      }

      const target = new URL(path.slice(1), baseUrl);
      if (target.origin !== base.origin || !target.pathname.startsWith(apiPrefix) || target.hash) {
        throw new Error('API request path escapes the configured staging base URL.');
      }
      return target;
    }
  };
}
