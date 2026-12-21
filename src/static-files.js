/**
 * Plan item O20: the client's files, served from memory, compressed when the browser accepts gzip, and cached by
 * the browser for a year under a URL that names their content. The page itself is never cached: it carries a fresh
 * CSP nonce on every request, and it links each script and stylesheet with ?v=<content hash>, so a changed file
 * gets a new URL at once.
 */
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { promisify } from 'node:util';
import { gzip as gzipCallback } from 'node:zlib';

const gzip = promisify(gzipCallback);

export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.webmanifest', '.svg']);
/** Bodies smaller than this are sent as they are; compressing them saves nothing. */
const MIN_GZIP_BYTES = 1024;

const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
});

export function contentTypeFor(filePath) {
  return CONTENT_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
}

/** Whether the request's Accept-Encoding allows gzip (an explicit q=0 refuses it). */
export function acceptsGzip(header = '') {
  for (const part of String(header).toLowerCase().split(',')) {
    const [coding, ...params] = part.trim().split(';').map((value) => value.trim());
    if (coding !== 'gzip' && coding !== '*') continue;
    const q = params.find((param) => param.startsWith('q='));
    return !q || Number(q.slice(2)) > 0;
  }
  return false;
}

const files = new Map();

/**
 * A file's bytes, content hash and gzip form, read once and kept while its size and modification time stay the
 * same (a changed file on disk is read again, so development needs no restart). Throws when the file is missing.
 */
export async function loadStaticFile(filePath) {
  const info = await stat(filePath);
  if (!info.isFile()) throw new Error('Not a file.');
  const known = files.get(filePath);
  if (known && known.mtimeMs === info.mtimeMs && known.size === info.size) return known;
  const body = await readFile(filePath);
  const hash = createHash('sha256').update(body).digest('hex').slice(0, 16);
  const compressible = COMPRESSIBLE.has(extname(filePath).toLowerCase()) && body.length >= MIN_GZIP_BYTES;
  const entry = { body, hash, etag: `"${hash}"`, mtimeMs: info.mtimeMs, size: info.size, gzip: compressible ? await gzip(body) : null };
  files.set(filePath, entry);
  return entry;
}

const ASSET_LINK = /\b(src|href)="(\/(?:js|css)\/[A-Za-z0-9_./-]+\.(?:js|css))"/g;

/**
 * The page for one request: the CSP nonce on the inline script tag, the version, and every local script and
 * stylesheet linked by its content hash. A link whose file cannot be read is left as it was.
 */
export async function renderIndexHtml(template, { nonce, version, resolveAsset }) {
  let html = template.replace(/<script>/i, `<script nonce="${nonce}">`).replaceAll('__ORVANTA_VERSION__', version);
  const links = [...new Set([...html.matchAll(ASSET_LINK)].map((match) => match[2]))];
  const hashes = new Map();
  for (const link of links) {
    try { hashes.set(link, (await loadStaticFile(resolveAsset(link))).hash); } catch { /* left unversioned */ }
  }
  html = html.replace(ASSET_LINK, (whole, attribute, link) => (hashes.has(link) ? `${attribute}="${link}?v=${hashes.get(link)}"` : whole));
  return html;
}

/** Cache-Control for a file: a year for a script or stylesheet requested by its current hash, revalidation otherwise. */
export function cacheControlFor(filePath, requestedVersion, hash) {
  const extension = extname(filePath).toLowerCase();
  if (extension === '.html' || extension === '.webmanifest') return 'no-store';
  if (extension === '.png') return 'public, max-age=86400';
  // Self-hosted fonts (VO-015) change only with a new file name, so a week of caching is safe.
  if (extension === '.woff2') return 'public, max-age=604800';
  if ((extension === '.js' || extension === '.css') && requestedVersion) {
    return requestedVersion === hash ? IMMUTABLE_CACHE : 'no-cache';
  }
  if (extension === '.js' || extension === '.css') return 'no-cache';
  return 'no-store';
}

export function isCompressible(filePath) {
  return COMPRESSIBLE.has(extname(filePath).toLowerCase());
}

/**
 * Writes a body with the headers given. A compressible body goes out gzipped when the client accepts it and it is
 * large enough; `gzipped` passes a form compressed ahead of time.
 */
export async function sendStaticBody(req, res, { headers, body, compressible, gzipped = null }) {
  const outHeaders = { ...headers };
  let payload = body;
  if (compressible) {
    outHeaders.Vary = 'Accept-Encoding';
    if (acceptsGzip(req.headers['accept-encoding'])) {
      const compressed = gzipped ?? (body.length >= MIN_GZIP_BYTES ? await gzip(body) : null);
      if (compressed) {
        payload = compressed;
        outHeaders['Content-Encoding'] = 'gzip';
      }
    }
  }
  outHeaders['Content-Length'] = String(payload.length);
  res.writeHead(200, outHeaders);
  if (req.method === 'HEAD') res.end(); else res.end(payload);
}
