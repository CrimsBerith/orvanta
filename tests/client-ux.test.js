// Client UX helpers (findings Y5-Y7, O13, O18, O16, D20, D21): core.js runs in a VM with a minimal page stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const i18n = await readFile(new URL('../public/js/i18n.js', import.meta.url), 'utf8');
const core = await readFile(new URL('../public/js/core.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../public/css/app.css', import.meta.url), 'utf8');
const empire = await readFile(new URL('../public/js/empire.js', import.meta.url), 'utf8');
const galaxyStore = await readFile(new URL('../public/js/galaxy-store.js', import.meta.url), 'utf8');
const browserE2E = await readFile(new URL('../scripts/browser-e2e.mjs', import.meta.url), 'utf8');
const combat = await readFile(new URL('../public/js/combat.js', import.meta.url), 'utf8');

function element(id) {
  return {
    id, textContent: '', innerHTML: '', className: '', value: '', disabled: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }
  };
}

function load({ responses = [], language = 'en-US' } = {}) {
  const elements = new Map();
  const listeners = {};
  const requests = [];
  const queue = [...responses];
  const context = {
    navigator: { language },
    localStorage: { getItem: () => null, setItem() {} },
    console,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    confirm: () => true,
    document: {
      hidden: false,
      documentElement: {},
      querySelectorAll: () => [],
      getElementById: (id) => { if (!elements.has(id)) elements.set(id, element(id)); return elements.get(id); },
      addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); }
    },
    fetch: async (path, init) => {
      requests.push({ path, init });
      const next = queue.shift() || { status: 200, body: {} };
      if (next.networkError) throw new TypeError('Failed to fetch');
      return { ok: next.status < 400, status: next.status, json: async () => next.body };
    }
  };
  vm.createContext(context);
  vm.runInContext(`${i18n}\n${core}\nconst shipInfo={spark:'Spark',falcon:'Falcon'};\nfunction renderEmpire(){}\nglobalThis.__c={state,api,fmt,fmtDuration,fmtWhenText,fmtAmounts,currentPlanet,home,selectPlanet,claimLabel,setLanguage,pendingIdempotency};`, context);
  return { ...context.__c, requests, elements, listeners };
}

test('durations and relative times read as hours and minutes, with the date when not today', () => {
  const c = load();
  assert.equal(c.fmtDuration(45), '45 s');
  assert.equal(c.fmtDuration(125), '2 min 5 s');
  assert.equal(c.fmtDuration(3 * 3600 + 12 * 60), '3 h 12 min');
  assert.equal(c.fmtDuration(2 * 86400 + 3 * 3600), '2 d 3 h');
  const now = new Date(2026, 5, 10, 12, 0, 0).getTime();
  assert.match(c.fmtWhenText(new Date(now + (3 * 3600 + 12 * 60) * 1000), now), /^in 3 h 12 min · \d{2}:\d{2}/);
  assert.match(c.fmtWhenText(new Date(now - 300 * 1000), now), /^5 min ago/);
  assert.match(c.fmtWhenText(new Date(now + 2 * 86400 * 1000), now), /^in 2 d · [A-Z][a-z]{2} \d+, /, 'another day names the date');
});

test('numbers follow the chosen language and manifests are written out, not as JSON', () => {
  const c = load();
  assert.equal(c.fmt(1234567.4), '1,234,567');
  assert.equal(c.fmtAmounts({ spark: 3, falcon: 0, metal: 1200 }), '3 Spark · 1,200 metal');
  assert.equal(c.fmtAmounts({}), 'None');
  c.setLanguage('tr');
  assert.equal(c.fmt(1234567), '1.234.567');
});

test('api() keeps the error code and details, and a lapsed session returns to sign-in', async () => {
  const c = load({ responses: [
    { status: 409, body: { error: 'INSUFFICIENT_FUEL', message: 'Not enough plasma.', details: { fuel: 30 } } },
    { status: 401, body: { error: 'SESSION_INVALID', message: 'Session expired or invalid.' } }
  ] });
  c.state.user = { id: 'u1', username: 'kans' };
  c.state.empire = { empire: {}, planets: [] };
  await assert.rejects(c.api('/api/x', { method: 'POST', body: '{}' }), (error) => error.code === 'INSUFFICIENT_FUEL' && error.details.fuel === 30 && error.status === 409);
  assert.equal(c.state.user.username, 'kans', 'an ordinary error keeps the session');
  await assert.rejects(c.api('/api/empire'), (error) => error.code === 'SESSION_INVALID');
  assert.equal(c.state.user, null);
  assert.equal(c.state.empire, null);
  assert.equal(c.elements.get('userBadge').textContent, 'Not signed in');
  assert.match(c.elements.get('toastText').textContent, /session has ended/);
});

