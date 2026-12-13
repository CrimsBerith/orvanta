import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(child, url) {
  const deadline = Date.now() + 10_000;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Server exited with status ${child.exitCode}.\n${child.startupOutput}`);
    try {
      const response = await fetch(url);
      if (response.ok) return response;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not start in time.\n${child.startupOutput}`, { cause: lastError });
}

test('PWA manifest and icons are served with installable metadata and correct content types', async (t) => {
  const port = await unusedPort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(port),
      APP_ORIGIN: baseUrl,
      DATABASE_URL: 'postgres://orvanta:unused@127.0.0.1:1/orvanta_test',
      COOKIE_SECURE: 'false',
      RUN_WORKER_IN_API: 'false',
      PAYMENT_MODE: 'disabled',
      ALLOW_SIMULATED_PAYMENTS: 'false'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.startupOutput = '';
  child.stdout.on('data', (data) => { child.startupOutput += data; });
  child.stderr.on('data', (data) => { child.startupOutput += data; });

  t.after(async () => {
    if (child.exitCode !== null) return;
    const exited = once(child, 'exit');
    child.kill('SIGTERM');
    await exited;
  });

  const page = await waitForServer(child, baseUrl);
  const html = await page.text();
  assert.match(html, /^<!doctype html>\s*<html lang="en">/i);
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest">/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon\.png">/);

  const manifestResponse = await fetch(new URL('/manifest.webmanifest', baseUrl));
  assert.equal(manifestResponse.status, 200);
  assert.match(manifestResponse.headers.get('content-type'), /application\/manifest\+json/);
  assert.equal(manifestResponse.headers.get('cache-control'), 'no-store');
  const manifest = await manifestResponse.json();
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');

  for (const [path, dimension] of [
    ['/icons/icon-192.png', 192],
    ['/icons/icon-512.png', 512],
    ['/icons/apple-touch-icon.png', 180]
  ]) {
    const response = await fetch(new URL(path, baseUrl));
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /^image\/png/);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=86400');
    const png = Buffer.from(await response.arrayBuffer());
    assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    assert.equal(png.readUInt32BE(16), dimension, `${path} width`);
    assert.equal(png.readUInt32BE(20), dimension, `${path} height`);
  }

  // C5: the client is split into a stylesheet and classic scripts served with their own types.
  assert.doesNotMatch(html, /<script>/i, 'no inline script is left in the page');
  for (const [path, type] of [['/css/app.css', /^text\/css/], ['/js/i18n.js', /^text\/javascript/], ['/js/core.js', /^text\/javascript/], ['/js/app.js', /^text\/javascript/]]) {
    assert.match(html, new RegExp(path.replace(/[./]/g, '\\$&')), `${path} is linked from the page`);
    const response = await fetch(new URL(path, baseUrl));
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), type, path);
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  }
});
