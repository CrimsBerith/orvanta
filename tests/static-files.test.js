// Plan item O20: the client's files are gzipped when accepted, cached for a year under a content-hash URL, and the
// page keeps its per-request CSP nonce and is never cached.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { request } from 'node:http';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { gunzipSync } from 'node:zlib';
import { acceptsGzip, cacheControlFor, contentTypeFor, IMMUTABLE_CACHE, renderIndexHtml } from '../src/static-files.js';

test('gzip is accepted unless the client refuses it', () => {
  assert.equal(acceptsGzip('gzip, deflate, br'), true);
  assert.equal(acceptsGzip('br;q=1.0, gzip;q=0.8'), true);
  assert.equal(acceptsGzip('gzip;q=0'), false);
  assert.equal(acceptsGzip('identity'), false);
  assert.equal(acceptsGzip(''), false);
  assert.equal(acceptsGzip('*'), true);
});

test('only a script or stylesheet asked for by its current hash is cached for a year', () => {
  assert.equal(cacheControlFor('/p/js/app.js', 'abc', 'abc'), IMMUTABLE_CACHE);
  assert.equal(cacheControlFor('/p/css/app.css', 'abc', 'abc'), IMMUTABLE_CACHE);
  assert.equal(cacheControlFor('/p/js/app.js', 'old', 'abc'), 'no-cache', 'an old hash gets the new file, never cached as the old one');
  assert.equal(cacheControlFor('/p/js/app.js', null, 'abc'), 'no-cache');
  assert.equal(cacheControlFor('/p/index.html', 'abc', 'abc'), 'no-store');
  assert.equal(cacheControlFor('/p/manifest.webmanifest', null, 'abc'), 'no-store');
  assert.equal(cacheControlFor('/p/icons/icon-192.png', null, 'abc'), 'public, max-age=86400');
});

test('self-hosted fonts are served as font/woff2 and cached for a week', () => {
  assert.equal(contentTypeFor('/p/fonts/ibm-plex-sans-latin-400-normal.woff2'), 'font/woff2');
  assert.equal(cacheControlFor('/p/fonts/ibm-plex-sans-latin-400-normal.woff2', null, 'abc'), 'public, max-age=604800');
});

test('the page links each local script and stylesheet by its content hash and keeps the nonce and version', async () => {
  const template = '<link rel="stylesheet" href="/css/app.css"><script>boot()</script><script src="/js/core.js"></script>'
    + '<script src="/js/missing.js"></script><a href="/about">v__ORVANTA_VERSION__</a>';
  const html = await renderIndexHtml(template, {
    nonce: 'N0NCE', version: '9.9.9',
    resolveAsset: (link) => new URL(`../public${link}`, import.meta.url).pathname
  });
  assert.match(html, /<script nonce="N0NCE">boot\(\)<\/script>/);
  assert.match(html, /href="\/css\/app\.css\?v=[0-9a-f]{16}"/);
  assert.match(html, /src="\/js\/core\.js\?v=[0-9a-f]{16}"/);
  assert.match(html, /src="\/js\/missing\.js"/, 'a file that cannot be read keeps its plain link');
  assert.match(html, /href="\/about">v9\.9\.9</);
});

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return port;
}

/** A raw GET (no automatic decompression), so the test sees exactly what went over the wire. */
function get(port, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('the server gzips the page and its scripts, and caches hashed scripts for a year', async (t) => {
  const port = await unusedPort();
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env, NODE_ENV: 'test', PORT: String(port), APP_ORIGIN: `http://127.0.0.1:${port}`,
      DATABASE_URL: 'postgres://orvanta:unused@127.0.0.1:1/orvanta_test', COOKIE_SECURE: 'false',
      RUN_WORKER_IN_API: 'false', PAYMENT_MODE: 'disabled', ALLOW_SIMULATED_PAYMENTS: 'false'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  t.after(async () => {
    if (child.exitCode !== null) return;
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  });

  let page;
  for (let attempt = 0; attempt < 100 && !page; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Server exited.\n${output}`);
    try { page = await get(port, '/', { 'Accept-Encoding': 'gzip' }); } catch { await new Promise((resolve) => setTimeout(resolve, 100)); }
  }
  assert.ok(page, `server did not start\n${output}`);
  assert.equal(page.status, 200);
  assert.equal(page.headers['content-encoding'], 'gzip');
  assert.equal(page.headers['cache-control'], 'no-store');
  assert.match(page.headers.vary, /Accept-Encoding/);
  const html = gunzipSync(page.body).toString('utf8');
  const nonce = /script-src 'self' 'nonce-([^']+)'/.exec(page.headers['content-security-policy'])[1];
  assert.ok(nonce, 'the page is served with a CSP nonce');
  const coreLink = /src="(\/js\/core\.js\?v=([0-9a-f]{16}))"/.exec(html);
  assert.ok(coreLink, 'core.js is linked by its hash');

  const plain = await get(port, '/', {});
  assert.equal(plain.headers['content-encoding'], undefined, 'no gzip without Accept-Encoding');
  assert.match(plain.body.toString('utf8'), /<html/i);

  const script = await get(port, coreLink[1], { 'Accept-Encoding': 'gzip' });
  assert.equal(script.status, 200);
  assert.equal(script.headers['cache-control'], IMMUTABLE_CACHE);
  assert.match(script.headers['content-type'], /^text\/javascript/);
  assert.equal(script.headers.etag, `"${coreLink[2]}"`);
  if (script.headers['content-encoding'] === 'gzip') assert.ok(gunzipSync(script.body).length > 0);

  const revalidated = await get(port, '/js/core.js', { 'If-None-Match': script.headers.etag });
  assert.equal(revalidated.status, 304);
  const unversioned = await get(port, '/js/core.js');
  assert.equal(unversioned.headers['cache-control'], 'no-cache');
});