test('a resubmitted form reuses its idempotency key until the server accepts it', async () => {
  const c = load({ responses: [{ networkError: true }, { status: 201, body: { ok: true } }, { status: 201, body: { ok: true } }] });
  const send = () => c.api('/api/pirates/1/raid', { method: 'POST', idempotent: true, body: JSON.stringify({ ships: { spark: 2 } }) });
  await assert.rejects(send(), (error) => error.code === 'NETWORK_ERROR');
  await send();
  await send();
  const keys = c.requests.map((r) => r.init.headers['Idempotency-Key']);
  assert.equal(keys[0], keys[1], 'the retry after a failure reuses the key');
  assert.notEqual(keys[1], keys[2], 'a new submission after success gets a new key');
  assert.equal(c.requests[0].init.headers['Content-Type'], 'application/json');
  assert.equal(c.pendingIdempotency.size, 0);
});

test('the selected planet drives actions and claim labels; it falls back to the homeworld', () => {
  const c = load();
  c.state.empire = { empire: { home_planet_id: 'h' }, planets: [
    { id: 'h', name: 'Asterion Prime', isHome: true, system_x: 1, system_y: 2, planet_slot: 3 },
    { id: 'c', name: 'Asterion II', isHome: false, system_x: 1, system_y: 2, planet_slot: 4 }
  ] };
  assert.equal(c.currentPlanet().id, 'h');
  c.selectPlanet('c');
  assert.equal(c.currentPlanet().id, 'c');
  assert.equal(c.home().id, 'h');
  assert.equal(c.claimLabel(), 'Claim to Asterion II');
  c.selectPlanet('missing');
  assert.equal(c.currentPlanet().id, 'c', 'an unknown planet id is ignored');
});

test('page and styles: planet picker, live notices, accessible navigation and mobile layout', () => {
  assert.match(html, /<select id="planetSelect">/);
  assert.match(html, /<div id="toast" class="toast hidden" role="status" aria-live="polite">/);
  assert.match(html, /data-tab="overview" aria-current="page"><span aria-hidden="true">/);
  assert.match(html, /<select id="shipCount">(?:<option>\d<\/option>){5}<\/select>/);
  assert.match(html, /id="tradeExpiresHours" type="number" min="1" max="72"/);
  assert.match(css, /\.resources\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(140px,1fr\)\)/);
  assert.match(css, /@media\(pointer:coarse\)\{button,input,select\{min-height:44px\}/);
  assert.match(css, /\.nav\{display:flex;gap:6px;overflow-x:auto/);
  assert.match(css, /pre\{white-space:pre-wrap/);
  assert.doesNotMatch(combat, /JSON\.stringify\(b\.(?:attacker|defender)_/, 'battle reports are formatted, not dumped as JSON');
  assert.doesNotMatch(empire, /planetId:\s*home\(\)/, 'empire actions use the selected planet');
  assert.match(empire, /id="ship-qty-\$\{key\}" type="number" min="1" max="100"/);
});
test('galaxy planet cards show planetary environment and resource specialisation', () => {
  assert.ok(galaxyStore.includes('galaxy.planetEnv'));
  assert.ok(galaxyStore.includes('planet.environment.resourceAffinityBp'));
  assert.ok(galaxyStore.includes('galaxy.colonyCandidates'));
  assert.ok(galaxyStore.includes('data-colony-candidate'));
  assert.ok(galaxyStore.includes('galaxy.candidateSpecialization'));
  assert.ok(galaxyStore.includes('candidate.slotBonuses'));
  assert.ok(galaxyStore.includes('candidate.plasmaTemperatureMultiplier'));
  assert.ok(i18n.includes('galaxy.candidateSpecialization'));
  assert.match(empire, /function selectColonyCandidate\(systemX,systemY,slot\)/);
});

test('browser colony journey seeds Astrophysics and selects an allowed orbital slot', () => {
  assert.match(browserE2E, /technology_key,level\) SELECT e\.id,'astrophysics',1/);
  assert.match(browserE2E, /generate_series\(4,12\)/);
});
